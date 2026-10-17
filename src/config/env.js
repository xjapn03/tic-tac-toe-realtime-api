import dotenv from 'dotenv';

dotenv.config();

/**
 * Environment configuration object.
 */
export const config = {
  port: process.env.PORT || 3000,
  nodeEnv: process.env.NODE_ENV || 'development',
  databaseUrl: process.env.DATABASE_URL,
  jwtSecret: process.env.JWT_SECRET || 'secret',
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '24h',
  bcryptRounds: parseInt(process.env.BCRYPT_ROUNDS, 10) || 10,
  corsOrigin: process.env.CORS_ORIGIN || '*',
  logLevel: process.env.LOG_LEVEL || 'info',
  disconnectGraceMs: parseInt(process.env.DISCONNECT_GRACE_MS, 10) || 10000,
  botMoveDelayMs: parseInt(process.env.BOT_MOVE_DELAY_MS, 10) || 400,
};
