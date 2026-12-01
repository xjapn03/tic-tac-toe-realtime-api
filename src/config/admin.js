import { config } from './env.js';

/**
 * Tells whether a username belongs to the administrator allowlist.
 *
 * Admin access is intentionally env-driven (`ADMIN_USERNAMES`) instead of a
 * database flag, so it needs no migration and can be changed across a restart.
 * The username is the identity carried by both the JWT (REST) and the socket
 * handshake (WS), so the same check guards both transports.
 * @param {string|undefined|null} username - The username to check.
 * @returns {boolean} True when the username is in the allowlist.
 */
export const isAdminUsername = (username) =>
  typeof username === 'string' && config.adminUsernames.includes(username);

/**
 * Maximum number of recent errors kept in the in-memory ring buffer exposed by
 * the admin dashboard. Bounded so a burst of errors cannot grow the process.
 * @type {number}
 */
export const ADMIN_ERROR_BUFFER_SIZE = 20;

/**
 * Sliding window (ms) used to derive the events-per-minute rate. Only events
 * within the last window are counted, so the rate reflects current activity.
 * @type {number}
 */
export const ADMIN_RATE_WINDOW_MS = 60000;
