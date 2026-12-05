import { Router } from 'express';
import { repository } from '../db/repository.ts';
import { requireAuth } from '../services/session.ts';

export const searchRouter = Router();

searchRouter.get('/history', requireAuth, async (req, res) => {
  try {
    const items = await repository.getSearchHistory(req.authUser!.id);
    res.json(items);
  } catch (err) {
    console.error('GET /api/search/history error:', err);
    res.json([]);
  }
});

searchRouter.delete('/history', requireAuth, async (req, res) => {
  try {
    const query = typeof req.query.query === 'string' ? req.query.query : undefined;
    await repository.deleteSearchHistory(req.authUser!.id, query);
    res.json({ success: true });
  } catch (err) {
    console.error('DELETE /api/search/history error:', err);
    res.status(500).json({ error: 'Could not clear search history.' });
  }
});
