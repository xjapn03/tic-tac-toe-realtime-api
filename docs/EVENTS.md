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
- Inviting the CPU (`lobby:invite` with `toUserId` = the CPU id) **skips the invitation handshake**: the game starts immediately with the human as `playerX` (X moves first) and the CPU as `playerO`. No `lobby:invite:received`/`accept` round-trip happens.
- The CPU plays automatically after each human move, after a short delay (`BOT_MOVE_DELAY_MS`).
- Games involving the CPU are **excluded from the scoreboard**.

## Client to Server (Emitted by Client)

| Event Name | Payload | Description |
|---|---|---|
| `lobby:invite` | `{ toUserId: string }` | Sends a game invitation to a specific online user. An inviter holds a single outgoing invitation at a time; several inviters may queue for the same target. Inviting the **CPU** starts a game immediately (see *CPU Opponent*). |
| `lobby:invite:accept` | `{ inviteId: string }` | Accepts the **head** (oldest) pending invitation. Any other invitation in the invitee's queue is expired. |
| `lobby:invite:decline`| `{ inviteId: string }` | Declines the **head** (oldest) pending invitation; the next one in the queue becomes actionable. |
| `game:move` | `{ gameId: string, position: number }` | Plays a mark (X or O) at the specified board position (0-8). |
| `game:leave` | `{ gameId: string }` | Abandons an ongoing game (forfeit). |
| `game:rejoin` | `{ gameId: string }` | Requests to rejoin an ongoing game. The server responds only to the requesting socket with `game:state` (if active) or `game:over` (if finished). If not found or not a player: `error:event` with code `GAME_NOT_FOUND` or `NOT_A_PLAYER`. |

## Server to Client (Emitted by Server)

| Event Name | Payload | Description |
|---|---|---|
| `users:online` | `{ users: Array<{id: string, username: string, status: 'online'\|'in_game', isBot?: boolean}> }` | Broadcasts the updated list of online users. **Rule:** Includes all connected users, INCLUDING the client itself; the client is responsible for filtering. The CPU is always listed first with `isBot: true` and `status: 'online'`. Emitted to all when someone connects/disconnects, when a game starts/ends (status flip), and to the newly connected socket. |
| `lobby:invite:received` | `{ inviteId: string, fromUsername: string }` | Notifies a user they received an invitation. |
| `lobby:invite:declined` | `{ inviteId: string, toUsername: string }` | Notifies the inviter that their invitation was declined. |
| `lobby:invite:expired` | `{ inviteId: string }` | Notifies both the inviter and invitee that a pending invitation has expired. |
| `game:started` | `{ gameId: string, playerX: string, playerO: string }` | Emitted to both players when a game begins. **Rule:** ALWAYS followed by a `game:state` with the initial board and `currentTurn` (X starts). The client never assumes the initial state. |
| `game:state` | `{ gameId: string, board: Array<string\|null>, currentTurn: string }` | Broadcasts the new game state after a move. |
| `game:over` | `{ gameId: string, result: string, winner: string\|null }` | Emitted when a game ends (win, draw, or abandon), including the auto-forfeit scheduled after `DISCONNECT_GRACE_MS` when a player drops and never reconnects. |
| `error:event` | `{ code: string, message: string }` | Generic error event sent to a specific client if an action fails. |

## Error Codes
The `error:event` uses the following error codes:
* `UNAUTHORIZED`
* `USER_OFFLINE`
* `USER_BUSY`
* `USER_IN_GAME`
* `INVITE_NOT_FOUND`
* `INVITE_EXPIRED`
* `INVITE_NOT_HEAD`
* `GAME_NOT_FOUND`
* `NOT_A_PLAYER`
* `NOT_YOUR_TURN`
* `INVALID_MOVE`
* `GAME_FINISHED`

`USER_BUSY` means the inviter already has an outgoing invitation in flight (invite once) or is otherwise unavailable. `USER_IN_GAME` means the target (or inviter) is currently playing an active game. `INVITE_NOT_HEAD` means the invitee tried to act on a queued invitation while an older one is still pending; they must accept or decline the head first.
