import { EVENTS } from '../events.js';
import { userRoom } from '../rooms.js';
import { config } from '../../config/env.js';
import { logger } from '../../config/logger.js';
import { BOT_USER_ID, isBotId } from '../../config/bot.js';
import { chooseMove } from '../../modules/games/bot.strategy.js';

/**
 * Sends a generic error event to a single socket.
 * @param {import('socket.io').Socket} socket - The target socket.
 * @param {Error & {code?: string}} error - The error to report.
 * @returns {void}
 */
const emitError = (socket, error) => {
  socket.emit(EVENTS.SERVER.ERROR, {
    code: error.code ?? 'INTERNAL_ERROR',
    message: error.message,
  });
};

/**
 * Emits an event to both players of a game (all their sockets).
 * @param {import('socket.io').Server} io - The Socket.IO server.
 * @param {object} game - The active game.
 * @param {string} event - The event name.
 * @param {object} payload - The event payload.
 * @returns {void}
 */
const toPlayers = (io, game, event, payload) => {
  io.to(userRoom(game.playerX.id))
    .to(userRoom(game.playerO.id))
    .emit(event, payload);
};

/**
 * Builds the client-facing game state payload (usernames, not marks).
 * @param {object} game - The active game.
 * @returns {{gameId: string, board: Array<string|null>, currentTurn: string}} The payload.
 */
const statePayload = (game) => ({
  gameId: game.id,
  board: game.state.board,
  currentTurn: game.state.currentTurn === 'X' ? game.playerX.username : game.playerO.username,
});

/**
 * Resolves the winning player's username from a finished game state.
 * @param {object} game - The active game.
 * @returns {string|null} The winner username, or null on a draw.
 */
const winnerUsername = (game) => {
  const { result, winner } = game.state;

  if (result === 'X_WIN') {
    return game.playerX.username;
  }
  if (result === 'O_WIN') {
    return game.playerO.username;
  }
  if (result === 'ABANDON' && winner) {
    return (winner === 'X' ? game.playerX : game.playerO).username;
  }
  return null;
};

/**
 * Builds the client-facing game-over payload.
 * @param {object} game - The finished game.
 * @returns {{gameId: string, result: string, winner: string|null}} The payload.
 */
const overPayload = (game) => ({
  gameId: game.id,
  result: game.state.result,
  winner: winnerUsername(game),
});

/**
 * Starts a game for a matched pair and emits `game:started` (always followed by
 * `game:state`, per the contract) to both players.
 * @param {import('socket.io').Server} io - The Socket.IO server instance.
 * @param {object} gameService - The game service.
 * @param {{playerXId: string, playerOId: string}} match - The matched pair.
 * @returns {Promise<void>}
 */
export const startGameForMatch = async (io, gameService, match) => {
  // A match whose O player is the CPU becomes a single-player game; the CPU
  // account is created on demand so its foreign key always resolves.
  const game = isBotId(match.playerOId)
    ? await gameService.createBotGame(match.playerXId)
    : await gameService.createGame(match.playerXId, match.playerOId);

  // Contract: game:started is ALWAYS followed by game:state.
  toPlayers(io, game, EVENTS.SERVER.GAME_STARTED, {
    gameId: game.id,
    playerX: game.playerX.username,
    playerO: game.playerO.username,
  });
  toPlayers(io, game, EVENTS.SERVER.GAME_STATE, statePayload(game));
};

/**
 * Emits `game:over` to both players (all of their sockets).
 * @param {import('socket.io').Server} io - The Socket.IO server instance.
 * @param {object} game - The finished game.
 * @returns {void}
 */
export const emitGameOver = (io, game) => {
  toPlayers(io, game, EVENTS.SERVER.GAME_OVER, overPayload(game));
};

/**
 * Pending CPU-move timers, keyed by game id, so a leave/finish can cancel a
 * queued CPU turn before it fires.
 * @type {Map<string, NodeJS.Timeout>}
 */
const botTimers = new Map();

/**
 * Cancels a pending CPU-move timer for a game, if any.
 * @param {string} gameId - The game id.
 * @returns {void}
 */
const clearBotTimer = (gameId) => {
  const timer = botTimers.get(gameId);

  if (timer) {
    clearTimeout(timer);
    botTimers.delete(gameId);
  }
};

/**
 * Tells whether the CPU is the player to move in a bot game.
 * @param {object} game - The active game.
 * @returns {boolean} True when it is the CPU's turn.
 */
const isBotTurn = (game) => isBotId(game.playerO.id) && game.state.currentTurn === 'O';

