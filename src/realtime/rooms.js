/**
 * Socket.IO room helpers.
 *
 * Every authenticated socket joins a per-user room so server-side code can
 * address a user across all their open tabs/devices with a single emit.
 */

/**
 * Room joined by admin sockets so the metrics stream can be fanned out without
 * reaching regular players.
 * @type {string}
 */
export const ADMIN_ROOM = 'admin';

/**
 * Builds the room name for a user.
 * @param {string} userId - The database user id.
 * @returns {string} The room name.
 */
export const userRoom = (userId) => `user:${userId}`;
