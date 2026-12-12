#!/usr/bin/env bash
set -euo pipefail

: "${ASG_NAME:?Set AWS_ASG_NAME}"
: "${AWS_REGION:?Set AWS_REGION}"
[[ "${RELEASE:-}" =~ ^sha256:[a-f0-9]{64}$ ]]
fleet=$(aws autoscaling describe-auto-scaling-groups --auto-scaling-group-names "$ASG_NAME")
target_group=$(jq -er '.AutoScalingGroups[0].TargetGroupARNs | select(length == 1) | .[0]' <<<"$fleet")
mapfile -t instances < <(jq -r '.AutoScalingGroups[0].Instances[] |
  select(.LifecycleState == "InService" and .HealthStatus == "Healthy") | .InstanceId' <<<"$fleet")
if [[ "${#instances[@]}" -ne 2 ]]; then
  echo "Expected two InService instances, found ${#instances[@]}" >&2
  exit 1
fi

healthy() {
  local state
  state=$(aws elbv2 describe-target-health --target-group-arn "$target_group" \
    --targets "Id=$1" --query 'TargetHealthDescriptions[0].TargetHealth.State' --output text)
  [[ "$state" = healthy ]]
}

healthy_count=0
for instance in "${instances[@]}"; do
  if healthy "$instance"; then healthy_count=$((healthy_count+1)); fi
done
bootstrap=false
if [[ "$healthy_count" -ne 2 ]]; then
  stable=$(aws ecr batch-get-image --repository-name "${ECR_REPOSITORY:?}" \
    --image-ids imageTag=stable --query 'images[0].imageId.imageDigest' --output text)
  if [[ "$healthy_count" -eq 0 && "$stable" = None ]]; then
    bootstrap=true
  else
    echo "Expected two healthy ALB targets before rollout; found $healthy_count" >&2
    exit 1
  fi
fi

payload=$(base64 < "$(dirname "$0")/deploy-api.sh" | tr -d '\n')
remote="set -e; script=\$(mktemp); trap 'unlink \"\$script\"' EXIT; printf '%s' '$payload' | base64 -d > \"\$script\"; bash \"\$script\" '$AWS_REGION' '$RELEASE'"
parameters=$(jq -cn --arg c "$remote" '{commands:[$c],executionTimeout:["480"]}')
drained=
restore_registration() {
  if [[ -n "$drained" ]]; then
    aws elbv2 register-targets --target-group-arn "$target_group" --targets "Id=$drained"
  fi
}
trap restore_registration EXIT

for index in 0 1; do
  instance=${instances[$index]}
  peer=${instances[$((1-index))]}
  if [[ "$bootstrap" = true && "$index" = 0 ]]; then
    echo "Bootstrapping the first target $instance"
  else
    healthy "$peer" || { echo "Peer $peer is not healthy; stopping rollout" >&2; exit 1; }
    echo "Draining $instance; $peer continues serving"
  fi
  drained=$instance
  aws elbv2 deregister-targets --target-group-arn "$target_group" --targets "Id=$instance"
  aws elbv2 wait target-deregistered --target-group-arn "$target_group" --targets "Id=$instance"
  command_id=$(aws ssm send-command --instance-ids "$instance" \
    --document-name AWS-RunShellScript --parameters "$parameters" --query Command.CommandId --output text)
  status=
  for attempt in $(seq 1 105); do
    status=$(aws ssm get-command-invocation --command-id "$command_id" --instance-id "$instance" \
      --query Status --output text 2>/dev/null || true)
    case "$status" in Pending|InProgress|Delayed|'') sleep 5 ;; *) break ;; esac
  done
  aws ssm get-command-invocation --command-id "$command_id" --instance-id "$instance" \
    --query '{output:StandardOutputContent,error:StandardErrorContent}'
  [[ "$status" = Success ]]
  restore_registration
  drained=
  aws elbv2 wait target-in-service --target-group-arn "$target_group" --targets "Id=$instance"
  echo "$instance is healthy in ALB"
done
