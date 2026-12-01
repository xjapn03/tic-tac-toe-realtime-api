# Tic-Tac-Toe Realtime — API

![CI](https://github.com/xjapn03/tic-tac-toe-realtime-api/actions/workflows/ci.yml/badge.svg)
![License](https://img.shields.io/badge/License-MIT-green.svg)
![Node](https://img.shields.io/badge/Node.js-22-339933?logo=node.js&logoColor=white)
![Express](https://img.shields.io/badge/Express-4-000000?logo=express&logoColor=white)
![Socket.IO](https://img.shields.io/badge/Socket.IO-4.8-010101?logo=socket.io&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-16-4169E1?logo=postgresql&logoColor=white)
![Prisma](https://img.shields.io/badge/Prisma-5-2D3748?logo=prisma&logoColor=white)

Backend for a **realtime Tic-Tac-Toe** game: REST API + Socket.IO gateway, JWT authentication, persistent games and players, a CPU opponent, an admin dashboard and operational monitoring.

## Overview

The service exposes REST endpoints for auth, users, games and scores, and a Socket.IO namespace for live gameplay (lobby, invitations, moves, presence and reconnection). PostgreSQL is accessed through Prisma.

## Features

- **Authentication:** JWT (bcrypt password hashing), protected REST routes and authenticated socket handshake.
- **Realtime gameplay:** Socket.IO events for lobby, invitations, board updates, turn enforcement and game over.
- **Resilience:** disconnect grace window with `game:rejoin`; automatic forfeit after the grace period.
- **CPU opponent:** configurable move delay for a natural single-player experience.
- **Admin:** allowlisted admins (`ADMIN_USERNAMES`) with `GET /api/admin/stats` and live `admin:metrics` snapshots.
- **Data:** Prisma schema + migrations; users, games and scoreboard persistence.
- **Operability:** Docker Compose, TLS Nginx reverse proxy, Prometheus/Grafana monitoring stack, Winston logging.
- **Quality:** Mocha + Supertest unit/integration tests, ESLint.

## Architecture

```mermaid
flowchart LR
    B[Browser] -->|HTTPS / WSS| P[Nginx TLS proxy]
    P --> FE[Web app]
    P -->|HTTP / WS| API[Express + Socket.IO]
    API --> DB[(PostgreSQL)]
    API --> M[Prometheus / Grafana]
```

## Tech stack

| Area | Technology |
|---|---|
| Runtime | Node.js 22 |
| HTTP | Express 4 |
| Real-time | Socket.IO 4.8 |
| ORM | Prisma 5 |
| Database | PostgreSQL 16 |
| Auth | JWT, bcryptjs |
| Testing | Mocha, Supertest |
| DevOps | Docker Compose, Nginx (TLS), Prometheus/Grafana |

## Getting started

### Prerequisites
- Node.js 22+
- PostgreSQL 16 (or Docker)

### Local

```bash
cp .env.example .env      # DATABASE_URL, JWT_SECRET, ADMIN_USERNAMES
npm ci
npm run prisma:generate
npm run prisma:deploy
npm run seed
npm run dev               # http://localhost:3000
```

### Docker

```bash
docker compose up --build
# with monitoring
docker compose -f docker-compose.yml -f docker-compose.monitoring.yml up -d
```

## Testing

Integration tests require a reachable PostgreSQL instance (`DATABASE_URL`).

```bash
npm test
npm run lint
```

## CI/CD

- `.github/workflows/ci.yml` — spins up PostgreSQL, applies Prisma migrations, runs the test suite and packages the service as an artifact.
- `.github/workflows/release.yml` — on `v*` tags, builds the package and publishes a GitHub Release with generated notes.

## Project structure

```
src/
├── app.js / server.js   HTTP + Socket.IO bootstrap
├── config/              environment and logging
├── db/                  Prisma client
├── modules/             auth, users, games, scores, admin
├── realtime/            socket gateway, event bus, presence
├── middlewares/         auth, errors, rate limiting
└── utils/               helpers
prisma/                  schema, migrations, seed
```

## Contributors

See [CONTRIBUTORS.md](./CONTRIBUTORS.md).

## License

MIT — see [LICENSE](./LICENSE).
