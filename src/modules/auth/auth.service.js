/**
 * Registers a new user.
 * @param {string} username - The requested username.
 * @param {string} password - The requested password.
 * @returns {Promise<object>} The created user object (without password).
 */
export const register = async (username, password) => {
  throw new Error('Not implemented');
};

/**
 * Authenticates a user and returns a token.
 * @param {string} username - The user's username.
 * @param {string} password - The user's password.
 * @returns {Promise<{user: object, token: string}>} The user and access token.
 */
export const login = async (username, password) => {
  throw new Error('Not implemented');
};
