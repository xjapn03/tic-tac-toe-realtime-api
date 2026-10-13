import http from 'http';
import app from './app.js';
import { config } from './config/env.js';
import { logger } from './config/logger.js';
import { createSocketServer } from './realtime/socket.server.js';

const server = http.createServer(app);

// Attach the JWT-authenticated Socket.IO server to the shared HTTP server.
createSocketServer(server);

if (config.nodeEnv !== 'test') {
  server.listen(config.port, () => {
    logger.info(`Server listening on port ${config.port} in ${config.nodeEnv} mode.`);
  });
}

export default server;
