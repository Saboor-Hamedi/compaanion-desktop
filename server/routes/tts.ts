import { Router } from 'express';
import { createRateLimiter } from '../services/rateLimit.ts';
import { NEURAL_VOICES, synthesizeNeuralSpeech } from '../services/tts.ts';

export const ttsRouter = Router();

const ttsRateLimit = createRateLimiter({
  keyPrefix: 'tts',
  windowMs: 60 * 1000,
  max: 60,
  message: 'Voice synthesis rate limit reached. Please wait a few seconds.',
});

ttsRouter.get('/voices', (_req, res) => {
  res.json({ voices: NEURAL_VOICES });
});

async function handleSpeak(
  params: { text?: string; voice?: string; lang?: string; rate?: number },
  res: import('express').Response
) {
  const text = String(params.text || '').trim();
  if (!text) {
    res.status(400).json({ error: 'Text is required for speech synthesis.' });
    return;
  }

  try {
    const result = await synthesizeNeuralSpeech({
      text,
      voice: params.voice,
      lang: params.lang,
      rate: params.rate,
    });

    res.setHeader('Content-Type', 'audio/mpeg');
    res.setHeader('Content-Length', String(result.audio.byteLength));
    res.setHeader('Cache-Control', 'private, max-age=3600');
    res.setHeader('X-Companion-Voice', result.voice);
    res.setHeader('X-Companion-TTS-Cache', result.cached ? 'hit' : 'miss');
    res.send(result.audio);
  } catch (err) {
    console.error('TTS synthesis error:', err);
    res.status(502).json({
      error: err instanceof Error ? err.message : 'Unable to synthesize neural speech right now.',
    });
  }
}

ttsRouter.post('/speak', ttsRateLimit, async (req, res) => {
  await handleSpeak(
    {
      text: typeof req.body?.text === 'string' ? req.body.text : '',
      voice: typeof req.body?.voice === 'string' ? req.body.voice : undefined,
      lang: typeof req.body?.lang === 'string' ? req.body.lang : undefined,
      rate: req.body?.rate !== undefined ? Number(req.body.rate) : undefined,
    },
    res
  );
});

ttsRouter.get('/speak', ttsRateLimit, async (req, res) => {
  await handleSpeak(
    {
      text: typeof req.query.text === 'string' ? req.query.text : '',
      voice: typeof req.query.voice === 'string' ? req.query.voice : undefined,
      lang: typeof req.query.lang === 'string' ? req.query.lang : undefined,
      rate: typeof req.query.rate === 'string' ? Number(req.query.rate) : undefined,
    },
    res
  );
});
