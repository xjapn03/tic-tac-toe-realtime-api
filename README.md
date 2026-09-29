# Tic-Tac-Toe Capstone — Backend (Redes de Computadoras 2)

Proyecto Capstone de la materia "Redes de Computadoras 2" (Jala University). Es un backend en Node.js que proporciona una API REST y un servidor de WebSockets para un juego de Tic-Tac-Toe en tiempo real.

## 1. Objetivos Académicos
Este proyecto demuestra el dominio de los siguientes conceptos clave de la materia:
- **Modelo Cliente-Servidor:** Aplicación estructurada en frontend y backend separados.
- **Patrón Event Bus / PubSub:** Comunicación desacoplada en tiempo real usando Socket.IO.
- **WebSockets sobre TCP/IP:** Conexiones persistentes bidireccionales.
- **Seguridad y Criptografía (TLS, bcrypt, JWT):** Proxy inverso con HTTPS, almacenamiento seguro de contraseñas y autenticación sin estado (stateless).
- **Análisis de Tráfico:** Preparado para análisis de tramas con Wireshark.
- **Docker y Redes Virtuales:** Despliegue en contenedores usando Docker Compose y una red privada puente (`capstone_net`).

---

## 2. Arquitectura de Red y Contenedores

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

---

## 3. Secuencia de Autenticación y Conexión (JWT)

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

---

## 4. Secuencia de Juego (Lobby a Fin de Partida)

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

---

## 5. Estados de una Partida (Tic-Tac-Toe Engine)

```mermaid
stateDiagram-v2
    [*] --> IN_PROGRESS : createInitialState()
    IN_PROGRESS --> IN_PROGRESS : applyMove() (Válido)
    IN_PROGRESS --> FINISHED : checkWinner() == Mark / isDraw() == true
    IN_PROGRESS --> ABANDONED : forfeit() (Jugador se desconecta)
    FINISHED --> [*]
    ABANDONED --> [*]
```

---

## 6. Modelo de Base de Datos (Entity-Relationship)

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

## 7. Diagrama de Despliegue de Red

El despliegue con `docker-compose` aísla los componentes. **Solo el puerto 443 del Proxy (Nginx) se expone al host local**.
La base de datos (5432), el backend (3000) y el frontend (80) residen internamente en la subred aislada `172.28.0.0/16`.

---

## 8. Modelo de Seguridad
- **Hash de Contraseñas:** Se usa `bcryptjs` (factor 10) para evitar almacenar texto plano.
- **Stateless JWT:** No se guardan sesiones en memoria. El servidor valida firmas criptográficas de los tokens emitidos.
- **TLS (Transport Layer Security):** El proxy inverso Nginx cifra el tráfico HTTP/WS con un certificado autofirmado, previniendo ataques Man-in-the-Middle.
- **Aislamiento de BD:** PostgreSQL no mapea puertos al entorno host. Solo el contenedor backend puede alcanzarlo mediante la red bridge de Docker.

---

## 9. Guía de Análisis con Wireshark

Para demostrar los conocimientos de la materia, puedes usar Wireshark sobre tu interfaz local (`loopback` o `docker0`).

**Filtros Útiles:**
- HTTP Plano (si bypasses TLS temporalmente para pruebas): `tcp.port == 3000`
- Handshakes WebSocket: `websocket`
- Tráfico Cifrado: `tls`

**Práctica Sugerida:**
1. Desactiva TLS temporalmente accediendo por `http://localhost:3000`. Captura un login y observa cómo viajan tus credenciales en texto claro (¡peligro!).
2. Restaura TLS (`https://localhost`). Repite la captura usando el filtro `tls` y verifica que el payload ahora es incomprensible (Application Data encriptada).
3. Inspecciona el 3-way handshake de TCP (`tcp.flags.syn == 1`) antes de cualquier conexión WebSocket.

---

## 10. Cómo Levantar el Proyecto

### Local (Desarrollo sin Docker)
1. Instala dependencias: `npm install`
2. Copia y edita `.env`: `cp .env.example .env`
3. Levanta una base de datos Postgres (o usa el docker-compose parcial).
4. Corre migraciones: `npx prisma migrate dev --name init`
5. Ejecuta el entorno dev: `npm run dev`

### Docker (Producción Simulada)
1. Genera los certificados TLS: `sh infra/certs/generate-certs.sh`
2. Levanta los servicios: `docker-compose --profile tls up --build -d`
3. Accede al frontend en `https://localhost` (Acepta el riesgo del certificado autofirmado en el navegador).

---

## 11. Convenciones del Equipo (GitFlow & Commits)
- Ramas: `main` (producción), `develop` (integración), `feature/*` (nuevas características).
- Commits: Conventional Commits (`feat:`, `chore:`, `fix:`, `refactor:`, `test:`, `docs:`).

---

## 12. Estado del Proyecto (Checklist)
- [x] Estructura inicial y dependencias (Express, Socket.IO, Prisma).
- [x] Esquema de Base de Datos y relaciones (PostgreSQL).
- [x] Esqueleto de Autenticación (JWT, bcrypt).
- [x] Infraestructura WebSockets (EventBus, Middleware).
- [x] Esqueleto del Motor del Juego (Tic-Tac-Toe puro).
- [x] Módulos de Lobby, Usuarios Online y Ranking de Scoreboard.
- [x] Dockerización y Proxy Inverso con Nginx (TLS).
- [x] Pipelines de CI (GitLab).
- [ ] **(Pendiente por el equipo)** Lógica de negocio dentro de los servicios.
- [ ] **(Pendiente por el equipo)** Frontend en React consumiendo los endpoints y sockets.
\n## 13. API & WebSockets Contract\n* [REST API Contract](docs/API.md)\n* [WebSocket Events Contract](docs/EVENTS.md)
