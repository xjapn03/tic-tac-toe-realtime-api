import { Router } from 'express';
import { requireAuth } from '../auth/auth.middleware.js';
import { HttpError } from '../../utils/http-error.js';
import { findById, listByUser } from './game.repository.js';

const router = Router();

/**
 * GET /api/games/history
 * Returns the authenticated user's games (as X or O), most recent first.
 */
router.get('/history', requireAuth, async (req, res, next) => {
  try {
    const games = await listByUser(req.user.id);

    return res.status(200).json({ games });
  } catch (error) {
    return next(error);
  }
});

/**
 * GET /api/games/:id
 * Returns the detail of a single game, or 404 when it does not exist.
 */
router.get('/:id', requireAuth, async (req, res, next) => {
  try {
    const game = await findById(req.params.id);

    if (!game) {
      throw new HttpError(404, 'Game not found');
    }

    return res.status(200).json({ game });
  } catch (error) {
    return next(error);
  }
});

export default router;
