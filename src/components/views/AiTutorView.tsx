import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ArrowDown, ArrowLeft, ArrowUp, ArrowUpRight, Copy, Loader2, RotateCcw, Sparkles } from 'lucide-react';
import { useNotifications } from '../../context/NotificationContext.tsx';
import { api } from '../../services/api.ts';
import type { AIMode, AIRecommendation } from '../../types/index.ts';
import { formatPrice } from '../../utils/format.ts';
import { MarkdownContent } from '../ui/MarkdownContent.tsx';

interface TutorTurn {
  id: string;
  mode: AIMode;
  question: string;
  answer: string;
  followUps?: string[];
  recommendations?: AIRecommendation[];
  error?: string;
  loading?: boolean;
  timestamp: string;
}

const TUTOR_MODES: Array<{ id: AIMode; label: string; placeholder: string }> = [
  { id: 'ask', label: 'Ask', placeholder: 'Ask Companion AI…' },
  { id: 'summarize', label: 'Summarize', placeholder: 'Paste an excerpt or name a topic to summarize…' },
  { id: 'explain', label: 'Explain', placeholder: 'Enter a concept to understand from first principles…' },
  { id: 'quiz', label: 'Quiz', placeholder: 'Enter a subject to test your active recall…' },
];

const STARTER_PROMPTS = [
  'Explain how attention mechanisms work in neural networks',
  'Summarize best practices for spaced repetition and deep reading',
  'Quiz me on orbital mechanics and the solar system',
  'Show me popular or latest study notes to read next',
];

interface AiTutorViewProps {
  onOpenPostById: (postId: string) => void;
  onBack?: () => void;
}

/**
 * Companion AI chat — Gemini-style shell, DeepSeek brain (see features.md §10;
 * the provider does not change, only the layout):
 *
 * - The composer is PINNED to the bottom of a viewport-height chat panel and
 *   never moves: sending, receiving, focusing, or resizing the window only
 *   scrolls/grows the message area above it — the page itself never jumps.
 * - Messages live in their own scroll container with a permanently reserved
 *   scrollbar gutter (no sideways shake when the scrollbar appears).
 * - Auto-scroll is instant (scrollTop, not scrollIntoView) and only sticks
 *   while the user is at the bottom; reading history is never yanked away —
 *   a "Latest" jump button appears instead.
 * - The textarea auto-grows upward from the pinned bar up to 160px, then
 *   scrolls internally. Enter sends, Shift+Enter inserts a newline.
 */
