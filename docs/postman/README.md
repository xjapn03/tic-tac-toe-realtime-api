# Postman — Redes2 Capstone Backend

Colección de pruebas manuales del backend (Express + Socket.IO) del capstone de
*Redes de Computadoras 2*. Cubre **todos los endpoints ya implementados**: auth,
presencia, historial de partidas y scoreboard. El único flujo que no cubre Postman es
el de **Socket.IO autenticado** (protocolo sobre WebSocket); para eso hay una guía y un
script en el README principal (`Probar los sockets`) y en `scripts/socket-smoke.mjs`.

## Ficheros

| Fichero | Contenido |
|---|---|
| `capstone-backend.postman_collection.json` | 20 requests en 6 carpetas y 46 aserciones activas (`pm.test`) |
| `capstone-backend.postman_environment.json` | Environment `Capstone Backend · Local` (URL base, credenciales y `gameId`) |

## Requisitos

- Postman (o cualquier runner compatible con colecciones v2.1.0).
- API levantada en local:

      cp .env.example .env
      npm install
      npm run prisma:deploy     # aplica la migración inicial (o prisma:migrate en desarrollo)
      npm run dev               # http://localhost:3000

## Importar

1. Postman → **File → Import** → selecciona los dos `.json` de esta carpeta.
2. Selecciona el environment **Capstone Backend · Local** (selector de la esquina superior derecha).
3. Si tu API no escucha en `http://localhost:3000`, cambia `baseUrl` en el environment.

## Variables

| Variable | Vive en | La escribe | Para qué |
|---|---|---|---|
| `baseUrl` | environment | tú | URL base de la API |
| `password` | environment | tú | Password válido de prueba (`secretpassword`, cumple la regla 6-72) |
| `wrongPassword` | environment | tú | Password incorrecto para el caso `401` |
| `gameId` | environment | tú | UUID de una partida real para `GET /api/games/:id` (vacío → `404`) |
| `registerUsername` | colección | request 01 | Username único por ejecución (`px{{$timestamp}}`, 12 caracteres) |
| `token` | colección | requests 01 y 06 | JWT que usan `/me`, `/users/online` y `/games` |
| `userId`, `username` | colección | requests 01 y 06 | Trazabilidad del usuario autenticado |
| `tamperedToken` | colección | request 12 | Copia del token con la firma alterada |

> **No muevas `token`, `registerUsername` ni `tamperedToken` al environment.**
> Postman resuelve el environment con prioridad sobre las variables de colección:
> si `token` existiese (aunque estuviese vacío) en el environment, el
> `pm.collectionVariables.set(...)` del request 01 quedaría tapado y `/me`
> respondería `401`.

## Orden de ejecución

La carpeta `01 · Auth` está encadenada: `01 · Register (201)` crea el usuario y guarda
`token`, `userId` y `username`; los requests `02`-`12` los reutilizan para probar el
happy path y los errores. Las carpetas `02 · Users` y `03 · Games` **reutilizan ese
`token`** (endpoints protegidos con `requireAuth`), así que ejecuta `01 · Auth` antes.

Ejecuta las carpetas con el **Collection Runner** (todas las aserciones deben pasar) o
los requests en orden.

El username se genera con `{{$timestamp}}` porque las reglas de T-02B exigen
`^[A-Za-z0-9_]{3,20}$`: `px` + 10 dígitos = 12 caracteres válidos y únicos por corrida.

## Cobertura actual

| Carpeta | Issue | Requests | Estado |
|---|---|---|---|
| `00 · Sanity` | — | 1 | ✅ `GET /health` |
| `01 · Auth` | T-02B | 12 | ✅ register, login, me, 400/401 |
| `02 · Users` | T-06 | 2 | ✅ `GET /api/users/online` (200 y 401 sin token) |
| `03 · Games` | T-10 | 3 | ✅ historial (200/401) y detalle (404) |
| `04 · Scoreboard` | T-11A | 1 | ✅ `GET /api/scoreboard` (público) |
| `05 · Realtime Socket.IO` | T-05 | 1 | ✅ handshake engine.io (200) |

Casos de `01 · Auth`: registro válido (`201`), username duplicado (`400`), sin password
(`400`), username con formato inválido (`400`), body vacío (`400`), login válido (`200`),
password incorrecto (`401`), usuario inexistente (`401`), `/me` con Bearer válido (`200`),
`/me` sin token / token inválido / token alterado (`401`). En `01`, `06` y `09` se verifica
explícitamente que `passwordHash` **nunca** aparece en la respuesta.

> **`GET /api/users/online`** devuelve el registro de presencia en memoria, que se alimenta
> con las conexiones **WebSocket**: si no hay clientes conectados por sockets, la lista
> legítimamente es `[]`. Para poblarla, deja clientes conectados (ver `scripts/socket-smoke.mjs`).

## Probar Socket.IO

Postman no puede ejecutar el flujo autenticado de Socket.IO (necesita el handshake con JWT y
mantener la conexión para enviar/recibir eventos). En `05 · Realtime Socket.IO` solo se
comprueba que el servidor exporta el endpoint de engine.io. Para el flujo completo
(`users:online`, invitación, aceptar, jugadas y `game:over`) usa:

- la sección **Probar los sockets** del [README principal](../../README.md), que explica los
  conceptos de red, y
- `scripts/socket-smoke.mjs`, un demo end-to-end de dos jugadores ejecutable con `node`.

## Notas de seguridad

- Las credenciales del environment son ficticias y solo sirven en local.
- No guardes tokens reales: `token` está vacío por diseño y los scripts lo sobrescriben en
  cada corrida.
- El caso "token expirado" no se prueba aquí porque Postman no tiene el `JWT_SECRET`; está
  cubierto por los tests unitarios del repo (`tests/unit/auth/auth.middleware.test.js`).

## Referencias

- [`../API.md`](../API.md) — contrato REST (auth, users, games, scoreboard).
- [`../EVENTS.md`](../EVENTS.md) — contrato de eventos WebSocket y códigos de error.
- [`../../scripts/socket-smoke.mjs`](../../scripts/socket-smoke.mjs) — demo del flujo por sockets.
