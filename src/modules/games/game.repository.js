/**
 * Creates a game in the DB.
 * @param {string} playerXId
 * @param {string} playerOId
 * @param {object} initialBoard
 * @returns {Promise<object>}
 */
export const create = async (playerXId, playerOId, initialBoard) => {
  throw new Error('Not implemented');
};

/**
 * Finds a game by ID.
 * @param {string} id
 * @returns {Promise<object|null>}
 */
export const findById = async (id) => {
  throw new Error('Not implemented');
};

/**
 * Finishes a game in the DB.
 * @param {string} id
 * @param {string} status
 * @param {string} result
 * @param {string|null} winnerId
 * @param {object} finalBoard
 * @returns {Promise<object>}
 */
export const finish = async (id, status, result, winnerId, finalBoard) => {
  throw new Error('Not implemented');
};

/**
 * Lists history of games for a user.
 * @param {string} userId
 * @returns {Promise<Array<object>>}
 */
export const listByUser = async (userId) => {
  throw new Error('Not implemented');
};