/**
 * Schedules the CPU's move after a short delay, so the turn feels natural.
 *
 * Re-reads the tracked game at fire time and re-checks its status, so a game
 * that finished (human left/forfeited) or a stale timer never plays a move on
 * a dead game.
 * @param {import('socket.io').Server} io - The Socket.IO server instance.
 * @param {object} gameService - The game service.
 * @param {object} game - The active game.
 * @param {number} delayMs - Delay before the CPU plays.
 * @returns {void}
 */
const scheduleBotMove = (io, gameService, game, delayMs) => {
  if (botTimers.has(game.id)) {
    return;
  }

  const timer = setTimeout(async () => {
    botTimers.delete(game.id);

    try {
      const tracked = await gameService.getGame(game.id);

      if (!tracked || tracked.state.status !== 'IN_PROGRESS' || !isBotTurn(tracked)) {
        return;
      }

      const position = chooseMove(tracked.state.board, 'O');

      if (position === null) {
        return;
      }

      const { game: updated, finished } = await gameService.handleMove(
        game.id,
        BOT_USER_ID,
        position
      );

      toPlayers(io, updated, EVENTS.SERVER.GAME_STATE, statePayload(updated));

      if (finished) {
        toPlayers(io, updated, EVENTS.SERVER.GAME_OVER, overPayload(updated));
      }
    } catch (error) {
      logger.error(`CPU move failed for game ${game.id}: ${error.message}`);
    }
  }, delayMs);

  botTimers.set(game.id, timer);
};

/**
 * Registers handlers for game actions (moves, leave, rejoin).
 * @param {import('socket.io').Server} io - The Socket.IO server instance.
 * @param {import('socket.io').Socket} socket - The connected socket.
 * @param {object} deps - Injected dependencies (services, eventBus, etc.).
 * @returns {void}
 */
export const registerGameHandlers = (io, socket, deps) => {
  const { gameService, usersService } = deps;
  const botDelayMs = deps.botMoveDelayMs ?? config.botMoveDelayMs;
  const { id: userId } = socket.data.user;

  // An abrupt socket drop (tab close, network loss) schedules an auto-forfeit
  // after the grace window; reconnecting within it resumes the game.
  socket.on('disconnect', () => {
    for (const game of gameService.getActiveGamesOf?.(userId) ?? []) {
      gameService.scheduleDisconnectForfeit?.(game, userId, usersService, {
        graceMs: deps.disconnectGraceMs,
      });
    }
  });

  socket.on(EVENTS.CLIENT.GAME_MOVE, async ({ gameId, position } = {}) => {
    try {
      // An incoming move proves the player is live: cancel their forfeit timer.
      gameService.clearDisconnectTimer?.(gameId, userId);
      const { game, finished } = await gameService.handleMove(gameId, userId, position);

      toPlayers(io, game, EVENTS.SERVER.GAME_STATE, statePayload(game));

      if (finished) {
        clearBotTimer(game.id);
        toPlayers(io, game, EVENTS.SERVER.GAME_OVER, overPayload(game));
      } else if (isBotTurn(game)) {
        scheduleBotMove(io, gameService, game, botDelayMs);
      }
    } catch (error) {
      emitError(socket, error);
    }
  });

  socket.on(EVENTS.CLIENT.GAME_LEAVE, async ({ gameId } = {}) => {
    try {
      clearBotTimer(gameId);
      gameService.clearDisconnectTimer?.(gameId, userId);
      const { game } = await gameService.handleDisconnect(gameId, userId);

      toPlayers(io, game, EVENTS.SERVER.GAME_OVER, overPayload(game));
    } catch (error) {
      emitError(socket, error);
    }
  });

  socket.on(EVENTS.CLIENT.GAME_REJOIN, async ({ gameId } = {}) => {
    try {
      const game = await gameService.getGame(gameId);

      if (!game) {
        return emitError(socket, { code: 'GAME_NOT_FOUND', message: 'Game not found' });
      }

      if (game.playerX.id !== userId && game.playerO.id !== userId) {
        return emitError(socket, { code: 'NOT_A_PLAYER', message: 'You are not a player in this game' });
      }

      // The player is back: cancel their pending auto-forfeit.
      gameService.clearDisconnectTimer?.(gameId, userId);

      // Respond only to the requesting socket.
      if (game.state.status === 'IN_PROGRESS') {
        socket.emit(EVENTS.SERVER.GAME_STATE, statePayload(game));

        // A bot game could be waiting on the CPU (e.g. after a restart lost the
        // pending timer); nudge the CPU so the rejoined player is never stuck.
        if (isBotTurn(game)) {
          scheduleBotMove(io, gameService, game, botDelayMs);
        }
      } else {
        socket.emit(EVENTS.SERVER.GAME_OVER, overPayload(game));
      }
    } catch (error) {
      emitError(socket, error);
    }
  });
};
