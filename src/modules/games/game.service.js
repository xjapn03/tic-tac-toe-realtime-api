import prisma from '../../db/prisma.js';
import { config } from '../../config/env.js';
import { logger } from '../../config/logger.js';
import { ERROR_CODES, INTERNAL_EVENTS } from '../../realtime/events.js';
import { eventBus } from '../../realtime/event-bus.js';
import { TicTacToeEngine } from './tictactoe.engine.js';
import { BOT_USER_ID, isBotId } from '../../config/bot.js';
import { ensureBotUser } from './bot.service.js';
import * as gameRepository from './game.repository.js';

/**
 * Domain error for game failures. Carries a WebSocket error `code` so the
 * handler can surface it through `error:event`.
 */
export class GameError extends Error {
  /**
   * @param {string} code - One of ERROR_CODES.
   * @param {string} message - Human readable message.
   */
  constructor(code, message) {
    super(message);
    this.name = 'GameError';
    this.code = code;
  }
}

/**
 * Active games kept in memory for fast turn resolution, keyed by game id.
 * The DB holds the authoritative row (created on start, finished on end);
 * the board between moves lives here to avoid a write per move.
 * @type {Map<string, {id: string, playerX: {id: string, username: string}, playerO: {id: string, username: string}, state: import('./tictactoe.engine.js').GameState}>}
 */
const activeGames = new Map();

/**
 * Returns the player entry for a mark.
 * @param {object} game - The active game.
 * @param {'X'|'O'} mark - The board mark.
 * @returns {{id: string, username: string}} The player.
 */
const playerForMark = (game, mark) => (mark === 'X' ? game.playerX : game.playerO);

/**
 * Resolves the mark a user plays in a game.
 * @param {object} game - The active game.
 * @param {string} userId - The user id.
 * @returns {'X'|'O'|null} The mark, or null when the user is not a player.
 */
const markForUser = (game, userId) => {
  if (game.playerX.id === userId) {
    return 'X';
  }
  if (game.playerO.id === userId) {
    return 'O';
  }
  return null;
};

/**
 * Maps a finished game state to the winning user (if any).
 * @param {object} game - The active game.
 * @param {import('./tictactoe.engine.js').GameState} state - The final state.
 * @returns {{winnerId: string|null, winnerUsername: string|null}} The winner.
 */
const resolveWinner = (game, state) => {
  if (state.result === 'X_WIN') {
    return { winnerId: game.playerX.id, winnerUsername: game.playerX.username };
  }
  if (state.result === 'O_WIN') {
    return { winnerId: game.playerO.id, winnerUsername: game.playerO.username };
  }
  if (state.result === 'ABANDON' && state.winner) {
    const winner = playerForMark(game, state.winner);
    return { winnerId: winner.id, winnerUsername: winner.username };
  }
  return { winnerId: null, winnerUsername: null };
};

/**
 * Persists the final outcome of a game.
 * @param {object} game - The active game.
 * @param {string} status - FINISHED or ABANDONED.
 * @returns {Promise<{winnerId: string|null, winnerUsername: string|null}>} The winner.
 */
const persistFinish = async (game, status) => {
  const winner = resolveWinner(game, game.state);

  await gameRepository.finish(
    game.id,
    status,
    game.state.result,
    winner.winnerId,
    game.state.board
  );

  // Notifies the realtime layer so presence can flip the players from
  // `in_game` back to `online` in the lobby.
  eventBus.emit(INTERNAL_EVENTS.GAME_ENDED, { game });

  return winner;
};

/**
 * Creates a new game, persisting it as IN_PROGRESS and tracking it in memory.
 * @param {string} playerXId - The inviter id (plays X).
 * @param {string} playerOId - The invitee id (plays O).
 * @returns {Promise<object>} The active game.
 */
