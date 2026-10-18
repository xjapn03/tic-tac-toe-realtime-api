# REST API Contract

This document outlines the available REST endpoints in the Tic-Tac-Toe Capstone Backend.

> **Base URL (dev):** `http://localhost:3000`. **Producción (VM):** `https://68.211.88.170` a través del proxy Nginx TLS (el frontend usa rutas relativas `/api/...`).

## Authentication

### `POST /api/auth/register`
Creates a new user.
*   **Body:** `{ "username": "playerX", "password": "secretpassword" }`
*   **Success Response (201):** `{ "token": "jwt.token.string", "user": { "id": "uuid", "username": "playerX", "isAdmin": false } }`
*   **Error Responses:** 
    *   `400` Bad Request (missing fields, username taken)

### `POST /api/auth/login`
Authenticates a user and returns a JWT.
*   **Body:** `{ "username": "playerX", "password": "secretpassword" }`
*   **Success Response (200):** `{ "token": "jwt.token.string", "user": { "id": "uuid", "username": "playerX", "isAdmin": false } }`
*   **Error Responses:** 
    *   `400` Bad Request (missing fields)
    *   `401` Unauthorized (invalid credentials)

### `GET /api/auth/me`
Retrieves the currently authenticated user's profile. Requires JWT in `Authorization: Bearer <token>` header.
*   **Success Response (200):** `{ "user": { "id": "uuid", "username": "playerX", "isAdmin": false } }`
*   **Error Responses:** 
    *   `401` Unauthorized

> **`isAdmin`** is derived from the `ADMIN_USERNAMES` environment allowlist (comma-separated). It only tells the client whether to *offer* the admin panel; the server re-checks it on every request and socket subscription (see *Admin*).

### Error response body
Every error response uses the same shape, where `error` is a human readable message:

```json
{ "error": "Username already taken" }
```

| Status | Meaning |
|--------|---------|
| `400`  | Validation failed, missing fields or username already taken. |
| `401`  | Missing, malformed, tampered or expired token, or invalid credentials. |
| `500`  | Unexpected server error (the message is always `Internal Server Error`). |

## Users

### `GET /api/users/online`
Retrieves the list of currently online users.
*   **Success Response (200):** `{ "users": [{ "id": "uuid", "username": "playerX", "status": "online" | "in_game" }] }`

### `PUT /api/users/me`
Renames the authenticated user. Requires `Authorization: Bearer <token>`.

*   **Requirement:** username must satisfy the shared rules (3-20 chars, letters/numbers/underscore).
*   **Success Response (200):** `{ "user": { "id": "uuid", "username": "newName", "isAdmin": false }, "token": "<fresh JWT>" }` — replace the previous token: the JWT embeds the username.
*   **Errors:** `400` invalid username, `409` username already taken, `401` unauthorized.

### `DELETE /api/users/me`
Permanently deletes the authenticated account. Requires `Authorization: Bearer <token>`.

*   **Effect:** games where the user played (as X, O or winner) are removed by database cascade; the derived scoreboard cleans up automatically.
*   **Success Response:** `204 No Content`.
*   **Note:** other devices holding a still-valid JWT keep access until it expires (24h).

## Games

Both endpoints require a JWT in the `Authorization: Bearer <token>` header.

### `GET /api/games/history`
Retrieves the match history for the authenticated user (as X or O), most recent first.
*   **Success Response (200):** `{ "games": [ { "id": "uuid", "playerX": { "id", "username" }, "playerO": { "id", "username" }, "winner": { "id", "username" } | null, "status": "IN_PROGRESS|FINISHED|ABANDONED", "result": "X_WIN|O_WIN|DRAW|ABANDON|null", "board": [...], "startedAt": "...", "endedAt": "...|null" } ] }`
*   **Error Responses:**
    *   `401` Unauthorized

### `GET /api/games/:id`
Retrieves the details and final state of a specific game.
*   **Success Response (200):** `{ "game": { "id": "uuid", "board": [...], ... } }`
*   **Error Responses:**
    *   `401` Unauthorized
    *   `404` Game not found

## Scoreboard

### `GET /api/scoreboard`
Public endpoint. Retrieves the global leaderboard ordered by number of wins (descending). A win counts any finished game with a winner: decisive results (`X_WIN`/`O_WIN`) and forfeits (`ABANDON`, the player who stayed wins). Draws do not count. Only players with at least one win are listed.
*   **Success Response (200):** `{ "leaderboard": [{ "username": "playerX", "wins": 10 }] }`
*   If there are no finished games, it responds `200` with an empty `leaderboard`.

## Admin

Admin access is an allowlist of usernames (`ADMIN_USERNAMES`, comma-separated env var). There is no database flag or migration; a user is an admin when their username is in the list. The same check guards this REST endpoint and the realtime `admin:metrics` stream.

### `GET /api/admin/stats`
Returns a point-in-time metrics snapshot for the in-app admin dashboard. Requires a JWT in `Authorization: Bearer <token>`.
*   **Success Response (200):**
    ```json
    {
      "generatedAt": 1730000000000,
      "users": {
        "online": 2,
        "inGame": 1,
        "bots": 1,
        "list": [
          { "id": "uuid", "username": "CPU", "status": "online", "isBot": true },
          { "id": "uuid", "username": "alice", "status": "in_game" },
          { "id": "uuid", "username": "bob", "status": "online" }
        ]
      },
      "games": {
        "active": 1,
        "list": [
          { "id": "uuid", "playerX": { "id": "uuid", "username": "alice" }, "playerO": { "id": "uuid", "username": "CPU" }, "startedAt": "2026-10-18T12:00:00.000Z", "isBot": true }
        ]
      },
      "connections": { "current": 3, "total": 41 },
      "events": { "total": 512, "perMinute": 12 },
      "errors": {
        "total": 4,
        "recent": [
          { "at": 1730000000000, "source": "socket", "status": null, "code": "INVALID_MOVE", "method": null, "url": null, "message": "Invalid move" }
        ]
      }
    }
    ```
*   **Notes:**
    *   `users.online` / `users.inGame` count **humans only**; the CPU appears in `users.list` with `isBot: true` and is counted under `users.bots`.
    *   `connections.current` is the number of open sockets (tabs/devices), `connections.total` the cumulative count since boot.
    *   `events.perMinute` is the rate over a sliding 60 s window; `events.total` is cumulative.
    *   Errors are kept in a bounded ring buffer (last 20). Only `method`/`url`/`status`/`code`/`message` are stored — never request bodies, tokens or password hashes.
    *   All counters are process-local and reset on restart; long-term history stays in the external Grafana/Loki stack.
*   **Error Responses:**
    *   `401` Unauthorized (missing/invalid token)
    *   `403` Forbidden (authenticated but not an allowlisted admin)
