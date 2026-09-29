import { Router } from 'express';

const router = Router();

// Handlers throw errors as stubs
router.get('/history', (req, res) => {
  throw new Error('Not implemented');
});

router.get('/:id', (req, res) => {
  throw new Error('Not implemented');
});

export default router;
