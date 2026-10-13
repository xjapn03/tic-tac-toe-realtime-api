#!/usr/bin/env bash
# Instala Docker Engine (CE) en Fedora para poder usar el executor `docker` de
# gitlab-runner, incluido el servicio `docker:dind` (requiere modo privileged).
#
# Uso:  sudo bash infra/runner/install-docker-fedora.sh
#
# Si tu Fedora es tan nuevo que aún no tiene repositorio propio en
# download.docker.com, revisa docs/RUNNERS.md (se usa el repo de CentOS).
set -euo pipefail

if [[ "${EUID}" -ne 0 ]]; then
  echo "Ejecuta este script con sudo." >&2
  exit 1
fi

# Docker real responde a `docker info` y NO menciona podman.
if command -v docker >/dev/null 2>&1 \
  && docker info >/dev/null 2>&1 \
  && ! docker --version 2>&1 | grep -qi podman; then
  echo "Docker CE ya está instalado y el daemon responde. Nada que hacer."
  docker --version
  exit 0
fi

echo "==> Instalando dnf-plugins-core"
dnf -y install dnf-plugins-core

echo "==> Agregando el repositorio de Docker CE (Fedora)"
dnf config-manager addrepo --from-repofile=https://download.docker.com/linux/fedora/docker-ce.repo

echo "==> Quitando podman-docker (conflicto con docker-ce-cli; podman se mantiene)"
dnf -y remove podman-docker || true

echo "==> Instalando Docker CE + plugins"
dnf -y install docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin

echo "==> Habilitando el daemon"
systemctl enable --now docker

echo "==> Versión instalada"
docker --version

TARGET_USER="${SUDO_USER:-$USER}"
echo
echo "Hecho. Agrega tu usuario al grupo docker y reinicia sesión:"
echo "    sudo usermod -aG docker ${TARGET_USER}"
echo "    newgrp docker    # o cierra sesión y vuelve a entrar"
