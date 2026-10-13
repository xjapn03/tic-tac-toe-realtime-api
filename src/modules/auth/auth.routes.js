import { Router } from 'express';
import { registerHandler, loginHandler, getMeHandler } from './auth.controller.js';
import { requireAuth } from './auth.middleware.js';

const router = Router();

router.post('/register', registerHandler);
router.post('/login', loginHandler);
router.get('/me', requireAuth, getMeHandler);

export default router;