export const createGame = async (playerXId, playerOId) => {
  const users = await prisma.user.findMany({
    where: { id: { in: [playerXId, playerOId] } },
    select: { id: true, username: true },
  });
  const byId = new Map(users.map((user) => [user.id, user]));

  const playerX = byId.get(playerXId);
  const playerO = byId.get(playerOId);

  if (!playerX || !playerO) {
    throw new GameError(ERROR_CODES.NOT_A_PLAYER, 'Player not found');
  }

  const state = TicTacToeEngine.createInitialState();
  const game = await gameRepository.create(playerXId, playerOId, state.board);

  const activeGame = {
    id: game.id,
    playerX: { id: playerX.id, username: playerX.username },
    playerO: { id: playerO.id, username: playerO.username },
    startedAt: game.startedAt,
    state,
  };

  activeGames.set(game.id, activeGame);

  // Notifies the realtime layer so presence can flip both players to
  // `in_game` right as the lobby match starts the game.
  eventBus.emit(INTERNAL_EVENTS.GAME_STARTED, { game: activeGame });

  return activeGame;
};
/**
 * Creates a new game between a human player (X) and the CPU (O).
 *
 * Ensures the CPU account exists first, so the `Game.playerOId` foreign key is
 * always satisfiable. X plays first, so no CPU turn is scheduled at creation.
 * @param {string} playerXId - The human player id (plays X).
 * @returns {Promise<object>} The active game.
 */
export const createBotGame = async (playerXId) => {
  await ensureBotUser();
  return createGame(playerXId, BOT_USER_ID);
};

/**
 * Gets a tracked game.
 * @param {string} gameId - The game id.
 * @returns {Promise<object|null>} The game, or null if unknown.
 */
export const getGame = async (gameId) => activeGames.get(gameId) ?? null;

/**
 * Reports whether a user is currently playing in an active (IN_PROGRESS) game.
 * Used by presence and lobby to surface an "in game" status.
 * @param {string} userId - The user id.
 * @returns {boolean} True when the user participates in an active game.
 */
export const isUserInGame = (userId) => {
  for (const game of activeGames.values()) {
    if (game.state.status !== 'IN_PROGRESS') {
      continue;
    }
    if (game.playerX.id === userId || game.playerO.id === userId) {
      return true;
    }
  }
  return false;
};

/**
 * Lists every active (IN_PROGRESS) game a user participates in.
 * @param {string} userId - The user id.
 * @returns {Array<object>} The active games.
 */
export const getActiveGamesOf = (userId) =>
  Array.from(activeGames.values()).filter(
    (game) =>
      game.state.status === 'IN_PROGRESS' &&
      (game.playerX.id === userId || game.playerO.id === userId)
  );

/**
 * Lists every active (IN_PROGRESS) game with its players, sanitized for the
 * admin dashboard. Bot games are flagged so the panel can tell them apart.
 * @returns {Array<{id: string, playerX: {id: string, username: string}, playerO: {id: string, username: string}, startedAt: Date|undefined, isBot: boolean}>} The active games.
 */
export const listActiveGames = () =>
  Array.from(activeGames.values())
    .filter((game) => game.state.status === 'IN_PROGRESS')
    .map((game) => ({
      id: game.id,
      playerX: { id: game.playerX.id, username: game.playerX.username },
      playerO: { id: game.playerO.id, username: game.playerO.username },
      startedAt: game.startedAt,
      isBot: isBotId(game.playerO.id),
    }));

/**
 * Handles a player's move.
 * @param {string} gameId - The game id.
 * @param {string} userId - The playing user id.
 * @param {number} position - The board position (0-8).
 * @returns {Promise<{game: object, finished: boolean}>} The updated game.
 * @throws {GameError} GAME_NOT_FOUND, NOT_A_PLAYER, GAME_FINISHED, NOT_YOUR_TURN or INVALID_MOVE.
 */
export const handleMove = async (gameId, userId, position) => {
  const game = activeGames.get(gameId);

  if (!game) {
    throw new GameError(ERROR_CODES.GAME_NOT_FOUND, 'Game not found');
  }

  const mark = markForUser(game, userId);

  if (!mark) {
    throw new GameError(ERROR_CODES.NOT_A_PLAYER, 'You are not a player in this game');
  }

  if (game.state.status !== 'IN_PROGRESS') {
    throw new GameError(ERROR_CODES.GAME_FINISHED, 'Game already finished');
  }

  const result = TicTacToeEngine.applyMove(game.state, position, mark);

  if (!result.valid) {
    throw new GameError(result.error ?? ERROR_CODES.INVALID_MOVE, 'Invalid move');
  }

  game.state = result.newState;

  if (game.state.status === 'FINISHED') {
    await persistFinish(game, 'FINISHED');
    return { game, finished: true };
  }

  return { game, finished: false };
};

