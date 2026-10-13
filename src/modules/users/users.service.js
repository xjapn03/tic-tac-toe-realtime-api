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
 * @returns {Promise<Array<{id: string, username: string}>>}
 */
export const listOnline = async () =>
  Array.from(onlineUsers.values(), ({ id, username }) => ({ id, username }));

/**
 * Tells whether a user has at least one active socket.
 * @param {string} userId - The database user id.
 * @returns {boolean} True when the user is online.
 */
export const isOnline = (userId) => onlineUsers.has(userId);

/**
 * Clears the registry. Only intended for tests.
 * @returns {void}
 */
export const clearOnline = () => {
  onlineUsers.clear();
};
