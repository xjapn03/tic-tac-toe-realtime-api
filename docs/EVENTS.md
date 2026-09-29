# WebSocket Events Contract

This document defines the events used by Socket.IO for the real-time Tic-Tac-Toe game.

## Client to Server (Emitted by Client)

| Event Name | Payload | Description |
|---|---|---|
| `lobby:invite` | `{ toUserId: string }` | Sends a game invitation to a specific online user. |
| `lobby:invite:accept` | `{ inviteId: string }` | Accepts a pending invitation. |
| `lobby:invite:decline`| `{ inviteId: string }` | Declines a pending invitation. |
| `game:move` | `{ gameId: string, position: number }` | Plays a mark (X or O) at the specified board position (0-8). |
| `game:leave` | `{ gameId: string }` | Abandons an ongoing game (forfeit). |
| `game:rejoin` | `{ gameId: string }` | Requests to rejoin an ongoing game (e.g., after temporary disconnect). |

## Server to Client (Emitted by Server)

| Event Name | Payload | Description |
|---|---|---|
| `users:online` | `{ users: Array<{id: string, username: string}> }` | Broadcasts the updated list of online users in the lobby. |
| `lobby:invite:received` | `{ inviteId: string, fromUsername: string }` | Notifies a user they received an invitation. |
| `lobby:invite:declined` | `{ inviteId: string, toUsername: string }` | Notifies the inviter that their invitation was declined. |
| `game:started` | `{ gameId: string, playerX: string, playerO: string }` | Emitted to both players when a game begins. |
| `game:state` | `{ gameId: string, board: Array<string\|null>, currentTurn: string }` | Broadcasts the new game state after a move. |
| `game:over` | `{ gameId: string, result: string, winner: string\|null }` | Emitted when a game ends (win, draw, or abandon). |
| `error:event` | `{ message: string, code?: string }` | Generic error event sent to a specific client if an action fails. |