export function AiTutorView({ onOpenPostById, onBack }: AiTutorViewProps) {
  const { notify } = useNotifications();
  const [mode, setMode] = useState<AIMode>('ask');
  const [input, setInput] = useState('');
  const [turns, setTurns] = useState<TutorTurn[]>([]);
  const [sending, setSending] = useState(false);
  const [showJumpToLatest, setShowJumpToLatest] = useState(false);

  const scrollRef = useRef<HTMLDivElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const stickToBottomRef = useRef(true);

  const activeModeConfig = TUTOR_MODES.find((m) => m.id === mode) ?? TUTOR_MODES[0];

  // Keep the pinned composer anchored: grow the textarea upward, cap it.
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    const next = Math.min(el.scrollHeight, 160);
    el.style.height = `${next}px`;
    el.style.overflowY = el.scrollHeight > 160 ? 'auto' : 'hidden';
  }, [input]);

  // Instant stick-to-bottom inside the message scroller only (never the window).
  useLayoutEffect(() => {
    const el = scrollRef.current;
    if (el && stickToBottomRef.current) {
      el.scrollTop = el.scrollHeight;
    }
  }, [turns, sending]);

  const handleScroll = () => {
    const el = scrollRef.current;
    if (!el) return;
    const atBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 90;
    stickToBottomRef.current = atBottom;
    setShowJumpToLatest(!atBottom && turns.length > 0);
  };

  const jumpToLatest = () => {
    const el = scrollRef.current;
    if (!el) return;
    stickToBottomRef.current = true;
    setShowJumpToLatest(false);
    el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' });
  };

  const sendMessage = async (textOverride?: string) => {
    const prompt = (textOverride ?? input).trim();
    if (!prompt || sending) return;

    const turnId = `turn-${Date.now()}`;
    const timeLabel = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

    const historyPayload = turns
      .filter((t) => !t.loading && !t.error && t.answer)
      .slice(-4)
      .flatMap((t) => [
        { role: 'user' as const, content: t.question },
        { role: 'assistant' as const, content: t.answer },
      ]);

    stickToBottomRef.current = true;
    setShowJumpToLatest(false);
    setTurns((prev) => [
      ...prev,
      { id: turnId, mode, question: prompt, answer: '', loading: true, timestamp: timeLabel },
    ]);
    setInput('');
    setSending(true);

    try {
      const res = await api.aiChat({
        message: prompt,
        mode,
        history: historyPayload,
      });

      setTurns((prev) =>
        prev.map((t) =>
          t.id === turnId
            ? {
                ...t,
                loading: false,
                answer: res.answer,
                followUps: res.followUps,
                recommendations: res.recommendations,
              }
            : t
        )
      );
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Unable to reach Companion AI right now.';
      setTurns((prev) =>
        prev.map((t) => (t.id === turnId ? { ...t, loading: false, error: message } : t))
      );
    } finally {
      setSending(false);
    }
  };

  const handleCopy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      notify('Copied to clipboard', 'Tutor response copied cleanly.', 'success');
    } catch {
      notify('Copy unavailable', 'Select text directly to copy.', 'error');
    }
  };

  const canSend = Boolean(input.trim()) && !sending;

  return (
    <div className="sticky top-[var(--titlebar-h)] flex h-[calc(100dvh-var(--titlebar-h))] flex-col overflow-hidden">
      {/* Companion AI Studio Header */}
      <header
        className="mx-auto flex w-full max-w-3xl shrink-0 items-center justify-between gap-3 border-b px-4 py-3 sm:px-6"
        style={{ borderColor: 'var(--border-hairline)' }}
      >
        <div className="flex min-w-0 items-center gap-2.5">
          {onBack && (
            <button
              type="button"
              onClick={onBack}
              aria-label="Back to Feed"
              className="inline-flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-full border transition-colors hover:bg-[var(--bg-muted)] md:hidden"
              style={{ borderColor: 'var(--border-hairline)', color: 'var(--text-primary)' }}
            >
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            </button>
          )}
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h1
                className="truncate font-serif text-lg font-semibold tracking-tight sm:text-xl"
                style={{ color: 'var(--text-primary)' }}
              >
                Companion AI
              </h1>
              <span
                className="bento-pill hidden font-mono text-[10px] sm:inline-flex"
                style={{
                  backgroundColor: 'var(--tint-lesson-bg)',
                  color: 'var(--tint-lesson-fg)',
                }}
              >
                DeepSeek · Archive RAG
              </span>
            </div>
            <p className="mt-0.5 hidden text-xs sm:block" style={{ color: 'var(--text-secondary)' }}>
              Grounded in your Companion archive — ask, summarize, explain, or quiz.
            </p>
          </div>
        </div>

        {turns.length > 0 && (
          <button
            type="button"
            onClick={() => {
              setTurns([]);
              stickToBottomRef.current = true;
              setShowJumpToLatest(false);
            }}
            className="inline-flex h-8 shrink-0 cursor-pointer items-center gap-1.5 rounded-[5px] border px-3 text-xs font-semibold transition-opacity hover:opacity-80"
            style={{ borderColor: 'var(--border-hairline)', color: 'var(--text-primary)' }}
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>New chat</span>
          </button>
        )}
      </header>

      {/* Message scroller — the ONLY scrolling region in this view */}
      <div className="relative min-h-0 flex-1">
        <div
          ref={scrollRef}
          onScroll={handleScroll}
          className="h-full overflow-y-auto"
          style={{ scrollbarGutter: 'stable' }}
          aria-live="polite"
        >
          {turns.length === 0 ? (
            <div className="mx-auto flex h-full w-full max-w-3xl flex-col items-center justify-center px-4 py-8 sm:px-6">
              <span
                className="grid h-12 w-12 place-items-center rounded-2xl"
                style={{ backgroundColor: 'var(--tint-rose-bg)', color: 'var(--tint-rose-fg)' }}
              >
                <Sparkles className="h-5 w-5" aria-hidden="true" />
              </span>
              <h2
                className="mt-4 text-center font-serif text-2xl font-bold tracking-tight text-balance sm:text-3xl"
                style={{ color: 'var(--text-primary)' }}
              >
                How can I help you study?
              </h2>
              <p
                className="mt-2 max-w-md text-center text-sm"
                style={{ color: 'var(--text-secondary)' }}
              >
                Choose a starting prompt or type your own question below.
              </p>
              <div className="mt-6 grid w-full grid-cols-1 gap-3 sm:grid-cols-2">
                {STARTER_PROMPTS.map((prompt) => (
                  <button
                    key={prompt}
                    type="button"
                    onClick={() => sendMessage(prompt)}
                    className="bento-tile bento-tile-interactive p-4 text-left text-sm leading-snug"
                    style={{ color: 'var(--text-primary)' }}
                  >
                    {prompt}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div className="mx-auto w-full max-w-3xl space-y-8 px-4 py-6 sm:px-6">
              {turns.map((turn) => (
                <div key={turn.id} className="space-y-4">
                  {/* User turn: right-aligned bubble */}
                  <div className="flex justify-end">
                    <div
                      className="max-w-[85%] rounded-[18px] rounded-br-[5px] px-4 py-2.5 text-sm leading-relaxed whitespace-pre-wrap sm:max-w-[75%]"
                      style={{ backgroundColor: 'var(--bg-muted)', color: 'var(--text-primary)' }}
                    >
                      {turn.question}
                    </div>
                  </div>

                  {/* Assistant turn: crisp Soft Bento tile */}
                  <div className="bento-tile p-5 sm:p-6">
                    <div className="flex items-center gap-2 text-xs">
                      <Sparkles
                        className="h-3.5 w-3.5 shrink-0"
                        style={{ color: 'var(--accent-brand)' }}
                        aria-hidden="true"
                      />
                      <span className="font-semibold" style={{ color: 'var(--text-primary)' }}>
                        Companion AI
                      </span>
                      <span className="capitalize" style={{ color: 'var(--text-secondary)' }}>
                        {turn.mode} mode
                      </span>
                      <span
                        className="ml-auto font-mono text-[11px] tabular-nums"
                        style={{ color: 'var(--text-secondary)' }}
                      >
                        {turn.timestamp}
                      </span>
                    </div>

                    <div className="mt-2.5">
                      {turn.loading ? (
                        <p
                          className="flex items-center gap-2 text-sm"
                          style={{ color: 'var(--text-secondary)' }}
                          aria-label="Companion AI is thinking"
                        >
                          <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                          Thinking…
                        </p>
                      ) : turn.error ? (
                        <p className="text-sm font-medium" role="alert" style={{ color: 'var(--status-error)' }}>
                          {turn.error}
                        </p>
                      ) : (
                        <>
                          <MarkdownContent content={turn.answer} onPostClick={onOpenPostById} />

                          <div className="mt-3 flex items-center">
                            <button
                              type="button"
                              onClick={() => handleCopy(turn.answer)}
                              className="inline-flex cursor-pointer items-center gap-1.5 rounded-[5px] px-2 py-1 text-xs font-medium transition-colors hover:bg-[var(--bg-muted)]"
                              style={{ color: 'var(--text-secondary)' }}
                            >
                              <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                              <span>Copy</span>
                            </button>
                          </div>

                          {turn.recommendations && turn.recommendations.length > 0 && (
                            <div className="mt-4">
                              <p
                                className="text-xs font-semibold"
                                style={{ color: 'var(--text-secondary)' }}
                              >
                                Related readings from Companion
                              </p>
                              <div className="mt-2.5 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                                {turn.recommendations.map((rec) => (
                                  <button
                                    key={rec.id}
                                    type="button"
                                    onClick={() => onOpenPostById(rec.id)}
                                    className="bento-well flex cursor-pointer items-start justify-between gap-3 p-3.5 text-left transition-all hover:opacity-90"
                                  >
                                    <div className="min-w-0">
                                      <p className="text-xs" style={{ color: 'var(--text-secondary)' }}>
                                        {rec.category} · {formatPrice(rec.price)}
                                      </p>
                                      <p
                                        className="mt-1 line-clamp-2 font-serif text-sm font-semibold"
                                        style={{ color: 'var(--text-primary)' }}
                                      >
                                        {rec.title}
                                      </p>
                                    </div>
                                    <ArrowUpRight
                                      className="h-4 w-4 shrink-0"
                                      style={{ color: 'var(--text-secondary)' }}
                                      aria-hidden="true"
                                    />
                                  </button>
                                ))}
                              </div>
                            </div>
                          )}

                          {turn.followUps && turn.followUps.length > 0 && (
                            <div className="mt-4 flex flex-wrap gap-2">
                              {turn.followUps.map((f) => (
                                <button
                                  key={f}
                                  type="button"
                                  onClick={() => sendMessage(f)}
                                  className="cursor-pointer rounded-full border px-3 py-1.5 text-xs font-medium transition-colors hover:bg-[var(--bg-muted)]"
                                  style={{
                                    backgroundColor: 'var(--bg-surface)',
                                    borderColor: 'var(--border-hairline)',
                                    color: 'var(--text-primary)',
                                  }}
                                >
                                  {f}
                                </button>
                              ))}
                            </div>
                          )}
                        </>
                      )}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {showJumpToLatest && (
          <button
            type="button"
            onClick={jumpToLatest}
            className="absolute bottom-3 left-1/2 inline-flex -translate-x-1/2 cursor-pointer items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold shadow-md transition-opacity hover:opacity-90"
            style={{
              backgroundColor: 'var(--bg-surface)',
              borderColor: 'var(--border-hairline)',
              color: 'var(--text-primary)',
            }}
          >
            <ArrowDown className="h-3.5 w-3.5" aria-hidden="true" />
            Latest
          </button>
        )}
      </div>

      {/* Pinned bottom composer — bespoke Companion Studio card (no mobile dock collision) */}
      <div
        className="mx-auto w-full max-w-3xl shrink-0 px-3 pt-2 sm:px-6"
        style={{ paddingBottom: 'calc(12px + env(safe-area-inset-bottom, 0px))' }}
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            sendMessage();
          }}
          className="overflow-hidden rounded-2xl border shadow-[0_6px_28px_-14px_rgba(0,0,0,0.28)] transition-colors focus-within:border-[var(--accent-brand)]"
          style={{
            backgroundColor: 'var(--bg-surface)',
            borderColor: 'var(--border-hairline)',
          }}
        >
          {/* Integrated mode strip */}
          <div
            className="flex items-center justify-between gap-2 border-b px-3 py-1.5"
            style={{
              borderColor: 'var(--border-hairline)',
              backgroundColor: 'color-mix(in srgb, var(--bg-canvas) 65%, var(--bg-surface))',
            }}
          >
            <div
              className="flex items-center gap-1 overflow-x-auto"
              role="group"
              aria-label="Companion AI mode"
            >
              {TUTOR_MODES.map((m) => {
                const active = mode === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => {
                      setMode(m.id);
                      textareaRef.current?.focus();
                    }}
                    aria-pressed={active}
                    className="shrink-0 cursor-pointer rounded-full px-2.5 py-1 text-[11px] font-semibold whitespace-nowrap transition-colors"
                    style={{
                      backgroundColor: active ? 'var(--accent-ink)' : 'transparent',
                      color: active ? 'var(--text-inverse)' : 'var(--text-secondary)',
                    }}
                  >
                    {m.label}
                  </button>
                );
              })}
            </div>
            <span
              className="hidden shrink-0 font-mono text-[10px] sm:inline"
              style={{ color: 'var(--text-secondary)' }}
            >
              Enter to send
            </span>
          </div>

          <div className="flex items-end gap-2 px-2.5 py-2">
            <textarea
              ref={textareaRef}
              rows={1}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  sendMessage();
                }
              }}
              placeholder={activeModeConfig.placeholder}
              aria-label="Message Companion AI"
              className="max-h-[160px] min-w-0 flex-1 resize-none bg-transparent px-2 py-1.5 text-sm leading-6 outline-none"
              style={{ color: 'var(--text-primary)' }}
            />
            <button
              type="submit"
              disabled={!canSend}
              aria-label={sending ? 'Companion AI is thinking' : 'Send message'}
              className="grid h-9 w-9 shrink-0 cursor-pointer place-items-center rounded-full transition-all disabled:cursor-not-allowed disabled:opacity-40 enabled:hover:scale-105"
              style={{
                backgroundColor: canSend ? 'var(--accent-brand)' : 'var(--bg-muted)',
                color: canSend ? '#ffffff' : 'var(--text-secondary)',
              }}
            >
              {sending ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : (
                <ArrowUp className="h-4 w-4" strokeWidth={2.5} aria-hidden="true" />
              )}
            </button>
          </div>
        </form>

        <p
          className="pt-2 text-center text-[11px]"
          style={{ color: 'var(--text-secondary)' }}
        >
          Companion AI can make mistakes. Verify important details before relying on them.
        </p>
      </div>
    </div>
  );
}
