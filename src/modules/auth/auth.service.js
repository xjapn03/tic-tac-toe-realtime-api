import prisma from '../../db/prisma.js';
import { HttpError } from '../../utils/http-error.js';
import { isAdminUsername } from '../../config/admin.js';
import { hashPassword, verifyPassword, signToken } from './token.util.js';

/**
 * Shape a database user for API responses, dropping sensitive fields and
 * exposing the derived `isAdmin` flag (from the ADMIN_USERNAMES allowlist) so
 * the client can render and guard the admin dashboard.
 * @param {{id: string, username: string}} user - The persisted user.
 * @returns {{id: string, username: string, isAdmin: boolean}} The public user.
 */
const toPublicUser = (user) => ({
  id: user.id,
  username: user.username,
  isAdmin: isAdminUsername(user.username),
});

/**
 * Registers a new user.
 * @param {string} username - The requested username.
 * @param {string} password - The requested password.
 * @returns {Promise<{user: object, token: string}>} The created user (without password) and access token.
 */
export const register = async (username, password) => {
  const passwordHash = await hashPassword(password);

  let user;
  try {
    user = await prisma.user.create({
      data: { username, passwordHash },
      select: { id: true, username: true },
    });
  } catch (error) {
    // P2002 = unique constraint violation (username already taken).
    if (error.code === 'P2002') {
      throw new HttpError(400, 'Username already taken');
    }
    throw error;
  }

  return {
    user: toPublicUser(user),
    token: signToken({ id: user.id, username: user.username }),
  };
};

/**
 * Authenticates a user and returns a token.
 * @param {string} username - The user's username.
 * @param {string} password - The user's password.
 * @returns {Promise<{user: object, token: string}>} The user (without password) and access token.
 */
export const login = async (username, password) => {
  const user = await prisma.user.findUnique({
    where: { username },
    select: { id: true, username: true, passwordHash: true },
  });

  const passwordMatches = user && (await verifyPassword(password, user.passwordHash));

  if (!passwordMatches) {
    throw new HttpError(401, 'Invalid credentials');
  }

  return {
    user: toPublicUser(user),
    token: signToken({ id: user.id, username: user.username }),
  };
};

