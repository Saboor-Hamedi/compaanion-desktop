import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { resolveApiBaseUrl } from '../services/desktop.ts';

const SPEEDS = [0.85, 1.0, 1.25, 1.5] as const;

export interface VoiceChoice {
  id: string;
  label: string;
  lang: string;
}

export const VOICE_CHOICES: readonly VoiceChoice[] = [
  { id: 'auto', label: 'Auto Neural', lang: 'auto' },
  { id: 'en-US-AvaMultilingualNeural', label: 'Ava (Natural)', lang: 'en-US' },
  { id: 'en-US-AndrewMultilingualNeural', label: 'Andrew (Natural)', lang: 'en-US' },
  { id: 'en-US-EmmaMultilingualNeural', label: 'Emma (Tutor)', lang: 'en-US' },
  { id: 'en-GB-SoniaNeural', label: 'Sonia (British)', lang: 'en-GB' },
  { id: 'ar-SA-HamedNeural', label: 'Hamed (Arabic)', lang: 'ar-SA' },
  { id: 'ar-SA-ZariyahNeural', label: 'Zariyah (Arabic)', lang: 'ar-SA' },
  { id: 'id-ID-GadisNeural', label: 'Gadis (Indonesian)', lang: 'id-ID' },
  { id: 'fa-IR-DilaraNeural', label: 'Dilara (Persian)', lang: 'fa-IR' },
];

const VOICE_STORAGE_KEY = 'companion_tts_voice';

function readSavedVoice(): string {
  if (typeof window === 'undefined') return 'auto';
  try {
    return window.localStorage.getItem(VOICE_STORAGE_KEY) || 'auto';
  } catch {
    return 'auto';
  }
}

function stripMarkdownForSpeech(text: string): string {
  return text
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/!\[.*?\]\(.*?\)/g, ' ')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/https?:\/\/\S+/g, ' ')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/^>\s*/gm, '')
    .replace(/^[-*•]\s+/gm, '')
    .replace(/\*\*(.*?)\*\*/g, '$1')
    .replace(/\*(.*?)\*/g, '$1')
    .replace(/_{1,2}(.*?)_{1,2}/g, '$1')
    .replace(/#([a-zA-Z0-9_]+)/g, '$1')
    .replace(/\n{2,}/g, '. ')
    .replace(/\n/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

function splitIntoChunks(text: string, maxLen = 420): string[] {
  const sentences = text.match(/[^.!?؟\n]+[.!?؟]?/g) || [text];
  const chunks: string[] = [];
  let current = '';
  for (const s of sentences) {
    const clean = s.trim();
    if (!clean) continue;
    if ((current + ' ' + clean).trim().length <= maxLen) {
      current = (current + ' ' + clean).trim();
    } else {
      if (current) chunks.push(current);
      current = clean;
    }
  }
  if (current) chunks.push(current);
  return chunks;
}

function detectSpeechLang(text: string): string {
  if (/[\u067E\u0686\u0698\u06AF\u06CC\u06A9]/.test(text)) return 'fa-IR';
  if (/[\u0600-\u06FF\u0750-\u077F]/.test(text)) return 'ar-SA';
  if (/\b(yang|dengan|untuk|dari|adalah|cara|belajar|tentang|dalam)\b/i.test(text)) {
    return 'id-ID';
  }
  return 'en-US';
}

async function fetchNeuralAudioBlobUrl(
  text: string,
  voice: string,
  lang: string,
  signal?: AbortSignal
): Promise<string> {
  const base = resolveApiBaseUrl();
  const res = await fetch(`${base}/api/tts/speak`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      text,
      voice: voice === 'auto' ? undefined : voice,
      lang,
      rate: 1.0,
    }),
    signal,
  });
  if (!res.ok) {
    throw new Error(`Neural TTS failed (${res.status})`);
  }
  const blob = await res.blob();
  return URL.createObjectURL(blob);
}

