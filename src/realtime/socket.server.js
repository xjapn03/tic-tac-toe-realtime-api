import { Server } from 'socket.io';
import { config } from '../config/env.js';
import { logger } from '../config/logger.js';
import { socketAuthMiddleware } from './socket.auth.middleware.js';
import { registerPresenceHandlers, broadcastOnline } from './handlers/presence.handlers.js';
import { registerLobbyHandlers } from './handlers/lobby.handlers.js';
import { registerGameHandlers, startGameForMatch, emitGameOver } from './handlers/game.handlers.js';
import {
  registerAdminHandlers,
  pushAdminMetrics,
  startAdminMetrics,
} from './handlers/admin.handlers.js';
import { eventBus } from './event-bus.js';
import { userRoom } from './rooms.js';
import { EVENTS, INTERNAL_EVENTS } from './events.js';
import * as usersService from '../modules/users/users.service.js';
import * as lobbyService from '../modules/lobby/lobby.service.js';
import * as gameService from '../modules/games/game.service.js';
import * as adminService from '../modules/admin/admin.service.js';

/**
 * The most recently created Socket.IO server. Internal EventBus listeners are
 * registered once per process (see `ensureInternalListeners`) and always target
 * this instance, so creating several servers in tests never duplicates the
 * listeners or starts games more than once.
 * @type {import('socket.io').Server|null}
 */
let currentIo = null;

/**
 * Whether the process-wide internal EventBus listeners were already attached.
 * @type {boolean}
 */
let internalListenersReady = false;

/**
 * Bridges internal EventBus events to the client WebSocket contract using the
 * current server. Registered once, on first server creation.
 * @returns {void}
 */
const ensureInternalListeners = () => {
  if (internalListenersReady) {
    return;
  }
  internalListenersReady = true;

  // Time-based invitation expiry is not socket-scoped: the lobby service emits
  // an internal event and this listener fans it out to both players.
  eventBus.on(INTERNAL_EVENTS.INVITE_EXPIRED, ({ invitation }) => {
    currentIo
      ?.to(userRoom(invitation.fromUserId))
      .to(userRoom(invitation.toUserId))
      .emit(EVENTS.SERVER.LOBBY_INVITE_EXPIRED, { inviteId: invitation.id });
  });

  // A matched pair (lobby accept) starts a game and emits game:started/state.
  eventBus.on(INTERNAL_EVENTS.LOBBY_MATCH, (match) => {
    Promise.resolve()
      .then(() => startGameForMatch(currentIo, gameService, match))
      .catch((error) =>
        logger.error(
          `Failed to start game for match ${match.playerXId} vs ${match.playerOId}: ${error.message}`
        )
      );
  });

  // Game lifecycle changes must flip each player's presence status ('online'
  // <-> 'in_game') on the shared users:online broadcast. Timeout-forfeits also
  // have to deliver game:over, since no client action triggered the finish.
  const broadcastPresence = () => {
    if (currentIo) {
      broadcastOnline(currentIo, { usersService, gameService });
    }
  };
  // A profile rename must refresh the presence registry (otherwise the old
  // name would persist until socket death) and re-broadcast the online list.
  eventBus.on(INTERNAL_EVENTS.USER_RENAMED, ({ user }) => {
    usersService.updateOnlineUsername(user.id, user.username);
    broadcastPresence();
  });

  eventBus.on(INTERNAL_EVENTS.GAME_STARTED, () => {
    broadcastPresence();
    pushAdminMetrics();
  });
  eventBus.on(INTERNAL_EVENTS.GAME_ENDED, ({ game, notifyPlayers } = {}) => {
    broadcastPresence();
    pushAdminMetrics();
    if (notifyPlayers && currentIo) {
      emitGameOver(currentIo, game);
    }
  });

  // A raised error (REST 5xx or socket error:event) refreshes the panel so the
  // recent-errors list updates immediately, not only on the next interval tick.
  eventBus.on(INTERNAL_EVENTS.ERROR_RAISED, () => pushAdminMetrics());
};

/**
 * Initializes and returns the Socket.IO server attached to an HTTP server.
 *
 * Socket.IO shares the same HTTP server (and therefore the same port) as
 * Express, so the Nginx proxy can route both REST and WebSocket traffic to
 * the backend. Every connection is authenticated before the `connection`
 * event fires, via the JWT handshake middleware.
 *
 * @param {import('http').Server} httpServer - The HTTP server instance.
 * @param {object} [overrides] - Optional dependency overrides (e.g. for tests).
 * @returns {import('socket.io').Server} The configured Socket.IO server.
 */
export const createSocketServer = (httpServer, overrides = {}) => {
  const io = new Server(httpServer, {
    cors: {
      origin: config.corsOrigin,
    },
  });

  currentIo = io;
  ensureInternalListeners();

  // Periodic admin:metrics push to the admin room (skipped in tests).
  startAdminMetrics(io);

  // Reject unauthenticated sockets before any handler runs.
  io.use(socketAuthMiddleware);

  // Shared dependencies injected into every handler registrar.
  const deps = { usersService, lobbyService, gameService, adminService, eventBus, ...overrides };

  io.on('connection', (socket) => {
    logger.debug(`Socket connected: ${socket.id} (user ${socket.data.user.username})`);

    // Every socket joins its user's room so the server can address all of a
    // user's connections (invitations, game events) with a single emit.
    socket.join(userRoom(socket.data.user.id));

    registerPresenceHandlers(io, socket, deps);
    registerLobbyHandlers(io, socket, deps);
    registerGameHandlers(io, socket, deps);
    registerAdminHandlers(io, socket, deps);

    // Presence changed: refresh the admin panel right away (the interval would
    // otherwise lag by up to ADMIN_METRICS_INTERVAL_MS).
    pushAdminMetrics(io);
    socket.on('disconnect', () => pushAdminMetrics(io));
  });

  return io;
};
