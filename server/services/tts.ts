import crypto from 'node:crypto';
import { MsEdgeTTS, OUTPUT_FORMAT } from 'msedge-tts';

export interface NeuralVoiceOption {
  id: string;
  label: string;
  lang: string;
  gender: 'Female' | 'Male';
  description: string;
}

/**
 * Curated natural neural voices (ChatGPT/Gemini-grade expressiveness).
 * Multilingual voices handle mixed English/Arabic/Indonesian smoothly.
 */
export const NEURAL_VOICES: readonly NeuralVoiceOption[] = [
  {
    id: 'en-US-AvaMultilingualNeural',
    label: 'Ava (Natural)',
    lang: 'en-US',
    gender: 'Female',
    description: 'Warm, expressive conversational voice',
  },
  {
    id: 'en-US-AndrewMultilingualNeural',
    label: 'Andrew (Natural)',
    lang: 'en-US',
    gender: 'Male',
    description: 'Clear, calm studio narrator',
  },
  {
    id: 'en-US-EmmaMultilingualNeural',
    label: 'Emma (Natural)',
    lang: 'en-US',
    gender: 'Female',
    description: 'Bright, friendly tutor voice',
  },
  {
    id: 'en-GB-SoniaNeural',
    label: 'Sonia (British)',
    lang: 'en-GB',
    gender: 'Female',
    description: 'Crisp British English accent',
  },
  {
    id: 'ar-SA-HamedNeural',
    label: 'Hamed (Arabic)',
    lang: 'ar-SA',
    gender: 'Male',
    description: 'Clear Arabic voice for Iqra & lessons',
  },
  {
    id: 'ar-SA-ZariyahNeural',
    label: 'Zariyah (Arabic)',
    lang: 'ar-SA',
    gender: 'Female',
    description: 'Warm Arabic tutor voice',
  },
  {
    id: 'id-ID-GadisNeural',
    label: 'Gadis (Indonesian)',
    lang: 'id-ID',
    gender: 'Female',
    description: 'Natural Bahasa Indonesia voice',
  },
  {
    id: 'fa-IR-DilaraNeural',
    label: 'Dilara (Persian)',
    lang: 'fa-IR',
    gender: 'Female',
    description: 'Natural Persian voice',
  },
];

const VOICE_IDS = new Set(NEURAL_VOICES.map((v) => v.id));

export const MAX_TTS_TEXT_LENGTH = 1200;
const CACHE_MAX_ENTRIES = 160;
const audioCache = new Map<string, Buffer>();

export function detectTextLanguage(text: string): string {
  // Persian-specific characters (پ چ ژ گ ی ک) vs general Arabic script
  if (/[\u067E\u0686\u0698\u06AF\u06CC\u06A9]/.test(text)) return 'fa-IR';
  if (/[\u0600-\u06FF\u0750-\u077F]/.test(text)) return 'ar-SA';
  if (/\b(yang|dengan|untuk|dari|adalah|cara|belajar|tentang|dalam)\b/i.test(text)) {
    return 'id-ID';
  }
  return 'en-US';
}

export function resolveNeuralVoice(requestedVoice?: string | null, langHint?: string | null, text = ''): string {
  const cleanVoice = String(requestedVoice || '').trim();
  if (cleanVoice && VOICE_IDS.has(cleanVoice)) {
    return cleanVoice;
  }

  const effectiveLang = String(langHint || detectTextLanguage(text)).toLowerCase();
  if (effectiveLang.startsWith('fa')) return 'fa-IR-DilaraNeural';
  if (effectiveLang.startsWith('ar')) return 'ar-SA-HamedNeural';
  if (effectiveLang.startsWith('id')) return 'id-ID-GadisNeural';
  if (effectiveLang.startsWith('en-gb')) return 'en-GB-SoniaNeural';
  return 'en-US-AvaMultilingualNeural';
}

export function normalizeSpeechRate(rate?: number | string | null): string {
  const num = Number(rate);
  if (!Number.isFinite(num) || num <= 0) return '+0%';
  const clamped = Math.max(0.6, Math.min(1.8, num));
  const pct = Math.round((clamped - 1) * 100);
  return `${pct >= 0 ? '+' : ''}${pct}%`;
}

export function sanitizeTtsText(raw: string): string {
  return String(raw || '')
    .replace(/[<>&]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, MAX_TTS_TEXT_LENGTH);
}

export function buildTtsCacheKey(voice: string, rate: string, text: string): string {
  return crypto.createHash('sha256').update(`${voice}|${rate}|${text}`).digest('hex');
}

function cacheAudio(key: string, buf: Buffer): void {
  if (audioCache.size >= CACHE_MAX_ENTRIES) {
    const oldest = audioCache.keys().next().value;
    if (oldest) audioCache.delete(oldest);
  }
  audioCache.set(key, buf);
}

export async function synthesizeNeuralSpeech(params: {
  text: string;
  voice?: string;
  lang?: string;
  rate?: number;
}): Promise<{ audio: Buffer; voice: string; cached: boolean }> {
  const text = sanitizeTtsText(params.text);
  if (!text) {
    throw new Error('Text cannot be empty.');
  }

  const voice = resolveNeuralVoice(params.voice, params.lang, text);
  const rate = normalizeSpeechRate(params.rate);
  const cacheKey = buildTtsCacheKey(voice, rate, text);

  const hit = audioCache.get(cacheKey);
  if (hit) {
    // Refresh LRU order
    audioCache.delete(cacheKey);
    audioCache.set(cacheKey, hit);
    return { audio: hit, voice, cached: true };
  }

  const tts = new MsEdgeTTS({
    connectionTimeoutMs: 10000,
    synthesisTimeoutMs: 20000,
  });

  try {
    await tts.setMetadata(voice, OUTPUT_FORMAT.AUDIO_24KHZ_48KBITRATE_MONO_MP3);
    const { audioStream } = tts.toStream(text, { rate });

    const chunks: Buffer[] = [];
    await new Promise<void>((resolve, reject) => {
      audioStream.on('data', (chunk: Buffer | Uint8Array) => {
        chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
      });
      audioStream.on('end', () => resolve());
      audioStream.on('error', (err) => reject(err));
    });

    const audio = Buffer.concat(chunks);
    if (audio.byteLength === 0) {
      throw new Error('Neural voice service returned empty audio.');
    }

    cacheAudio(cacheKey, audio);
    return { audio, voice, cached: false };
  } finally {
    try {
      tts.close();
    } catch {
      // Ignore close errors
    }
  }
}