/**
 * Handles a player leaving (forfeit). The opponent is granted the win.
 * @param {string} gameId - The game id.
 * @param {string} userId - The leaving user id.
 * @returns {Promise<{game: object, finished: boolean}>} The updated game.
 * @throws {GameError} GAME_NOT_FOUND, NOT_A_PLAYER or GAME_FINISHED.
 */
export const handleDisconnect = async (gameId, userId) => {
  const game = activeGames.get(gameId);

  if (!game) {
    throw new GameError(ERROR_CODES.GAME_NOT_FOUND, 'Game not found');
  }

  const mark = markForUser(game, userId);

  if (!mark) {
    throw new GameError(ERROR_CODES.NOT_A_PLAYER, 'You are not a player in this game');
  }

  if (game.state.status !== 'IN_PROGRESS') {
    throw new GameError(ERROR_CODES.GAME_FINISHED, 'Game already finished');
  }

  game.state = TicTacToeEngine.forfeit(game.state, mark);
  await persistFinish(game, 'ABANDONED');

  return { game, finished: true };
};

/**
 * Pending auto-forfeit timers for players whose sockets dropped mid-game,
 * keyed as `${gameId}:${userId}`. Within the grace window the player may
 * reconnect (the timer fires only if they are still offline); once it fires
 * the game ends as ABANDON and the opponent wins, instead of leaving a stuck
 * active game blocking the lobby forever.
 * @type {Map<string, {timer: NodeJS.Timeout, mark: string}>}
 */
const disconnectTimers = new Map();

/**
 * Arms the auto-forfeit grace timer for a player whose socket disconnected
 * abruptly. Caller must pass the usersService so the callback can re-check
 * online state at fire time (the player may have reconnected meanwhile).
 * @param {object} game - The active game the user left.
 * @param {string} userId - The dropped-out user id.
 * @param {object} usersService - The presence service (isOnline).
 * @param {object} [options] - Options.
 * @param {number} [options.graceMs] - Grace override (defaults to config).
 * @returns {void}
 */
export const scheduleDisconnectForfeit = (game, userId, usersService, { graceMs } = {}) => {
  const mark = markForUser(game, userId);

  if (!mark) {
    return;
  }

  const key = `${game.id}:${userId}`;

  if (disconnectTimers.has(key)) {
    return;
  }

  const timer = setTimeout(async () => {
    disconnectTimers.delete(key);

    const tracked = activeGames.get(game.id);

    if (!tracked || tracked.state.status !== 'IN_PROGRESS') {
      return;
    }

    // A reconnect to the app (any socket) resumes play instead of forfeiting.
    if (usersService?.isOnline?.(userId)) {
      return;
    }

    try {
      tracked.state = TicTacToeEngine.forfeit(tracked.state, mark);
      await persistFinish(tracked, 'ABANDONED');
      // Handlers emit game:over on move/leave paths; the timeout path must
      // notify the players itself.
      eventBus.emit(INTERNAL_EVENTS.GAME_ENDED, { game: tracked, notifyPlayers: true });
    } catch (error) {
      logger.error(`Auto-forfeit failed for game ${game.id}: ${error.message}`);
    }
  }, graceMs ?? config.disconnectGraceMs);

  disconnectTimers.set(key, { timer, mark });
};

/**
 * Cancels any pending auto-forfeit timer for the pair (e.g. on game:rejoin,
 * game:move or an explicit game:leave before it fires).
 * @param {string} gameId - The game id.
 * @param {string} userId - The user id.
 * @returns {void}
 */
export const clearDisconnectTimer = (gameId, userId) => {
  const key = `${gameId}:${userId}`;
  const pending = disconnectTimers.get(key);

  if (pending) {
    clearTimeout(pending.timer);
    disconnectTimers.delete(key);
  }
};

/**
 * Clears tracked games. Only intended for tests.
 * @returns {void}
 */
export const clearGames = () => {
  activeGames.clear();
  for (const { timer } of disconnectTimers.values()) {
    clearTimeout(timer);
  }
  disconnectTimers.clear();
};
