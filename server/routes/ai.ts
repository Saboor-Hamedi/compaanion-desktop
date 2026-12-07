import { Router } from 'express';
import { repository } from '../db/repository.ts';
import {
  generateArticleDraft,
  getPublicBaseUrl,
  planRetrieval,
  runAiTutorChat,
  type RagPostContext,
} from '../services/ai.ts';
import { createRateLimiter } from '../services/rateLimit.ts';
import { requirePermission } from '../services/rbac.ts';
import { requireAuth } from '../services/session.ts';
import type { AIMode } from '../../src/types/index.ts';

export const aiRouter = Router();

const aiRateLimit = createRateLimiter({
  keyPrefix: 'ai',
  windowMs: 15 * 60 * 1000,
  max: 40,
  keyByUser: true,
  message: 'AI rate limit reached. Please wait a moment before sending more prompts.',
});

const VALID_MODES: AIMode[] = ['ask', 'summarize', 'explain', 'quiz'];

// AI Tutor is administrator-only, enforced on the server (the UI hiding is
// not a security boundary). Managers and readers receive 403.
aiRouter.post('/chat', requireAuth, requirePermission('ai:chat'), aiRateLimit, async (req, res) => {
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

    // 1) Cheap planning step: the agent writes a short search query (cached).
    // 2) Retrieval: query the archive with it — skipping the lookup entirely
    //    for purely conversational asks. Both failures are non-fatal.
    const plan = await planRetrieval(message).catch(() => ({
      query: message,
      needsArchive: true,
      cached: false,
    }));

    const recResult = plan.needsArchive
      ? await repository
          .recommendPosts(plan.query || message, 5)
          .catch(() => ({ posts: [], intent: 'none' }))
      : { posts: [], intent: 'general' };

    // Token accountability: shows the query the agent wrote, whether the plan
    // came from cache (0 tokens), and how many posts were injected as context.
    console.log(
      `[ai] plan=${plan.cached ? 'cache' : 'model'} query="${plan.query}" archive=${
        plan.needsArchive ? 'yes' : 'no'
      } posts=${recResult.posts.length}`,
    );

    const baseUrl = getPublicBaseUrl();
    const ragContext: RagPostContext[] = recResult.posts.map((p) => ({
      id: p.id,
      title: p.title,
      category: p.category,
      price: p.price,
      tags: [],
      snippet: p.snippet,
      url: `${baseUrl}/post/${p.id}`,
    }));

    const aiResult = await runAiTutorChat({
      message,
      mode,
      history,
      posts: ragContext,
    });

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

aiRouter.post('/generate', requireAuth, requirePermission('ai:generate'), aiRateLimit, async (req, res) => {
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

aiRouter.get('/recommend', requireAuth, requirePermission('ai:chat'), async (req, res) => {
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
