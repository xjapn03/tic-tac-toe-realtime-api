# Despliegue (Azure) — Runbook

Documento operativo del despliegue del Capstone en la VM de Azure.

## Arquitectura

```mermaid
flowchart LR
    Browser((Navegador)) -->|HTTPS 443| Proxy[Nginx proxy TLS\n68.211.88.170]
    subgraph capstone-net [Red Docker capstone_net]
        Proxy -->|:8080| FE[frontend nginx]
        Proxy -->|/api /socket.io :3000| BE[backend Express+Socket.IO]
        BE -->|:5432| DB[(PostgreSQL 16)]
    end
```

## Datos de la instancia

| Dato | Valor |
|---|---|
| Host público | `68.211.88.170` (Ubuntu 24.04) |
| URL | `https://68.211.88.170` (cert **autofirmado**) |
| Health | `https://68.211.88.170/health` → `{"status":"OK"}` |
| Directorio de despliegue | `/opt/capstone` (usuario `deploy`) |
| Runner | `azure-vm` (grupo `personal854901/capstone`), executor `docker`, privileged, `run_untagged` |

## Cómo funciona el CD

`.gitlab-ci.yml` (backend) define los stages `lint → test → build → publish → deploy`.

- En `main`, **`publish_backend`** publica `registry.gitlab.com/.../redes2-capstone/backend:<sha>` y `:latest`.
- El repo frontend publica su imagen (`publish_frontend`) como `.../redes2-capstone-frontend:<sha>` y `:latest`.
- **`deploy_to_azure`** es **manual** (`when: manual` dentro de la regla de `main`, environment `production`). Al ejecutarlo:
  1. copia `docker-compose.prod.yml` y `infra/nginx/nginx.conf` a `/opt/capstone`,
  2. genera un certificado autofirmado si no existe,
  3. escribe `/opt/capstone/.env` con `BACKEND_IMAGE`, `FRONTEND_IMAGE` y credenciales,
  4. hace `docker login` con un deploy token y luego `docker compose pull && up -d`.

## Requisitos de la VM

- Docker Engine + plugin `compose`.
- `openssl` (para el cert autofirmado).
- Acceso de salida a `gitlab.com` y al Container Registry.
- NSG: **80 y 443 abiertos**, **22 restringido**, 3000/5432 cerrados.
- `/opt/capstone` escribible por el usuario de deploy (`deploy`).

## Variables CI/CD (proyecto backend, environment_scope `production`)

`AZURE_HOST`, `AZURE_USER`, `AZURE_SSH_KEY` (env_var con la clave multilínea), `POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_DB`, `DATABASE_URL`, `JWT_SECRET`, `CORS_ORIGIN`, `ADMIN_USERNAMES`, `FRONTEND_REGISTRY_IMAGE`, `REGISTRY_DEPLOY_USER`, `REGISTRY_DEPLOY_TOKEN`. (Opcional: `FRONTEND_IMAGE_TAG` para fijar un tag en el rollback.)

> **`ADMIN_USERNAMES` es obligatoria para el panel admin in-app (T-18).** Es una allowlist separada por comas (p. ej. `admin,juan`). El job `deploy_to_azure` la escribe en `/opt/capstone/.env`. Si la variable **no está definida** en CI/CD, el `.env` queda con la lista **vacía** y **ningún** usuario podrá entrar a `/admin` (el backend responde `403`). Verifícala antes de cada despliegue.

> `AZURE_SSH_KEY` se crea como **env_var** (no File): se comprobó que como variable *File* el archivo llegaba vacío al job. El job la escribe con `printf '%s\n' "$AZURE_SSH_KEY" > ~/.ssh/deploy_key`.

## Acceso humano a la VM (mientras tanto)

- Usuarios: `juan`, `danna`, `lucas` (grupos `sudo` + `docker`), y `admin_user`.
- Llave genérica compartida (rotar): `ssh -i capstone_azure TU_USUARIO@68.211.88.170`.
- Password temporal: `TicTacToe#2026`.
- Para rotar: cada integrante genera su llave y entrega **solo la pública**; se agrega a su `authorized_keys` y luego se elimina la genérica.

## Operación

**Desplegar / actualizar:** mergear a `main` (publica imágenes) → ejecutar el job manual `deploy_to_azure`.

**Rollback:** el compose usa `BACKEND_IMAGE` / `FRONTEND_IMAGE`. Para volver a una versión previa, fijar en `/opt/capstone/.env` los tags anteriores (`.../backend:<sha>` y `...-frontend:<sha>`) y correr `docker compose up -d`. Alternativa más simple: re-ejecutar el job manual fijando la variable `FRONTEND_IMAGE_TAG` al tag deseado.

**Rotación de secretos:** `POSTGRES_PASSWORD`, `DATABASE_URL`, `JWT_SECRET` (variables CI/CD) y las llaves SSH. Tras rotar `POSTGRES_PASSWORD`, actualizar `DATABASE_URL` y redeployar.
