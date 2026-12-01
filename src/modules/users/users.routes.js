import { Router } from 'express';
import { requireAuth } from '../auth/auth.middleware.js';
import { signToken } from '../auth/token.util.js';
import { validateUsername } from '../auth/auth.schemas.js';
import { isAdminUsername } from '../../config/admin.js';
import { listOnline, updateUsername, deleteAccount } from './users.service.js';

const router = Router();

/**
 * GET /api/users/online
 * Returns the users currently connected via WebSocket.
 */
router.get('/online', requireAuth, async (req, res, next) => {
  try {
    const users = await listOnline();

    return res.status(200).json({ users });
  } catch (error) {
    return next(error);
  }
});

/**
 * PUT /api/users/me
 * Updates the authenticated user's username. Returns the refreshed public
 * user and a fresh access token so connected clients can rotate their JWT
 * without re-logging in.
 */
router.put('/me', requireAuth, async (req, res, next) => {
  try {
    const username = req.body?.username;

    const error = validateUsername(username);
    if (error) {
      return res.status(400).json({ error });
    }

    const user = await updateUsername(req.user.id, username.trim());

    return res.status(200).json({
      user: { ...user, isAdmin: isAdminUsername(user.username) },
      token: signToken({ id: user.id, username: user.username }),
    });
  } catch (error) {
    return next(error);
  }
});

/**
 * DELETE /api/users/me
 * Permanently deletes the authenticated user's account. Games referencing
 * the user are removed by cascade, which also clears the scoreboard.
 */
router.delete('/me', requireAuth, async (req, res, next) => {
  try {
    await deleteAccount(req.user.id);

    return res.status(204).end();
  } catch (error) {
    return next(error);
  }
});

export default router;
