# WebSocket Events Contract

This document defines the events used by Socket.IO for the real-time Tic-Tac-Toe game.

## Connection & Handshake
The client connects using `io(url, { auth: { token } })`.
If the token is missing or invalid, the server rejects the connection with a `connect_error` event containing the message `UNAUTHORIZED`. The connection is closed and the client must not retry without obtaining a new valid token.

## Identity Convention
- `playerX`, `playerO`, `currentTurn`, and `winner` always refer to **usernames** (which are unique in the system).
- `toUserId` (in invitations) and the IDs provided in the `users:online` event refer to **database user IDs** (UUIDs).

## CPU Opponent
The server exposes a CPU ("CPU") as a first-class opponent so a player can start a game alone.
- The CPU is a real `User` row flagged with `isBot = true`; it has a fixed, well-known id.
- It is **always** listed **first** in `users:online`, with `status: 'online'` and `isBot: true`, regardless of any game in progress.
- Inviting the CPU (`lobby:invite` with `toUserId` = the CPU id) **skips the invitation handshake**: the game starts immediately with the human as `playerX` (X moves first) and the CPU as `playerO`. No `lobby:invite:received`/`accept` round-trip happens. It also **cancels every pending invitation involving the player** (incoming and outgoing): each counterpart receives `lobby:invite:expired`, so nobody stays blocked on a player who is now in a game.
- The CPU plays automatically after each human move, after a short delay (`BOT_MOVE_DELAY_MS`).
- Games involving the CPU are **excluded from the scoreboard**.

## Admin Dashboard
The in-app admin panel (T-18) is fed by a dedicated channel, separate from the gameplay events.
- Access is an allowlist of usernames (`ADMIN_USERNAMES`); a socket only receives admin data after emitting `admin:subscribe`, and only if its handshake username is allowlisted. Non-admins are silently ignored (they never join the admin room).
- On subscribe the server joins the socket to a private `admin` room and immediately sends one `admin:metrics` snapshot. It then keeps pushing snapshots on a fixed interval (`ADMIN_METRICS_INTERVAL_MS`, default 5000 ms) and on every relevant event (game started/ended, error raised, socket connect/disconnect).
- The payload exposes counts and recent errors only; it never contains `passwordHash`, tokens or request bodies. See `docs/API.md` (`GET /api/admin/stats`) for the exact shape.

## Client to Server (Emitted by Client)

| Event Name | Payload | Description |
|---|---|---|
| `lobby:invite` | `{ toUserId: string }` | Sends a game invitation to a specific online user. An inviter may hold **several outgoing invitations (one per target)**; inviting the same target twice fails with `INVITE_DUPLICATE`. Several inviters may queue for the same target. Inviting the **CPU** starts a game immediately and cancels the player's pending invitations (see *CPU Opponent*). |
| `lobby:invitations:request` | *(none)* | Requests a snapshot of the caller's pending invitations. The server replies with `lobby:invitations` (sent to the requester only). Emitted on lobby entry so a client that was mid-game never misses invitations. |
| `lobby:invite:accept` | `{ inviteId: string }` | Accepts the **head** (oldest) pending invitation. Any other invitation involving either player is expired. |
| `lobby:invite:decline`| `{ inviteId: string }` | Declines the **head** (oldest) pending invitation; the next one in the queue becomes actionable. |
| `game:move` | `{ gameId: string, position: number }` | Plays a mark (X or O) at the specified board position (0-8). |
| `game:leave` | `{ gameId: string }` | Abandons an ongoing game (forfeit). |
| `game:rejoin` | `{ gameId: string }` | Requests to rejoin an ongoing game. The server responds only to the requesting socket with `game:state` (if active) or `game:over` (if finished). If not found or not a player: `error:event` with code `GAME_NOT_FOUND` or `NOT_A_PLAYER`. |
| `admin:subscribe` | *(none)* | Asks to start receiving `admin:metrics`. Only honoured for allowlisted admins, who join the private `admin` room and get one immediate snapshot. |
| `admin:unsubscribe` | *(none)* | Leaves the `admin` room and stops receiving `admin:metrics`. |

