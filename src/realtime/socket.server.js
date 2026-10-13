import { Server } from 'socket.io';
import { config } from '../config/env.js';
import { logger } from '../config/logger.js';
import { socketAuthMiddleware } from './socket.auth.middleware.js';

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

  io.on('connection', (socket) => {
    logger.debug(`Socket connected: ${socket.id} (user ${socket.data.user.username})`);

    // TODO(T-06/T-07/T-08): register the presence, lobby and game handlers here
    // (registerPresenceHandlers, registerLobbyHandlers, registerGameHandlers).
    // They are intentionally not wired yet because their modules still are stubs
    // and would crash the server on the first connection.
  });

  return io;
};
