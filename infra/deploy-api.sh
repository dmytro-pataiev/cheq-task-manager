#!/usr/bin/env bash
set -euo pipefail

region=${1:?AWS region required}
release=${2:?Image digest or stable tag required}
mode=${3:-deploy}
[[ "$release" = stable || "$release" =~ ^sha256:[a-f0-9]{64}$ ]]
[[ "$mode" = deploy || ( "$mode" = migrate && "$release" != stable ) ]]
name=cheq-api
work=/opt/cheq-container
install -d -m 755 "$work"
exec 9>"$work/deploy.lock"
flock -w 300 9

if ! command -v docker >/dev/null || ! command -v jq >/dev/null; then
  dnf -q -y install docker jq
fi
systemctl enable --now docker

config=$(aws ssm get-parameter --region "$region" --name /cheq-task-manager/api/config --query Parameter.Value --output text)
repository=$(jq -er .repository <<<"$config")
endpoint=$(jq -er .endpoint <<<"$config")
if [[ "$mode" = migrate ]]; then
  secret_arn=$(jq -er '.migration_secret_arn // error("Apply Terraform to configure the migration secret ARN")' <<<"$config")
else
  secret_arn=$(jq -er .secret_arn <<<"$config")
fi
registry=${repository%%/*}
image="$repository@$release"
if [[ "$release" = stable ]]; then image="$repository:stable"; fi

export DOCKER_CONFIG
DOCKER_CONFIG=$(mktemp -d)
trap 'find "$DOCKER_CONFIG" -maxdepth 1 -type f -name config.json -delete; rmdir "$DOCKER_CONFIG"' EXIT
aws ecr get-login-password --region "$region" | docker login --username AWS --password-stdin "$registry" >/dev/null
docker pull "$image"
curl -fsS --retry 5 https://truststore.pki.rds.amazonaws.com/global/global-bundle.pem -o "$work/global-bundle.pem"
chmod 644 "$work/global-bundle.pem"
secret=$(aws secretsmanager get-secret-value --region "$region" --secret-id "$secret_arn" --query SecretString --output text)
user=$(jq -er '.username | @uri' <<<"$secret")
password=$(jq -er '.password | @uri' <<<"$secret")
export DATABASE_URL="postgresql://$user:$password@$endpoint:5432/cheq"
unset secret password

if [[ "$mode" = migrate ]]; then
  docker run --rm --init --cap-drop ALL --security-opt no-new-privileges \
    --env DATABASE_URL --env RDS_CA_FILE=/rds-ca.pem \
    --mount "type=bind,src=$work/global-bundle.pem,dst=/rds-ca.pem,readonly" \
    "$image" ./node_modules/.bin/typeorm migration:run -d dist/db/data-source.js
  exit
fi

probe() {
  for attempt in $(seq 1 30); do
    if curl -fsS --max-time 3 http://127.0.0.1:3000/health >/dev/null 2>&1 &&
       curl -fsS --max-time 5 http://127.0.0.1:3000/tasks >/dev/null 2>&1; then
      return 0
    fi
    sleep 2
  done
  return 1
}

legacy=false
if systemctl is-active --quiet cheq-api.service; then
  legacy=true
  systemctl stop cheq-api.service
fi
if docker inspect "$name" >/dev/null 2>&1; then
  docker stop "$name" >/dev/null
  docker rename "$name" "$name-previous"
fi

if docker run -d --name "$name" --restart unless-stopped --init \
    --cap-drop ALL --security-opt no-new-privileges \
    --publish 3000:3000 --env DATABASE_URL --env RDS_CA_FILE=/rds-ca.pem \
    --mount "type=bind,src=$work/global-bundle.pem,dst=/rds-ca.pem,readonly" "$image" >/dev/null && probe; then
  if docker inspect "$name-previous" >/dev/null 2>&1; then docker rm "$name-previous" >/dev/null; fi
  if [[ "$legacy" = true ]]; then systemctl disable cheq-api.service; fi
  docker inspect --format 'Docker API healthy: {{.Config.Image}} running={{.State.Running}} user={{.Config.User}}' "$name"
else
  docker rm -f "$name" >/dev/null 2>&1 || true
  if docker inspect "$name-previous" >/dev/null 2>&1; then
    docker rename "$name-previous" "$name"
    docker start "$name" >/dev/null
  elif [[ "$legacy" = true ]]; then
    systemctl start cheq-api.service
  fi
  probe || echo "Rollback health check failed" >&2
  exit 1
fi
