#!/usr/bin/env bash
# Registra este host como GitLab Runner con executor `docker` + privileged.
#
# Token: se obtiene en GitLab -> grupo/capstone -> Build -> Runners ->
#        "New group runner" (Linux). Empieza por `glrt-`.
#
# Uso:
#   sudo RUNNER_TOKEN="glrt-XXXXXXXX" bash infra/runner/register-runner.sh <descripcion>
#
# Variables opcionales:
#   RUNNER_URL   (default https://gitlab.com)
#   RUNNER_IMAGE (default node:20-alpine)
set -euo pipefail

RUNNER_URL="${RUNNER_URL:-https://gitlab.com}"
RUNNER_IMAGE="${RUNNER_IMAGE:-node:20-alpine}"
DESCRIPTION="${1:-$(hostname)}"

if [[ "${EUID}" -ne 0 ]]; then
  echo "Ejecuta este script con sudo." >&2
  exit 1
fi

if [[ -z "${RUNNER_TOKEN:-}" ]]; then
  echo "Falta RUNNER_TOKEN. Crea el runner en GitLab (grupo -> Build -> Runners -> New group runner) y copia el token glrt-..." >&2
  exit 1
fi

if ! command -v gitlab-runner >/dev/null 2>&1; then
  echo "gitlab-runner no está instalado. Ver docs/RUNNERS.md para instalarlo." >&2
  exit 1
fi

# run-untagged=true permite que el runner tome jobs SIN tags, de modo que GitLab
# pueda usarlo como respaldo (o principal) junto a los shared runners.
gitlab-runner register \
  --non-interactive \
  --url "$RUNNER_URL" \
  --token "$RUNNER_TOKEN" \
  --executor docker \
  --docker-image "$RUNNER_IMAGE" \
  --docker-privileged \
  --docker-volumes /cache \
  --description "$DESCRIPTION" \
  --run-untagged=true \
  --locked=false

echo
echo "Runner '${DESCRIPTION}' registrado. Verifica con:"
echo "    sudo gitlab-runner list"
echo "    sudo gitlab-runner verify"
