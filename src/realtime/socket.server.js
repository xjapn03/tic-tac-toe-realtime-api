import { Server } from 'socket.io';
import { config } from '../config/env.js';
import { logger } from '../config/logger.js';
import { socketAuthMiddleware } from './socket.auth.middleware.js';
import { registerPresenceHandlers } from './handlers/presence.handlers.js';
import { eventBus } from './event-bus.js';
import * as usersService from '../modules/users/users.service.js';

/**
 * Initializes and returns the Socket.IO server attached to an HTTP server.
 *
 * Socket.IO shares the same HTTP server (and therefore the same port) as
 * Express, so the Nginx proxy can route both REST and WebSocket traffic to
 * the backend. Every connection is authenticated before the `connection`
 * event fires, via the JWT handshake middleware.
 *
 * @param {import('http').Server} httpServer - The HTTP server instance.
 * @returns {import('socket.io').Server} The configured Socket.IO server.
 */
export const createSocketServer = (httpServer) => {
  const io = new Server(httpServer, {
    cors: {
      origin: config.corsOrigin,
    },
  });

  // Reject unauthenticated sockets before any handler runs.
  io.use(socketAuthMiddleware);

  // Shared dependencies injected into every handler registrar.
  const deps = { usersService, eventBus };

  io.on('connection', (socket) => {
    logger.debug(`Socket connected: ${socket.id} (user ${socket.data.user.username})`);

    registerPresenceHandlers(io, socket, deps);

    // TODO(T-07/T-08): register the lobby and game handlers here
    // (registerLobbyHandlers, registerGameHandlers). They are intentionally not
    // wired yet because their modules still are stubs and would crash the server
    // on the first connection.
  });

  return io;
};