## Server to Client (Emitted by Server)

| Event Name | Payload | Description |
|---|---|---|
| `users:online` | `{ users: Array<{id: string, username: string, status: 'online'\|'in_game', isBot?: boolean}> }` | Broadcasts the updated list of online users. **Rule:** Includes all connected users, INCLUDING the client itself; the client is responsible for filtering. The CPU is always listed first with `isBot: true` and `status: 'online'`. Emitted to all when someone connects/disconnects, when a game starts/ends (status flip), and to the newly connected socket. |
| `lobby:invite:sent` | `{ inviteId: string, toUserId: string }` | Acknowledges a successfully created invitation **to the inviter** (all their sockets). The client uses it to flip the target's button to "Ya invitado" without a resync. |
| `lobby:invite:received` | `{ inviteId: string, fromUsername: string }` | Notifies a user they received an invitation. |
| `lobby:invite:declined` | `{ inviteId: string, toUsername: string }` | Notifies the inviter that their invitation was declined. |
| `lobby:invite:expired` | `{ inviteId: string }` | Notifies both the inviter and invitee that a pending invitation has expired (TTL) or was cancelled because a game started (CPU play or accept). Clients unblock the corresponding button / drop it from the queue. |
| `lobby:invitations` | `{ incoming: Array<{inviteId, fromUserId, fromUsername\|null, expiresAt}>, outgoing: Array<{inviteId, toUserId, toUsername\|null, expiresAt}> }` | Snapshot answer to `lobby:invitations:request`, sent **only to the requester**. `incoming` is the invitee's queue (oldest first); `outgoing` lists the invitations the caller has sent. Usernames are best-effort (null if unresolvable). |
| `game:started` | `{ gameId: string, playerX: string, playerO: string }` | Emitted to both players when a game begins. **Rule:** ALWAYS followed by a `game:state` with the initial board and `currentTurn` (X starts). The client never assumes the initial state. |
| `game:state` | `{ gameId: string, board: Array<string\|null>, currentTurn: string }` | Broadcasts the new game state after a move. |
| `game:over` | `{ gameId: string, result: string, winner: string\|null }` | Emitted when a game ends (win, draw, or abandon), including the auto-forfeit scheduled after `DISCONNECT_GRACE_MS` when a player drops and never reconnects. |
| `admin:metrics` | `{ generatedAt, users: { online, inGame, bots, list }, games: { active, list }, connections: { current, total }, events: { total, perMinute }, errors: { total, recent } }` | Periodic admin snapshot, sent **only to the `admin` room** (allowlisted admins that subscribed). Same shape as `GET /api/admin/stats`. |
| `error:event` | `{ code: string, message: string }` | Generic error event sent to a specific client if an action fails. |

## Error Codes
The `error:event` uses the following error codes:
* `UNAUTHORIZED`
* `USER_OFFLINE`
* `USER_IN_GAME`
* `INVITE_NOT_FOUND`
* `INVITE_EXPIRED`
* `INVITE_NOT_HEAD`
* `INVITE_DUPLICATE`
* `GAME_NOT_FOUND`
* `NOT_A_PLAYER`
* `NOT_YOUR_TURN`
* `INVALID_MOVE`
* `GAME_FINISHED`

`USER_IN_GAME` means the target (or inviter) is currently playing an active game. `INVITE_EXPIRED` is returned both when acting on an invitation whose TTL elapsed and when acting on one that was just cancelled (a slow client that clicks *Accept* after expiry learns the invitation "ya venció" instead of a generic not-found). `INVITE_DUPLICATE` means the inviter already has a pending invitation to that same target (the button should read "Ya invitado" and stay disabled). `INVITE_NOT_HEAD` means the invitee tried to act on a queued invitation while an older one is still pending; they must accept or decline the head first.
