import { Server } from 'socket.io';
import { config } from '../config/env.js';
import { logger } from '../config/logger.js';
import { socketAuthMiddleware } from './socket.auth.middleware.js';
import { registerPresenceHandlers } from './handlers/presence.handlers.js';
import { registerLobbyHandlers } from './handlers/lobby.handlers.js';
import { eventBus } from './event-bus.js';
import { userRoom } from './rooms.js';
import { EVENTS, INTERNAL_EVENTS } from './events.js';
import * as usersService from '../modules/users/users.service.js';
import * as lobbyService from '../modules/lobby/lobby.service.js';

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

  // Reject unauthenticated sockets before any handler runs.
  io.use(socketAuthMiddleware);

  // Shared dependencies injected into every handler registrar.
  const deps = { usersService, lobbyService, eventBus, ...overrides };

  // Time-based invitation expiry is not socket-scoped: the lobby service emits
  // an internal event and this single listener fans it out to both players.
  eventBus.on(INTERNAL_EVENTS.INVITE_EXPIRED, ({ invitation }) => {
    const payload = { inviteId: invitation.id };
    io.to(userRoom(invitation.fromUserId))
      .to(userRoom(invitation.toUserId))
      .emit(EVENTS.SERVER.LOBBY_INVITE_EXPIRED, payload);
  });

  io.on('connection', (socket) => {
    logger.debug(`Socket connected: ${socket.id} (user ${socket.data.user.username})`);

    // Every socket joins its user's room so the server can address all of a
    // user's connections (invitations, game events) with a single emit.
    socket.join(userRoom(socket.data.user.id));

    registerPresenceHandlers(io, socket, deps);
    registerLobbyHandlers(io, socket, deps);

    // TODO(T-08): register the game handlers here (registerGameHandlers).
    // They are intentionally not wired yet because their module still is a stub
    // and would crash the server on the first connection.
  });

  return io;
};
