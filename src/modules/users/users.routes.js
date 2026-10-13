import { Router } from 'express';
import { requireAuth } from '../auth/auth.middleware.js';
import { listOnline } from './users.service.js';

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

export default router;
