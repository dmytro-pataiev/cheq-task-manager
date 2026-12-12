#!/usr/bin/env bash
set -euo pipefail

: "${ASG_NAME:?Set AWS_ASG_NAME}"
: "${AWS_REGION:?Set AWS_REGION}"
[[ "${RELEASE:-}" =~ ^sha256:[a-f0-9]{64}$ ]]
fleet=$(aws autoscaling describe-auto-scaling-groups --auto-scaling-group-names "$ASG_NAME")
instance=$(jq -er '.AutoScalingGroups[0].Instances |
  map(select(.LifecycleState == "InService" and .HealthStatus == "Healthy").InstanceId) | sort | .[0] //
  error("No healthy InService instance is available to run migrations")' <<<"$fleet")

echo "Running database migrations on $instance"
payload=$(base64 < "$(dirname "$0")/deploy-api.sh" | tr -d '\n')
remote="set -e; script=\$(mktemp); trap 'unlink \"\$script\"' EXIT; printf '%s' '$payload' | base64 -d > \"\$script\"; bash \"\$script\" '$AWS_REGION' '$RELEASE' migrate"
parameters=$(jq -cn --arg c "$remote" '{commands:[$c],executionTimeout:["480"]}')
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
if [[ "$status" != Success ]]; then
  echo "Migration command ended with status ${status:-unknown}; rollout will not run." >&2
  exit 1
fi
