/**
 * WebSocket Events Contract.
 * Defines all event names used in the application.
 */
export const EVENTS = Object.freeze({
  CLIENT: {
    LOBBY_INVITE: 'lobby:invite',
    LOBBY_INVITE_ACCEPT: 'lobby:invite:accept',
    LOBBY_INVITE_DECLINE: 'lobby:invite:decline',
    LOBBY_INVITATIONS_REQUEST: 'lobby:invitations:request',
    GAME_MOVE: 'game:move',
    GAME_LEAVE: 'game:leave',
    GAME_REJOIN: 'game:rejoin',
    ADMIN_SUBSCRIBE: 'admin:subscribe',
    ADMIN_UNSUBSCRIBE: 'admin:unsubscribe',
  },
  SERVER: {
    USERS_ONLINE: 'users:online',
    LOBBY_INVITE_RECEIVED: 'lobby:invite:received',
    LOBBY_INVITE_SENT: 'lobby:invite:sent',
    LOBBY_INVITE_DECLINED: 'lobby:invite:declined',
    LOBBY_INVITE_EXPIRED: 'lobby:invite:expired',
    LOBBY_INVITATIONS: 'lobby:invitations',
    GAME_STARTED: 'game:started',
    GAME_STATE: 'game:state',
    GAME_OVER: 'game:over',
    ADMIN_METRICS: 'admin:metrics',
    ERROR: 'error:event',
  },
});

/**
 * Internal EventBus events. NOT part of the client WebSocket contract: they
 * decouple modules (e.g. the lobby matching a pair) from the socket layer that
 * translates them into client-facing events.
 */
export const INTERNAL_EVENTS = Object.freeze({
  INVITE_EXPIRED: 'internal:invite:expired',
  LOBBY_MATCH: 'internal:lobby:match',
  GAME_STARTED: 'internal:game:started',
  GAME_ENDED: 'internal:game:ended',
  USER_RENAMED: 'internal:user:renamed',
  ERROR_RAISED: 'internal:error:raised',
});

/**
 * Common error codes for ERROR event.
 */
export const ERROR_CODES = Object.freeze({
  UNAUTHORIZED: 'UNAUTHORIZED',
  USER_OFFLINE: 'USER_OFFLINE',
  USER_IN_GAME: 'USER_IN_GAME',
  INVITE_NOT_FOUND: 'INVITE_NOT_FOUND',
  INVITE_EXPIRED: 'INVITE_EXPIRED',
  INVITE_NOT_HEAD: 'INVITE_NOT_HEAD',
  INVITE_DUPLICATE: 'INVITE_DUPLICATE',
  GAME_NOT_FOUND: 'GAME_NOT_FOUND',
  NOT_A_PLAYER: 'NOT_A_PLAYER',
  NOT_YOUR_TURN: 'NOT_YOUR_TURN',
  INVALID_MOVE: 'INVALID_MOVE',
  GAME_FINISHED: 'GAME_FINISHED',
});

// Typedefs for the payloads

/**
 * @typedef {object} LobbyInvitePayload
 * @property {string} toUserId - ID of the user being invited.
 */

/**
 * @typedef {object} InviteResponsePayload
 * @property {string} inviteId - ID of the invitation.
 */

/**
 * @typedef {object} InviteExpiredPayload
 * @property {string} inviteId - ID of the expired invitation.
 */
/**
 * @typedef {object} InviteExpiredPayload
 * @property {string} inviteId - ID of the expired invitation.
 */

/**
 * @typedef {object} InviteSentPayload
 * @property {string} inviteId - ID of the created invitation.
 * @property {string} toUserId - ID of the invited user.
 * @property {string|null} toUsername - Username of the invited user (null if unresolvable).
 */

/**
 * @typedef {object} IncomingInvitationView
 * @property {string} inviteId - ID of the invitation.
 * @property {string} fromUserId - Inviter database user ID.
 * @property {string|null} fromUsername - Inviter username (null if unresolvable).
 * @property {number} expiresAt - Epoch ms when the invitation auto-expires.
 */

/**
 * @typedef {object} OutgoingInvitationView
 * @property {string} inviteId - ID of the invitation.
 * @property {string} toUserId - Invitee database user ID.
 * @property {string|null} toUsername - Invitee username (null if unresolvable).
 * @property {number} expiresAt - Epoch ms when the invitation auto-expires.
 */

/**
 * @typedef {object} LobbyInvitationsPayload
 * @property {Array<IncomingInvitationView>} incoming - Pending invitations TO this user, oldest first (the queue).
 * @property {Array<OutgoingInvitationView>} outgoing - Pending invitations FROM this user, oldest first.
 */

/**
 * @typedef {object} ErrorPayload

/**
 * @typedef {object} ErrorPayload
 * @property {string} code - The error code (from ERROR_CODES).
 * @property {string} message - Human-readable error message.
 */

/**
 * @typedef {object} GameMovePayload
 * @property {string} gameId - ID of the game.
 * @property {number} position - Position of the move (0-8).
 */

/**
 * @typedef {object} UsersOnlinePayload
 * @property {Array<{id: string, username: string, status: 'online'|'in_game', isBot?: boolean}>} users - List of currently online users with their presence status. The CPU is always first with `isBot: true`.
 */

/**
 * @typedef {object} GameStartedPayload
 * @property {string} gameId - ID of the new game.
 * @property {string} playerX - Username of player X.
 * @property {string} playerO - Username of player O.
 */

/**
 * @typedef {object} GameStatePayload
 * @property {string} gameId - ID of the game.
 * @property {Array<string|null>} board - Current state of the board.
 * @property {string} currentTurn - Username of the player whose turn it is.
 */

/**
 * @typedef {object} GameOverPayload
 * @property {string} gameId - ID of the game.
 * @property {string} result - 'X_WIN', 'O_WIN', 'DRAW' or 'ABANDON'.
 * @property {string|null} winner - Username of the winner, or null if draw.
 */

/**
 * @typedef {object} AdminMetricsPayload
 * @property {number} generatedAt - Epoch ms when the snapshot was built.
 * @property {{online: number, inGame: number, bots: number, list: Array<{id: string, username: string, status: 'online'|'in_game', isBot?: boolean}>}} users - Presence summary. `online`/`inGame` count humans only; the CPU is in `list` with `isBot: true`.
 * @property {{active: number, list: Array<{id: string, playerX: {id: string, username: string}, playerO: {id: string, username: string}, startedAt: string|Date, isBot: boolean}>}} games - Active games summary.
 * @property {{current: number, total: number}} connections - Open sockets vs cumulative connections.
 * @property {{total: number, perMinute: number}} events - Cumulative events and the current per-minute rate.
 * @property {{total: number, recent: Array<{at: number, source: 'rest'|'socket', status: number|null, code: string|null, method: string|null, url: string|null, message: string|null}>}} errors - Error summary; never contains sensitive data.
 */
