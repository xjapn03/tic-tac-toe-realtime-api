import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { config } from '../../config/env.js';

/**
 * Hashes a plain text password.
 * @param {string} password - The plain text password.
 * @returns {Promise<string>} The hashed password.
 */
export const hashPassword = async (password) => {
  return bcrypt.hash(password, config.bcryptRounds);
};

/**
 * Verifies a plain text password against a hash.
 * @param {string} password - The plain text password.
 * @param {string} hash - The hashed password.
 * @returns {Promise<boolean>} True if match, false otherwise.
 */
export const verifyPassword = async (password, hash) => {
  return bcrypt.compare(password, hash);
};

/**
 * Signs a JWT token for a given user payload.
 * @param {object} payload - The payload to encode in the JWT.
 * @returns {string} The signed JWT token.
 */
export const signToken = (payload) => {
  return jwt.sign(payload, config.jwtSecret, {
    expiresIn: config.jwtExpiresIn,
  });
};

/**
 * Verifies and decodes a JWT token.
 * @param {string} token - The JWT token to verify.
 * @returns {object} The decoded payload.
 */
export const verifyToken = (token) => {
  return jwt.verify(token, config.jwtSecret);
};