export function usePostAudio(title: string, content: string) {
  const [status, setStatus] = useState<'idle' | 'loading' | 'playing' | 'paused' | 'unsupported'>('idle');
  const [speedIndex, setSpeedIndex] = useState(1);
  const [chunkIndex, setChunkIndex] = useState(0);
  const [chunkFraction, setChunkFraction] = useState(0);
  const [voice, setVoiceState] = useState<string>(readSavedVoice);

  const isPlayingRef = useRef(false);
  const chunkRef = useRef(0);
  const speedRef = useRef<number>(1.0);
  const voiceRef = useRef<string>(voice);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const prefetchedRef = useRef<{ key: string; promise: Promise<string> } | null>(null);
  const activeObjectUrlRef = useRef<string | null>(null);

  const supported = typeof window !== 'undefined' && typeof Audio !== 'undefined';

  const fullText = useMemo(() => {
    const cleanBody = stripMarkdownForSpeech(content);
    return `${title.trim()}. ${cleanBody}`.trim();
  }, [title, content]);

  const chunks = useMemo(() => splitIntoChunks(fullText), [fullText]);
  const speechLang = useMemo(() => detectSpeechLang(fullText), [fullText]);
  const estimatedMinutes = useMemo(() => {
    const words = fullText.split(/\s+/).filter(Boolean).length;
    return Math.max(1, Math.ceil(words / 160));
  }, [fullText]);

  const cleanupAudio = useCallback(() => {
    abortRef.current?.abort();
    abortRef.current = null;
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.ontimeupdate = null;
      audioRef.current.onended = null;
      audioRef.current.onerror = null;
      audioRef.current.src = '';
      audioRef.current = null;
    }
    if (activeObjectUrlRef.current) {
      URL.revokeObjectURL(activeObjectUrlRef.current);
      activeObjectUrlRef.current = null;
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
  }, []);

  const stop = useCallback(() => {
    isPlayingRef.current = false;
    chunkRef.current = 0;
    setChunkIndex(0);
    setChunkFraction(0);
    prefetchedRef.current = null;
    cleanupAudio();
    setStatus(supported ? 'idle' : 'unsupported');
  }, [cleanupAudio, supported]);

  useEffect(() => {
    return () => {
      isPlayingRef.current = false;
      cleanupAudio();
    };
  }, [title, cleanupAudio]);

  const speakChunkFallback = useCallback(
    (index: number) => {
      if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
        stop();
        return;
      }
      if (index >= chunks.length) {
        stop();
        return;
      }
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(chunks[index]);
      utterance.lang = speechLang;
      utterance.rate = speedRef.current;
      utterance.onend = () => {
        if (!isPlayingRef.current) return;
        const next = index + 1;
        chunkRef.current = next;
        setChunkIndex(next);
        if (next < chunks.length) {
          speakChunkFallback(next);
        } else {
          stop();
        }
      };
      utterance.onerror = () => stop();
      setStatus('playing');
      window.speechSynthesis.speak(utterance);
    },
    [chunks, speechLang, stop]
  );

  const playChunk = useCallback(
    async (index: number) => {
      if (!supported || !isPlayingRef.current) return;
      if (index >= chunks.length) {
        stop();
        return;
      }

      cleanupAudio();
      const controller = new AbortController();
      abortRef.current = controller;
      setStatus('loading');

      const activeVoice = voiceRef.current;
      const cacheKey = `${index}|${activeVoice}|${speechLang}`;

      try {
        let blobUrl: string;
        if (prefetchedRef.current && prefetchedRef.current.key === cacheKey) {
          blobUrl = await prefetchedRef.current.promise;
          prefetchedRef.current = null;
        } else {
          blobUrl = await fetchNeuralAudioBlobUrl(
            chunks[index],
            activeVoice,
            speechLang,
            controller.signal
          );
        }

        if (!isPlayingRef.current || controller.signal.aborted) {
          URL.revokeObjectURL(blobUrl);
          return;
        }

        activeObjectUrlRef.current = blobUrl;

        // Prefetch the next chunk in the background for zero-gap playback
        const nextIdx = index + 1;
        if (nextIdx < chunks.length) {
          const nextKey = `${nextIdx}|${activeVoice}|${speechLang}`;
          prefetchedRef.current = {
            key: nextKey,
            promise: fetchNeuralAudioBlobUrl(chunks[nextIdx], activeVoice, speechLang),
          };
          prefetchedRef.current.promise.catch(() => {});
        }

        const audio = new Audio(blobUrl);
        audio.playbackRate = speedRef.current;
        audioRef.current = audio;
        setChunkFraction(0);

        audio.ontimeupdate = () => {
          if (!isPlayingRef.current) return;
          if (Number.isFinite(audio.duration) && audio.duration > 0) {
            setChunkFraction(Math.min(1, Math.max(0, audio.currentTime / audio.duration)));
          }
        };

        audio.onended = () => {
          if (!isPlayingRef.current) return;
          const next = index + 1;
          chunkRef.current = next;
          setChunkIndex(next);
          setChunkFraction(0);
          if (next < chunks.length) {
            void playChunk(next);
          } else {
            stop();
          }
        };
        audio.onerror = () => {
          if (isPlayingRef.current) {
            speakChunkFallback(index);
          }
        };

        await audio.play();
        if (isPlayingRef.current) {
          setStatus('playing');
        }
      } catch (err) {
        if ((err as { name?: string })?.name === 'AbortError') return;
        // Graceful fallback to browser speech if offline
        if (isPlayingRef.current) {
          speakChunkFallback(index);
        }
      }
    },
    [chunks, cleanupAudio, speakChunkFallback, speechLang, stop, supported]
  );

  const togglePlay = useCallback(() => {
    if (!supported) return;

    if (status === 'playing' || status === 'loading') {
      isPlayingRef.current = false;
      if (audioRef.current) {
        audioRef.current.pause();
      } else {
        abortRef.current?.abort();
      }
      setStatus('paused');
      return;
    }

    if (status === 'paused' && audioRef.current && audioRef.current.src) {
      isPlayingRef.current = true;
      audioRef.current.playbackRate = speedRef.current;
      audioRef.current.play().then(
        () => setStatus('playing'),
        () => void playChunk(chunkRef.current)
      );
      return;
    }

    isPlayingRef.current = true;
    const startIdx = chunkRef.current < chunks.length ? chunkRef.current : 0;
    chunkRef.current = startIdx;
    setChunkIndex(startIdx);
    void playChunk(startIdx);
  }, [chunks.length, playChunk, status, supported]);

  const cycleSpeed = useCallback(() => {
    const nextIdx = (speedIndex + 1) % SPEEDS.length;
    const nextSpeed = SPEEDS[nextIdx];
    setSpeedIndex(nextIdx);
    speedRef.current = nextSpeed;
    if (audioRef.current) {
      audioRef.current.playbackRate = nextSpeed;
    }
  }, [speedIndex]);

  const setVoice = useCallback(
    (nextVoice: string) => {
      setVoiceState(nextVoice);
      voiceRef.current = nextVoice;
      prefetchedRef.current = null;
      if (typeof window !== 'undefined') {
        try {
          window.localStorage.setItem(VOICE_STORAGE_KEY, nextVoice);
        } catch {
          // Ignore storage error
        }
      }
      if (isPlayingRef.current) {
        void playChunk(chunkRef.current);
      }
    },
    [playChunk]
  );

  const progress =
    chunks.length > 0 && status !== 'idle'
      ? Math.min(100, Math.max(0, ((chunkIndex + chunkFraction) / chunks.length) * 100))
      : 0;

  return {
    supported,
    status,
    speed: SPEEDS[speedIndex],
    voice,
    setVoice,
    voices: VOICE_CHOICES,
    progress,
    estimatedMinutes,
    speechLang,
    togglePlay,
    stop,
    cycleSpeed,
  };
}
