#!/usr/bin/env bash
set -Eeuo pipefail
trap 'printf "VPS deployment stopped; inspect the failure through authorized private diagnostics.\n" >&2' ERR
readonly expected_sha="$1"
readonly expected_image="$2"
[[ "$expected_sha" =~ ^[0-9a-f]{40}$ ]]
[[ "$expected_image" =~ ^sha256:[0-9a-f]{64}$ ]]
cd /root/project/company-profile
[[ "$(git branch --show-current)" == main ]]
git diff --quiet && git diff --cached --quiet
[[ -s .env.docker ]]
git fetch origin main > /dev/null 2>&1
[[ "$(git rev-parse origin/main)" == "$expected_sha" ]]
[[ "$(docker image inspect "$expected_image" --format '{{.Id}}')" == "$expected_image" ]]
[[ "$(docker image inspect "$expected_image" --format '{{index .Config.Labels "org.opencontainers.image.revision"}}')" == "$expected_sha" ]]
git merge --ff-only "$expected_sha" > /dev/null 2>&1
docker compose -f docker-compose.yml --env-file .env.docker config --quiet > /dev/null 2>&1
# Keep the old image for operator-led recovery. Never prune or roll back privacy.
old_container="$(docker compose -f docker-compose.yml --env-file .env.docker ps -q app 2>/dev/null)"
if [[ -n "$old_container" ]]; then
  old_image="$(docker inspect "$old_container" --format '{{.Image}}')"
  if ! docker image inspect "autentik-web:before-contact-${expected_sha}" > /dev/null 2>&1; then
    docker tag "$old_image" "autentik-web:before-contact-${expected_sha}"
  fi
fi
docker tag "$expected_image" autentik-web:local
docker compose -f docker-compose.yml --env-file .env.docker up -d --no-build --pull never --force-recreate --wait --wait-timeout 180 app > /dev/null 2>&1
container="$(docker compose -f docker-compose.yml --env-file .env.docker ps -q app 2>/dev/null)"
[[ -n "$container" ]]
[[ "$(docker inspect "$container" --format '{{.Image}}')" == "$expected_image" ]]
[[ "$(docker inspect "$container" --format '{{index .Config.Labels "org.opencontainers.image.revision"}}')" == "$expected_sha" ]]
[[ "$(docker inspect "$container" --format '{{.State.Health.Status}}')" == healthy ]]
printf 'Approved Contact B revision/image verified. Production functional acceptance remains operator-led.\n'
