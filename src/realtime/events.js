/**
 * WebSocket Events Contract.
 * Defines all event names used in the application.
 */
export const EVENTS = Object.freeze({
  CLIENT: {
    LOBBY_INVITE: 'lobby:invite',
    LOBBY_INVITE_ACCEPT: 'lobby:invite:accept',
    LOBBY_INVITE_DECLINE: 'lobby:invite:decline',
    GAME_MOVE: 'game:move',
    GAME_LEAVE: 'game:leave',
    GAME_REJOIN: 'game:rejoin',
  },
  SERVER: {
    USERS_ONLINE: 'users:online',
    LOBBY_INVITE_RECEIVED: 'lobby:invite:received',
    LOBBY_INVITE_DECLINED: 'lobby:invite:declined',
    GAME_STARTED: 'game:started',
    GAME_STATE: 'game:state',
    GAME_OVER: 'game:over',
    ERROR: 'error:event',
  },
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
 * @typedef {object} GameMovePayload
 * @property {string} gameId - ID of the game.
 * @property {number} position - Position of the move (0-8).
 */

/**
 * @typedef {object} UsersOnlinePayload
 * @property {Array<{id: string, username: string}>} users - List of currently online users.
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
