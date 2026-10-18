import { Router } from 'express';
import { requireAuth } from '../auth/auth.middleware.js';
import { requireAdmin } from './admin.middleware.js';
import { getSnapshot } from './admin.service.js';

const router = Router();

/**
 * GET /api/admin/stats
 * Returns a point-in-time snapshot of the admin metrics (online users, active
 * games, connection counters, event rate and recent errors). Restricted to
 * allowlisted admins; the same payload is streamed over `admin:metrics`.
 */
router.get('/stats', requireAuth, requireAdmin, async (req, res, next) => {
  try {
    const snapshot = await getSnapshot();

    return res.status(200).json(snapshot);
  } catch (error) {
    return next(error);
  }
});

export default router;
