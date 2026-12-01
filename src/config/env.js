import dotenv from 'dotenv';

dotenv.config();

/**
 * Parses a comma-separated environment list into a trimmed, option-free array.
 * Empty entries are dropped so a trailing comma never yields an empty username.
 * @param {string|undefined} value - The raw environment value.
 * @returns {Array<string>} The parsed values.
 */
const parseList = (value) =>
  (value ?? '')
    .split(',')
    .map((entry) => entry.trim())
    .filter(Boolean);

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
  // Admin dashboard (T-18). Access is an allowlist of usernames so no schema
  // change is needed; the metrics snapshot is pushed on this interval.
  adminUsernames: parseList(process.env.ADMIN_USERNAMES),
  adminMetricsIntervalMs: parseInt(process.env.ADMIN_METRICS_INTERVAL_MS, 10) || 5000,
};
