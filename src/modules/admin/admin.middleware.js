import { isAdminUsername } from '../../config/admin.js';

/**
 * Express middleware that requires the authenticated user to be an admin.
 *
 * MUST run after `requireAuth`, which populates `req.user` from the JWT. A
 * non-admin (or an unauthenticated request that somehow bypassed requireAuth)
 * gets a 403: admin access is enforced server-side, never trusted from the UI.
 * @param {import('express').Request} req - The Express request object.
 * @param {import('express').Response} res - The Express response object.
 * @param {import('express').NextFunction} next - The next middleware function.
 */
export const requireAdmin = (req, res, next) => {
  if (!isAdminUsername(req.user?.username)) {
    return res.status(403).json({ error: 'Forbidden' });
  }

  return next();
};
