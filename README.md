# Tic-Tac-Toe Capstone — Backend (Redes de Computadoras 2)

![Node](https://img.shields.io/badge/node->=20-green) ![Express](https://img.shields.io/badge/express-4.18.2-lightgrey) ![Socket.io](https://img.shields.io/badge/socket.io-4.8.4-black) ![Prisma](https://img.shields.io/badge/prisma-5.22.0-blue)

Proyecto Capstone de la materia "Redes de Computadoras 2" (Jala University). Es un backend en Node.js que proporciona una API REST y un servidor de WebSockets para un juego de Tic-Tac-Toe en tiempo real.

## Stack Tecnológico

Versiones exactas según `package.json`:

*   **Node.js**: `>=20`
*   **Express**: `^4.18.2`
*   **Socket.IO**: `^4.8.4`
*   **Prisma**: `^5.22.0`
*   **PostgreSQL**: `16-alpine` (vía Docker)
*   **Mocha**: `^10.2.0`
*   **ESLint**: `^8.57.0`

## Objetivos Académicos
Este proyecto demuestra el dominio de los siguientes conceptos clave de la materia:
- **Modelo Cliente-Servidor:** Aplicación estructurada en frontend y backend separados.
- **Patrón Event Bus / PubSub:** Comunicación desacoplada en tiempo real usando Socket.IO.
- **WebSockets sobre TCP/IP:** Conexiones persistentes bidireccionales.
- **Seguridad y Criptografía (TLS, bcrypt, JWT):** Proxy inverso con HTTPS, almacenamiento seguro de contraseñas y autenticación sin estado (stateless).
- **Análisis de Tráfico:** Preparado para análisis de tramas con Wireshark.
- **Docker y Redes Virtuales:** Despliegue en contenedores usando Docker Compose y una red privada puente (`capstone_net`).

---

## Arquitectura de Red y Contenedores

```mermaid
flowchart LR
    Browser((Navegador)) -->|HTTPS :443| Proxy[Proxy TLS Nginx]
    
    subgraph capstone_net [Red Privada: capstone_net]
        Proxy -->|HTTP :80| Frontend[Contenedor Frontend]
        Proxy -->|HTTP/WS :3000| Backend[Contenedor Backend]
        Backend -->|TCP :5432| DB[(PostgreSQL)]
    
        style Proxy fill:#f9f,stroke:#333,stroke-width:2px
        style Backend fill:#bbf,stroke:#333,stroke-width:2px
        style DB fill:#bfb,stroke:#333,stroke-width:2px
    end
```

*Este diagrama muestra el flujo de la red aislada `capstone_net` definida en Docker Compose, en la cual Nginx actúa como Proxy Reverso TLS para enrutar tráfico dinámico hacia Express.*


### Componentes Internos del Backend
```mermaid
flowchart TD
    API[REST Routes] --> Service[Services]
    Socket[Socket.IO Handlers] <--> EventBus((EventBus))
    EventBus <--> Service
    Service --> Engine[Tic-Tac-Toe Engine]
    Service --> Repo[Repository]
    Repo --> Prisma[Prisma ORM]
    Prisma --> DB[(PostgreSQL)]
```

*Se describe la arquitectura interna del servidor: controladores REST y handlers de WebSockets interactúan mutuamente a través del EventBus, el cual orquesta la lógica con los Servicios y el Repositorio de Prisma.*


---

## Secuencia de Autenticación y Conexión (JWT)

```mermaid
sequenceDiagram
    participant C as Cliente
    participant REST as API REST
    participant WS as Socket.IO Server
    
    C->>REST: POST /api/auth/login (username, password)
    REST-->>C: 200 OK + JWT Token
    
    C->>WS: ws:// (Handshake con token en `auth`)
    WS->>WS: Middleware valida JWT
    alt Token Inválido
        WS-->>C: error:event (No autorizado)
        WS->>WS: Cierra conexión
    else Token Válido
        WS-->>C: Conexión Establecida
        WS->>C: users:online (Broadcast)
    end
```

*El proceso de handshake muestra cómo el backend valida el JWT provisto en el inicio de la conexión WebSocket. Si es inválido, rechaza la conexión con `UNAUTHORIZED`.*


---

## Secuencia de Juego (Lobby a Fin de Partida)

```mermaid
sequenceDiagram
    participant P1 as Player 1 (X)
    participant P2 as Player 2 (O)
    participant S as Servidor WS
    
    P1->>S: lobby:invite {toUserId: P2}
    S->>P2: lobby:invite:received
    P2->>S: lobby:invite:accept
    S->>P1: game:started {gameId, playerX, playerO}
    S->>P2: game:started {gameId, playerX, playerO}
    
    P1->>S: game:move {position: 4}
    S->>P1: game:state {board, currentTurn: O}
    S->>P2: game:state {board, currentTurn: O}
    
    Note over P1, P2: ... Jugadas sucesivas ...
    
    P2->>S: game:move {position: 0}
    S->>P1: game:over {result: 'O_WIN', winner: 'P2'}
    S->>P2: game:over {result: 'O_WIN', winner: 'P2'}
```

*Aquí podemos observar el ciclo de vida del juego: el backend actúa como broker de las invitaciones y finalmente como Autoridad validando las jugadas y emitiendo el estado final.*


---

## Estados de una Partida (Tic-Tac-Toe Engine)

```mermaid
stateDiagram-v2
    [*] --> IN_PROGRESS : createInitialState()
    IN_PROGRESS --> IN_PROGRESS : applyMove() (Válido)
    IN_PROGRESS --> FINISHED : checkWinner() == Mark / isDraw() == true
    IN_PROGRESS --> ABANDONED : forfeit() (Jugador se desconecta)
    FINISHED --> [*]
    ABANDONED --> [*]
```

*Diagrama de la máquina de estados del motor del Tic-Tac-Toe, controlando que no existan transiciones ilegales durante una partida en curso.*


---

## Modelo de Base de Datos (Entity-Relationship)

```mermaid
erDiagram
    User ||--o{ Game : "gamesAsX"
    User ||--o{ Game : "gamesAsO"
    User ||--o{ Game : "gamesWon"

    User {
        String id PK
        String username UK
        String passwordHash
        DateTime createdAt
    }

    Game {
        String id PK
        String playerXId FK
        String playerOId FK
        String winnerId FK "nullable"
        String status "IN_PROGRESS, FINISHED, ABANDONED"
        String result "X_WIN, O_WIN, DRAW, ABANDON, nullable"
        Json board
        DateTime startedAt
        DateTime endedAt "nullable"
    }
```

---

## Diagrama de Despliegue de Red

El despliegue con `docker-compose` aísla los componentes. **Solo el puerto 443 del Proxy (Nginx) se expone al host local**.
La base de datos (5432), el backend (3000) y el frontend (80) residen internamente en la subred aislada `172.28.0.0/16`.

---

## Modelo de Seguridad
- **Hash de Contraseñas:** Se usa `bcryptjs` (factor 10) para evitar almacenar texto plano.
- **Stateless JWT:** No se guardan sesiones en memoria. El servidor valida firmas criptográficas de los tokens emitidos.
- **TLS (Transport Layer Security):** El proxy inverso Nginx cifra el tráfico HTTP/WS con un certificado autofirmado, previniendo ataques Man-in-the-Middle.
- **Aislamiento de BD:** PostgreSQL no mapea puertos al entorno host. Solo el contenedor backend puede alcanzarlo mediante la red bridge de Docker.

---

## Guía de Análisis con Wireshark

Para demostrar los conocimientos de la materia, puedes usar Wireshark sobre tu interfaz local (`loopback` o `docker0`).

**Filtros Útiles:**
- HTTP Plano (si bypasses TLS temporalmente para pruebas): `tcp.port == 3000`
- Handshakes WebSocket: `websocket`
- Tráfico Cifrado: `tls`

**Práctica Sugerida:**
1. Desactiva TLS temporalmente accediendo por `http://localhost:3000`. Captura un login y observa cómo viajan tus credenciales en texto claro (¡peligro!).
2. Restaura TLS (`https://localhost`). Repite la captura usando el filtro `tls` y verifica que el payload ahora es incomprensible (Application Data encriptada).
3. Inspecciona el 3-way handshake de TCP (`tcp.flags.syn == 1`) antes de cualquier conexión WebSocket.

**Tutorial guiado de captura + descifrado TLS (SSLKEYLOGFILE):** ver
[`docs/PACKET-CAPTURE-TUTORIAL.md`](docs/PACKET-CAPTURE-TUTORIAL.md), y la demo
self-contained `scripts/tls-capture-demo.sh` que genera el pcap con el
3-way handshake de TCP, `Client/Server Hello` de TLS 1.3 y el HTTP descifrado.

---

## Cómo Levantar el Proyecto

### Local (Desarrollo sin Docker)

> **Observabilidad opcional:** además del backend y el DSL puedes levantar el
> stack de monitoreo (Prometheus + Loki + Grafana, dashboards RED de los logs
> del backend) con `docker compose -f docker-compose.monitoring.yml up -d`
> (opción `--profile demo` incluye el backend containerizado con logs y
> SSLKEYLOGFILE en `/tmp/capstone-logs`). Ver [`docs/OBSERVABILITY.md`](docs/OBSERVABILITY.md).
1. Instala dependencias: `npm install`
2. Copia y edita `.env`: `cp .env.example .env`
3. Levanta una base de datos Postgres (o usa el docker-compose parcial).
4. Corre migraciones: `npm run prisma:deploy` (o `npm run prisma:migrate` en desarrollo)
5. Siembra usuarios de prueba: `npm run seed`
6. Ejecuta el entorno dev: `npm run dev`

#### Usuarios de prueba (`npm run seed`)

El seed (`prisma/seed.js`) crea dos cuentas idempotentes para probar la app:

| Usuario | Contraseña | Rol |
|---|---|---|
| `admin` | `Admin123!` | Administrador (ve el panel `/admin`) |
| `player` | `Player123!` | Usuario normal |

> El rol **no** vive en la base de datos: se deriva de la allowlist `ADMIN_USERNAMES`
> del backend. Para que `admin` vea el panel, el `.env` debe incluir
> `ADMIN_USERNAMES=admin` (así viene en `.env.example`). Credenciales **solo locales**.

### Docker (Producción Simulada)
1. Genera los certificados TLS: `sh infra/certs/generate-certs.sh`
2. Levanta los servicios: `docker-compose --profile tls up --build -d`
3. Accede al frontend en `https://localhost` (Acepta el riesgo del certificado autofirmado en el navegador).

---

## Probar el Backend

Con la API levantada en local (`npm run dev`, por defecto en `http://localhost:3000`):

### REST con Postman

1. Importa la colección y el environment de [`docs/postman/`](docs/postman/):
   - `capstone-backend.postman_collection.json`
   - `capstone-backend.postman_environment.json`
2. Selecciona el environment **Capstone Backend · Local**.
3. Ejecuta primero la carpeta `01 · Auth` (crea el usuario y guarda `token`); después
   `02 · Users`, `03 · Games`, `04 · Scoreboard` y `05 · Realtime`.

La colección cubre **todos los endpoints implementados** (20 requests) y encadena el `token`
entre carpetas. Detalle en [`docs/postman/README.md`](docs/postman/README.md).

### REST rápido con `curl`

    # 1. Registro (devuelve { token, user })
    curl -s -X POST http://localhost:3000/api/auth/register \
      -H 'Content-Type: application/json' \
      -d '{"username":"ana","password":"secret123"}'

    # 2. Perfil con el token del paso 1
    curl -s http://localhost:3000/api/auth/me -H "Authorization: Bearer <TOKEN>"

    # 3. Scoreboard (público)
    curl -s http://localhost:3000/api/scoreboard

---

## Probar los Sockets

Socket.IO no es HTTP plano: es un protocolo sobre **TCP** que primero **negocia** por HTTP y
luego **actualiza** la conexión a WebSocket. Aquí está el porqué de cada paso, que es
justamente lo que evalúa la materia.

### Conceptos de red que se practican

- **TCP y 3-way handshake:** antes de cualquier WebSocket hay una conexión TCP
  (`SYN → SYN/ACK → ACK`) contra el puerto `3000`. En Wireshark se ve con
  `tcp.flags.syn == 1`.
- **HTTP Upgrade (101 Switching Protocols):** Socket.IO arranca con peticiones HTTP
  (`GET /socket.io/?EIO=4&transport=polling`). Cuando el entorno permite WebSocket, el
  servidor responde `101` y el canal HTTP se convierte en un canal **full-duplex persistente**.
- **Capa de aplicación:** WebSocket vive **sobre TCP**, no sobre HTTP. El handshake sí es HTTP,
  pero los frames ya no; por eso Wireshark los clasifica como `websocket` y no como `http`.
- **Persistencia vs. request/response:** REST abre y cierra una conexión por consulta; el
  WebSocket se mantiene abierto y permite **push** del servidor (eventos `users:online`,
  `game:state`, `game:over`) sin que el cliente pregunte.
- **Seguridad en el handshake:** el JWT viaja en el payload de `auth` del handshake
  (`io(url, { auth: { token } })`), nunca en la URL. El servidor lo valida **antes** de aceptar
  la conexión; si falla, la rechaza con `UNAUTHORIZED`. Con TLS, todo el canal va cifrado.
- **Pub/Sub (EventBus):** el servidor desacopla módulos con un bus de eventos interno; los
  handlers traducen esos eventos a mensajes dirigidos a **salas** (`user:<id>`), lo que permite
  notificar a todas las pestañas de un usuario a la vez.

### Demo automática (dos jugadores reales)

El script [`scripts/socket-smoke.mjs`](scripts/socket-smoke.mjs) registra dos usuarios por
REST, abre **dos conexiones WebSocket autenticadas**, los reta, acepta y juega una partida
completa hasta `game:over`, e imprime el scoreboard:

    # Backend levantado en otra terminal (npm run dev)
    node scripts/socket-smoke.mjs
    # BASE_URL=http://localhost:3000 node scripts/socket-smoke.mjs

El script [`scripts/tls-capture-demo.sh`](scripts/tls-capture-demo.sh) complementa lo
anterior con la demo de captura y descifrado TLS 1.3 (ver
[`docs/PACKET-CAPTURE-TUTORIAL.md`](docs/PACKET-CAPTURE-TUTORIAL.md)).

Salida esperada (resumida):

    users:online -> smoke_x_…, smoke_o_…
    lobby:invite:received en O -> de smoke_x_…
    game:started -> gameId=… (X=…, O=…)
    game:state -> [X X X O O _ _ _ _]
    game:over -> result=X_WIN winner=smoke_x_…
    scoreboard -> [{"username":"smoke_x_…","wins":1}]

### Observarlo "a mano"

1. **DevTools del navegador** → *Network* → filtro *WS*: al abrir el lobby verás la conexión
   `socket.io/?EIO=4&transport=websocket` en estado `101 Switching Protocols` y los frames de
   cada evento (`users:online`, `lobby:invite:received`, `game:state`, …).
2. **Wireshark** → filtro `websocket`: verás primero el 3-way handshake TCP y luego las tramas.
   Con TLS activo (`https`/`wss`) verás `tls` y contenido cifrado (Application Data), que es el
   objetivo del análisis de T-14.
3. **Dos navegadores** con el frontend real: es el flujo E2E de T-13.

> El contrato exacto de cada evento (nombres, payloads y códigos de error) está en
> [`docs/EVENTS.md`](docs/EVENTS.md).

---

## Convenciones de Equipo

Se sigue el modelo **GitFlow**.

```mermaid
gitGraph
    commit
    branch develop
    checkout develop
    commit
    branch feature/my-feature
    checkout feature/my-feature
    commit
    commit
    checkout develop
    merge feature/my-feature
```

*   **Commits**: Atómicos, en inglés, bajo convención *Conventional Commits* (ej. `feat: add logic`, `fix: handle error`, `docs: update readme`).
*   **Merge Requests**: Todo código se fusiona a `develop` mediante un MR en GitLab. La política requiere que las pipelines (CI) pasen (Lint, Test, Build) sin forzar *pushes*.
*   **Linter**: Utilizamos `oxlint` para análisis ultra-rápido en frontend. Es mucho más veloz que ESLint, permitiendo iteraciones ágiles, aunque menos configurable.

---

## Estado del Proyecto (Checklist)
- [x] Estructura inicial y dependencias (Express, Socket.IO, Prisma).
- [x] Esquema de Base de Datos y migraciones (PostgreSQL).
- [x] Autenticación REST completa (`register` / `login` / `me`) con bcrypt + JWT.
- [x] Servidor Socket.IO con handshake JWT autenticado.
- [x] Motor Tic-Tac-Toe puro (`createInitialState` / `isValidMove` / `applyMove` / `checkWinner` / `isDraw` / `forfeit`) con tests.
- [x] Persistencia de partidas (`game.repository`) + endpoints REST de historial.
- [x] Scoreboard global (`GET /api/scoreboard`); las victorias por abandono cuentan para quien se quedó.
- [x] Dockerización, proxy inverso Nginx (TLS) y **despliegue en Azure**.
- [x] Pipelines de CI/CD (GitLab) + runner self-managed en la VM.
- [x] Handlers realtime de presencia (`users:online`), lobby (invitaciones) y juego (`game:move` / `game:leave` / `game:rejoin`) (T-06 / T-07 / T-08).
- [x] Jugador CPU / bot server-side (`isBot`, `bot.service` + `bot.strategy`) — opcional **#11 (T-17)**; partidas contra el bot, excluidas del ranking.
- [x] Dashboard admin in-app: REST `GET /api/admin/stats` + realtime `admin:subscribe`/`admin:metrics`, con allowlist `ADMIN_USERNAMES` — opcional **#13 (T-18)**.
- [x] UI del juego (T-09) y vista de Scoreboard (T-11B) en el frontend (repo `redes2-capstone-frontend`).
- [ ] **(Pendiente)** Pruebas E2E multijugador (T-13) y análisis Wireshark (T-14).

## Despliegue (Azure)

- **URL pública:** `https://68.211.88.170` (certificado **autofirmado** → el navegador mostrará un aviso; es esperado).
- **Health:** `https://68.211.88.170/health` → `{"status":"OK"}`.
- **Flujo CD:** el pipeline de `main` corre `lint → test → build → publish → deploy`. El job **`deploy_to_azure` es manual** (environment `production`).
- **Documentación relacionada:** [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md), [docs/CI.md](docs/CI.md) y [docs/RUNNERS.md](docs/RUNNERS.md).

## API & WebSockets Contract
* [REST API Contract](docs/API.md)
* [WebSocket Events Contract](docs/EVENTS.md)
