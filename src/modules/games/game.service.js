/**
 * Creates a new game.
 * @param {string} playerXId
 * @param {string} playerOId
 * @returns {Promise<object>} The new game object.
 */
export const createGame = async (playerXId, playerOId) => {
  throw new Error('Not implemented');
};

/**
 * Gets game details.
 * @param {string} gameId
 * @returns {Promise<object>}
 */
export const getGame = async (gameId) => {
  throw new Error('Not implemented');
};

/**
 * Handles a player's move.
 * @param {string} gameId
 * @param {string} userId
 * @param {number} position
 * @returns {Promise<object>} The new game state.
 */
export const handleMove = async (gameId, userId, position) => {
  throw new Error('Not implemented');
};

/**
 * Handles player disconnection (forfeit).
 * @param {string} gameId
 * @param {string} userId
 * @returns {Promise<object>} The new game state.
 */
export const handleDisconnect = async (gameId, userId) => {
  throw new Error('Not implemented');
};
