import { Router } from 'express';
import { repository } from '../db/repository.ts';
import { generateArticleDraft, runAiTutorChat } from '../services/ai.ts';
import { requirePermission } from '../services/rbac.ts';
import { requireAuth } from '../services/session.ts';
import type { AIMode } from '../../src/types/index.ts';

export const aiRouter = Router();

const VALID_MODES: AIMode[] = ['ask', 'summarize', 'explain', 'quiz'];

aiRouter.post('/chat', async (req, res) => {
  try {
    const message = String(req.body?.message || '').trim();
    const requestedMode = String(req.body?.mode || 'ask').toLowerCase() as AIMode;
    const mode: AIMode = VALID_MODES.includes(requestedMode) ? requestedMode : 'ask';
    const history = Array.isArray(req.body?.history)
      ? req.body.history
          .filter(
            (m: unknown): m is { role: 'user' | 'assistant'; content: string } =>
              Boolean(m) &&
              typeof m === 'object' &&
              ((m as { role?: string }).role === 'user' ||
                (m as { role?: string }).role === 'assistant') &&
              typeof (m as { content?: unknown }).content === 'string'
          )
          .slice(-8)
      : [];

    if (!message) {
      res.status(400).json({ error: 'Message cannot be empty.' });
      return;
    }

    const [aiResult, recResult] = await Promise.all([
      runAiTutorChat({ message, mode, history }),
      repository.recommendPosts(message, 3).catch(() => ({ posts: [], intent: 'none' })),
    ]);

    res.json({
      answer: aiResult.answer,
      followUps: aiResult.followUps,
      recommendations: recResult.posts,
    });
  } catch (err) {
    console.error('POST /api/ai/chat error:', err);
    res.status(502).json({
      error: err instanceof Error ? err.message : 'Unable to reach AI tutor right now.',
    });
  }
});

aiRouter.post('/generate', requireAuth, requirePermission('ai:generate'), async (req, res) => {
  try {
    const prompt = String(req.body?.prompt || '').trim();
    const tone = String(req.body?.tone || 'Professional').trim();

    if (!prompt) {
      res.status(400).json({ error: 'Prompt cannot be empty.' });
      return;
    }

    const draft = await generateArticleDraft({ prompt, tone });
    res.json(draft);
  } catch (err) {
    console.error('POST /api/ai/generate error:', err);
    res.status(502).json({
      error: err instanceof Error ? err.message : 'Failed to generate article draft.',
    });
  }
});

aiRouter.get('/recommend', async (req, res) => {
  try {
    const q = typeof req.query.q === 'string' ? req.query.q : '';
    const limit = typeof req.query.limit === 'string' ? parseInt(req.query.limit, 10) : 4;
    const result = await repository.recommendPosts(q, Number.isFinite(limit) ? limit : 4);
    res.json(result);
  } catch (err) {
    console.error('GET /api/ai/recommend error:', err);
    res.json({ posts: [], intent: 'error' });
  }
});
