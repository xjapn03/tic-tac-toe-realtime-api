import { Router } from 'express';
import { getRanking } from './scoreboard.service.js';

const router = Router();

/**
 * GET /api/scoreboard
 * Public global leaderboard ordered by number of wins (descending).
 */
router.get('/', async (req, res, next) => {
  try {
    const leaderboard = await getRanking();

    return res.status(200).json({ leaderboard });
  } catch (error) {
    return next(error);
  }
});

export default router;
