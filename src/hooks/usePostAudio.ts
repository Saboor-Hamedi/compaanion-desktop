import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

const SPEEDS = [0.85, 1.0, 1.25, 1.5] as const;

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

function splitIntoChunks(text: string, maxLen = 200): string[] {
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
  if (/[\u0600-\u06FF\u0750-\u077F]/.test(text)) return 'fa-IR';
  if (/\b(yang|dengan|untuk|dari|adalah|cara|belajar|tentang|dalam)\b/i.test(text)) {
    return 'id-ID';
  }
  return 'en-US';
}

function pickBestWebVoice(lang: string): SpeechSynthesisVoice | null {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return null;
  const voices = window.speechSynthesis.getVoices();
  if (!voices.length) return null;
  const prefix = lang.split('-')[0].toLowerCase();
  const matching = voices.filter((v) => v.lang.toLowerCase().startsWith(prefix));
  const pool = matching.length > 0 ? matching : voices;

  const scoreVoice = (v: SpeechSynthesisVoice): number => {
    const name = `${v.name} ${v.voiceURI}`.toLowerCase();
    let score = 0;
    if (v.lang.toLowerCase() === lang.toLowerCase()) score += 10;
    if (/natural|neural|online|wavenet|studio/.test(name)) score += 60;
    if (/aria|jenny|guy|samantha|ava|daniel|karen|serena|moira|allison/.test(name)) score += 40;
    if (/google/.test(name)) score += 35;
    if (/microsoft/.test(name)) score += 25;
    if (/enhanced|premium/.test(name)) score += 30;
    if (/espeak|compact|robot/.test(name)) score -= 40;
    return score;
  };

  return [...pool].sort((a, b) => scoreVoice(b) - scoreVoice(a))[0] ?? null;
}

export function usePostAudio(title: string, content: string) {
  const [status, setStatus] = useState<'idle' | 'playing' | 'paused' | 'unsupported'>('idle');
  const [speedIndex, setSpeedIndex] = useState(1);
  const [chunkIndex, setChunkIndex] = useState(0);

  const isPlayingRef = useRef(false);
  const chunkRef = useRef(0);
  const speedRef = useRef<number>(1.0);

  const supported = typeof window !== 'undefined' && 'speechSynthesis' in window;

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

  const stop = useCallback(() => {
    isPlayingRef.current = false;
    chunkRef.current = 0;
    setChunkIndex(0);
    setStatus(supported ? 'idle' : 'unsupported');
    if (supported) {
      window.speechSynthesis.cancel();
    }
  }, [supported]);

  useEffect(() => {
    return () => {
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, [title]);

  const speakChunk = useCallback(
    (index: number) => {
      if (!supported) {
        setStatus('unsupported');
        return;
      }
      if (index >= chunks.length) {
        isPlayingRef.current = false;
        chunkRef.current = 0;
        setChunkIndex(0);
        setStatus('idle');
        return;
      }

      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(chunks[index]);
      utterance.lang = speechLang;
      utterance.rate = speedRef.current;
      const bestVoice = pickBestWebVoice(speechLang);
      if (bestVoice) utterance.voice = bestVoice;

      utterance.onend = () => {
        if (!isPlayingRef.current) return;
        const nextIdx = index + 1;
        chunkRef.current = nextIdx;
        setChunkIndex(nextIdx);
        speakChunk(nextIdx);
      };

      utterance.onerror = () => {
        isPlayingRef.current = false;
        setStatus('idle');
      };

      window.speechSynthesis.speak(utterance);
    },
    [chunks, speechLang, supported]
  );

  const togglePlay = useCallback(() => {
    if (!supported) {
      setStatus('unsupported');
      return;
    }
    if (status === 'playing') {
      isPlayingRef.current = false;
      window.speechSynthesis.cancel();
      setStatus('paused');
    } else {
      isPlayingRef.current = true;
      setStatus('playing');
      speakChunk(chunkRef.current);
    }
  }, [speakChunk, status, supported]);

  const cycleSpeed = useCallback(() => {
    const nextIdx = (speedIndex + 1) % SPEEDS.length;
    const nextRate = SPEEDS[nextIdx];
    setSpeedIndex(nextIdx);
    speedRef.current = nextRate;
    if (isPlayingRef.current) {
      speakChunk(chunkRef.current);
    }
  }, [speakChunk, speedIndex]);

  const progress =
    chunks.length > 0 ? Math.min(100, Math.round((chunkIndex / chunks.length) * 100)) : 0;

  return {
    supported,
    status,
    speed: SPEEDS[speedIndex],
    progress,
    estimatedMinutes,
    speechLang,
    togglePlay,
    stop,
    cycleSpeed,
  };
}
