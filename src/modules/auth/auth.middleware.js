import { verifyToken } from './token.util.js';

const UNAUTHORIZED_MESSAGE = 'Unauthorized';

/**
 * Extracts the token from an "Authorization: Bearer <token>" header.
 * @param {string|undefined} header - The raw Authorization header value.
 * @returns {string|null} The token, or null when the header is missing or malformed.
 */
const extractBearerToken = (header) => {
  if (typeof header !== 'string') {
    return null;
  }

  const [scheme, token] = header.trim().split(/\s+/);

  if (!scheme || scheme.toLowerCase() !== 'bearer' || !token) {
    return null;
  }

  return token;
};

/**
 * Express middleware to require authentication.
 * Checks for a valid Bearer token in the Authorization header.
 * @param {import('express').Request} req - The Express request object.
 * @param {import('express').Response} res - The Express response object.
 * @param {import('express').NextFunction} next - The next middleware function.
 */
export const requireAuth = (req, res, next) => {
  const token = extractBearerToken(req.headers.authorization);

  if (!token) {
    return res.status(401).json({ error: UNAUTHORIZED_MESSAGE });
  }

  try {
    req.user = verifyToken(token);
    return next();
  } catch {
    // Invalid signature, malformed or expired token: same response on purpose.
    return res.status(401).json({ error: UNAUTHORIZED_MESSAGE });
  }
};

