import prisma from '../../db/prisma.js';
import { HttpError } from '../../utils/http-error.js';
import { INTERNAL_EVENTS } from '../../realtime/events.js';
import { eventBus } from '../../realtime/event-bus.js';
import { BOT_USER_ID, BOT_USERNAME, isBotId } from '../../config/bot.js';

/**
 * In-memory presence registry.
 *
 * Maps each online user to the set of their active socket ids, so a user with
 * several tabs open counts once. This state is intentionally process-local:
 * presence is ephemeral and rebuilding it on restart is acceptable.
 * @type {Map<string, {id: string, username: string, sockets: Set<string>}>}
 */
const onlineUsers = new Map();

/**
 * Marks a user as online through one of their sockets.
 * @param {{id: string, username: string}} user - The connected user.
 * @param {string} socketId - The socket id that just connected.
 * @returns {void}
 */
export const addOnline = (user, socketId) => {
  const existing = onlineUsers.get(user.id);

  if (existing) {
    existing.sockets.add(socketId);
    return;
  }

  onlineUsers.set(user.id, {
    id: user.id,
    username: user.username,
    sockets: new Set([socketId]),
  });
};

/**
 * Removes a socket from the registry, dropping the user only once their last
 * socket disconnects.
 * @param {string} socketId - The socket id that disconnected.
 * @returns {void}
 */
export const removeOnline = (socketId) => {
  for (const [userId, entry] of onlineUsers) {
    if (entry.sockets.delete(socketId) && entry.sockets.size === 0) {
      onlineUsers.delete(userId);
      return;
    }
  }
};

/**
 * Gets a list of currently online users.
 *
 * The CPU is always listed first with `isBot: true`, so lobbies can render it
 * as the first available opponent. It is a virtual entry (never part of the
 * socket registry), so it can be recognised by id alone.
 * @returns {Promise<Array<{id: string, username: string, isBot?: boolean}>>}
 */
export const listOnline = async () => [
  { id: BOT_USER_ID, username: BOT_USERNAME, isBot: true },
  ...Array.from(onlineUsers.values(), ({ id, username }) => ({ id, username })),
];

/**
 * Tells whether a user has at least one active socket. The CPU counts as
 * online for its whole lifetime, even though it holds no socket.
 * @param {string} userId - The database user id.
 * @returns {boolean} True when the user is online.
 */
export const isOnline = (userId) => isBotId(userId) || onlineUsers.has(userId);

/**
 * Refreshes a connected user's username in place (after a profile rename) so
 * the presence list reports the new name without forcing a reconnect cycle.
 * @param {string} userId - The database user id.
 * @param {string} username - The new username.
 * @returns {void}
 */
export const updateOnlineUsername = (userId, username) => {
  const entry = onlineUsers.get(userId);

  if (entry) {
    entry.username = username;
  }
};

/**
 * Clears the registry. Only intended for tests.
 * @returns {void}
 */
export const clearOnline = () => {
  onlineUsers.clear();
};

/**
 * Resolves public profile data (id + username) for a set of database user ids.
 * Used by the realtime layer to enrich invitation snapshots (the in-memory
 * invitation store only keeps ids). Unknown ids are simply omitted.
 * @param {Array<string>} ids - The user ids to resolve.
 * @returns {Promise<Array<{id: string, username: string}>>} The resolved users.
 */
export const getUsersByIds = async (ids) => {
  const uniqueIds = [...new Set(ids)].filter(Boolean);

  if (uniqueIds.length === 0) {
    return [];
  }

  return prisma.user.findMany({
    where: { id: { in: uniqueIds } },
    select: { id: true, username: true },
  });
};

/**
 * Updates a user's username in the database and mirrors it on the in-memory
 * presence registry (via the internal USER_RENAMED event, handled by the
 * realtime layer, which also re-broadcasts the online list).
 * @param {string} userId - The database user id.
 * @param {string} username - The new username (validated by the caller).
 * @returns {Promise<{id: string, username: string}>} The updated public user.
 */
export const updateUsername = async (userId, username) => {
  let user;
  try {
    user = await prisma.user.update({
      where: { id: userId },
      data: { username },
      select: { id: true, username: true },
    });
  } catch (error) {
    // P2002 = unique constraint violation (username already taken).
    if (error.code === 'P2002') {
      throw new HttpError(409, 'Username already taken');
    }
    // P2025 = record not found.
    if (error.code === 'P2025') {
      throw new HttpError(404, 'User not found');
    }
    throw error;
  }

  // Keep the in-memory presence registry in sync; the realtime layer listens
  // for the same event to re-broadcast the online list with the new name.
  updateOnlineUsername(user.id, user.username);

  eventBus.emit(INTERNAL_EVENTS.USER_RENAMED, { user });

  return user;
};

/**
 * Deletes the user's account. Games referencing the user are removed by the
 * database cascade (playerX/playerO/winner), which also cleans the derived
 * scoreboard automatically.
 * @param {string} userId - The database user id.
 * @returns {Promise<void>}
 */
export const deleteAccount = async (userId) => {
  await prisma.user.delete({ where: { id: userId } });
};
