# Observabilidad del capstone (Prometheus + Loki + Grafana)

> Github Docs: aqui documentamos el por que y el como funcionan las piezas de
> monitoreo del stack capstone. Concepto de base: los 3 pilares de observabilidad
> (Logs, Metrics) y el metodo RED (Rate / Errors / Duration).

## Tabla de referencia

| Componente | Uso | Concepto que se defiende | Puerto |
|---|---|---|---|
| Loki | almacen de logs | labels indexadas + LogQL | 3100 |
| Promtail | transporta logs del backend (JSON de winston) a Loki | scrape on-disk (k8s-file custom path) + pipeline | - |
| Prometheus | Metricas de series temporales | pull de scrapes con /metrics | 9090 |
| node-exporter | CPU/RAM/red/TCP del host | endpoints mas planos que textfile | 9100 |
| Grafana | Dashboards | mejor UX para Prometheus y Loki | 3001 (el 3000 ya es el backend) |

Tambien usamos **Dozzle** y **Portainer** (infraestructura per-minute del equipo
por fuera del repo) para inspeccion rapida de contenedores y su ciclo de vida.
**Kafka NO forma parte del capstone** (es un broker / streaming, no un stack de
monitoreo; la sincronizacion del juego ya la resuelve Socket.IO y en la
sustentacion seria un desvio conceptual).

## Panel de administrador in-app (T-18) vs el stack externo

Ademas del stack Prometheus/Loki/Grafana (que observa la infraestructura desde
afuera), el backend expone un **panel de administrador dentro de la propia
aplicacion** (T-18, opcional #13). No lo reemplaza: son dos capas distintas.

| Aspecto | Panel in-app (`/admin`) | Stack externo (Grafana) |
|---|---|---|
| Alcance | Estado vivo de **una** instancia del backend | Infraestructura completa (contenedores, host, retencion) |
| Fuente de datos | Estado in-memory (`users.service`, `game.service`) + `eventBus` | Logs de winston via Promtail -> Loki; `node-exporter` -> Prometheus |
| Transporte | WebSocket `admin:metrics` + `GET /api/admin/stats` | Scrapes/pull por HTTP |
| Acceso | Allowlist `ADMIN_USERNAMES` (JWT + handshake) | UI de Grafana (credenciales propias) |
| Historizacion | No (contadores por proceso, se reinician) | Si (series temporales y logs retenidos) |
| Uso en sustentacion | Demostrar usuarios/partidas/errores en tiempo real desde la app | Analisis RED, CPU/RAM del host, correlacion de logs |

El panel in-app reutiliza los mismos datos que ya mantiene el servidor (presencia
y partidas activas) y un buffer circular de errores alimentado por el
`errorHandler` de Express y por `error:event` de Socket.IO. Nunca expone datos
sensibles (sin `passwordHash`, tokens ni cuerpos de request). Los contadores son
por proceso: para series historicas la fuente sigue siendo Loki/Prometheus.

## Levantar el stack

```bash
docker compose -f docker-compose.monitoring.yml up -d
# Grafana  http://localhost:3001 (admin + ${GRAFANA_PASSWORD:-capstone})
# Prometheus http://localhost:9090, Loki http://localhost:3100
```

### Modo aided backend-demo (recomendado para la sustentacion)

Arranca el propio backend **containerizado** con su log de winston (y el
keylog de TLS) escritos en `/tmp/capstone-logs` en el host, sin cambios de
codigo:

```bash
docker compose -f docker-compose.monitoring.yml --profile demo up -d
curl http://localhost:3010/health
curl http://localhost:3010/api/scoreboard     # activa RATE en el dashboard
```

Requisitos previos:

1. Imagen local (`docker build -t capstone-backend:local .`) o `BACKEND_IMAGE=`
   en `.env` apuntando a la imagen del registry.
2. En `.env`: `POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_DB`,
   `GRAFANA_PASSWORD` y opcional `JWT_SECRET`. La BD es la misma de desarrollo
   (el demo apunta a `host.containers.internal:5432`); si tu usuario de dev es
   distinto, monta rol/privileges equivalente (ver nota en `docs/*`).

## Dashboards (verificados)

### Capstone - RED por logs (Loki)
Construyen el RED **sobre los logs de winston JSON** de `service="backend"`
(predicados LogQL verificados contra el stack vivo):

- **Rate**: `sum by (method) (rate({service="backend"} | regexp "message\":\"(?P<method>[A-Z]+) (?P<http_path>[^\"]+)\" | method=~"GET|POST|PUT|DELETE|PATCH" [1m])) * 60`
- **Errors**: `sum by (level) (rate({service="backend"} | json | level=~"warn|error" [1m])) * 60`
- **Top paths**, y el panel de logs en vivo `{service="backend"}`.

En la demo de sustentacion: x request con errores (por ejemplo `POST /api/auth/login` con credenciales
invalidas) en el panel se marca un `level=warn` (el middleware lo loguea).

### Capstone - Host (node-exporter)
CPU %, RAM %, RX/TX bytes/s y sockets TCP activos del nodo. Queries tipicas:

- `100 - (avg by (instance) (rate(node_cpu_seconds_total{mode="idle"}[2m])) * 100)`
- `(1 - node_memory_MemAvailable_bytes / node_memory_MemTotal_bytes) * 100`
- `node_netstat_Tcp_CurrEstab`

## Como se ve en la terminal

```bash
# logs con labels para filtrar
curl -H '...' "http://localhost:3100/loki/api/v1/query?query=%7Bservice%3D%22backend%22%7D&limit=5"
# relacionadas con el host
curl http://localhost:9090/api/v1/query?query=node_cpu_seconds_total
```

Promtail convierte las lineas k8s-file `"<ts> <método> P <payload>"` (del
driver `k8s-file --log-opt path`) al plain winton JSON y Promtail discute si
`message` es o no Level como labels.

## Notas / gotchas

- La pieza `docker compose` de este repo usa **rootless podman** en Fedora 44:
  el driver por defecto es `journald`; el demo fuerza `k8s-file + --log-opt
  path` para escribir fuera del `overlay-containers` del registro del storage y
  por tanto logre montarlo **read-only en Promtail** con labels estables. En
  docker real puedes usar `driver: json-file` con el path normal del default
  (`/var/lib/docker/containers/*/*.log`).
- Los usuarios de `docker compose --profile demo` necesitan exportar
  `GRAFANA_PASSWORD` si quieren otro password que no sea `capstone`.
- El backend del profile `demo` apunta a `host.containers.internal`. En
  **Azure** (deploy de prod) NO se usa este stack: el monitoring se apunta a la
  version de desarrollo local o al stack de prod local con TLS (ver
  `docs/PACKET-CAPTURE-TUTORIAL.md`).
- **Volumen de logs compartido: usar `:z` (no `:Z`).** `/tmp/capstone-logs` lo
  montan **dos** contenedores (`promtail` y `backend-demo`). Con `:Z` (etiqueta
  SELinux *privada*) el ultimo contenedor que se recrea re-etiqueta el volumen
  con **su** categoria MCS y el otro pierde el acceso: Promtail muere con
  `FATAL -- Failed to stat file /var/log/capstone/backend.log: permission
  denied` y **Loki deja de recibir logs** (los paneles RED quedan en cero).
  Con `:z` (compartido) la etiqueta es `container_file_t:s0` sin categorias y
  ambos leen/escriben sin importar quien se recree. Si vuelve a pasar:
  `docker compose -f docker-compose.monitoring.yml --profile demo up -d --force-recreate promtail backend-demo`.
