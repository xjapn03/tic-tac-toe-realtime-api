# Runners — VM de Azure y GitLab compartidos

Este documento explica cómo montar un **runner propio** (en la VM de Azure) para
que los jobs de CI corran sin depender de los shared runners de GitLab, con
**fallback automático** entre ambos.

## Idea clave: jobs sin tags + `run_untagged`

El pipeline **no** pone `tags` a los jobs (déjalo así). Entonces GitLab agenda
cada job en el **primer runner libre**, sea un shared runner de GitLab o uno
propio. Para que un runner propio acepte jobs sin tag hay que registrarlo con
**`run_untagged = true`** (por defecto al registrar sin `--tag-list`).

> Si algún día quieren *forzar* el uso del runner propio para ahorrar minutos,
> habría que poner `tags` a los jobs y **perderían** el fallback. El objetivo
> aquí es "el que esté disponible", así que se dejan sin tags.

## ¿De dónde saco el token del runner?

El token **no** es un secreto de aplicación: se genera en GitLab al crear el runner.

1. En GitLab: **grupo `personal854901/capstone` → Build → Runners → New group runner**.
   (Usar el **grupo** para que sirva a los dos repos, backend y frontend.)
2. Elegir plataforma **Linux** y crear el runner.
3. GitLab muestra un **authentication token** (empieza por `glrt-...`). Cópialo.
4. Ese token es lo que pasas a `infra/runner/register-runner.sh` (variable
   `RUNNER_TOKEN`). No se vuelve a mostrar, pero puedes regenerarlo desde la misma página.

## Requisitos del host

- Docker Engine (para el executor `docker` con `--docker-privileged`, que es lo
  que necesita el servicio `docker:dind` de los jobs `build`/`publish`).
- `gitlab-runner` instalado.
- Salida a `https://gitlab.com` por 443.

## VM de Azure (Ubuntu LTS)

```bash
# 1) Docker Engine (repositorio oficial)
curl -fsSL https://get.docker.com | sudo sh
sudo usermod -aG docker "$USER"   # cierra sesión y vuelve a entrar

# 2) gitlab-runner
curl -L "https://packages.gitlab.com/install/repositories/runner/gitlab-runner/script.deb.sh" | sudo bash
sudo apt-get install -y gitlab-runner

# 3) Registrar (token del grupo, ver arriba)
sudo RUNNER_TOKEN="glrt-XXXXXXXX" bash infra/runner/register-runner.sh azure-vm

# 4) Verificar
sudo gitlab-runner list
sudo gitlab-runner verify
```

> La VM **no** necesita puertos entrantes para el runner (solo salida 443 a
> gitlab.com). El NSG sí debe permitir 22/80/443 para el despliegue (ver T-16).

## `config.toml` de referencia

Tras registrar, el archivo `/etc/gitlab-runner/config.toml` queda similar a:

```toml
concurrent = 2
check_interval = 3

[[runners]]
  name = "azure-vm"
  url = "https://gitlab.com"
  token = "glrt-XXXXXXXX"
  executor = "docker"
  run_untagged = true          # acepta jobs sin tags -> fallback con shared runners
  [runners.docker]
    image = "node:20-alpine"
    privileged = true          # requerido por docker:dind (build/publish)
    volumes = ["/cache"]
    pull_policy = "if-not-present"
```

## Diagnóstico

- Estado de tus runners: **grupo → Build → Runners**.
- Si un job sigue en `pending`: revisar que el runner esté **online** y con
  `run_untagged = true`; revisar la cuota de shared runners en *Usage Quotas*.
- Logs del runner: `journalctl -u gitlab-runner -f` o `sudo gitlab-runner --debug run`.
