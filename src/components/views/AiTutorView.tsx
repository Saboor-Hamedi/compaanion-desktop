import React, { useRef, useState } from 'react';
import { ArrowUpRight, Copy, RotateCcw, Send } from 'lucide-react';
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
  { id: 'ask', label: 'Ask', placeholder: 'Ask a thoughtful question on any topic…' },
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
}

export function AiTutorView({ onOpenPostById }: AiTutorViewProps) {
  const { notify } = useNotifications();
  const [mode, setMode] = useState<AIMode>('ask');
  const [input, setInput] = useState('');
  const [turns, setTurns] = useState<TutorTurn[]>([]);
  const [sending, setSending] = useState(false);
  const bottomRef = useRef<HTMLDivElement | null>(null);

  const activeModeConfig = TUTOR_MODES.find((m) => m.id === mode) ?? TUTOR_MODES[0];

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

    setTurns((prev) => [
      ...prev,
      { id: turnId, mode, question: prompt, answer: '', loading: true, timestamp: timeLabel },
    ]);
    setInput('');
    setSending(true);

    window.setTimeout(() => {
      bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
    }, 60);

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

  return (
    <div className="mx-auto max-w-4xl px-4 py-8 sm:px-6 lg:py-10">
      <header className="flex flex-wrap items-end justify-between gap-4 border-b pb-6" style={{ borderColor: 'var(--border-hairline)' }}>
        <div>
          <h1
            className="font-serif text-3xl font-semibold tracking-tight text-balance sm:text-4xl"
            style={{ color: 'var(--text-primary)' }}
          >
            Companion AI Tutor
          </h1>
          <p className="mt-2 text-sm" style={{ color: 'var(--text-secondary)' }}>
            Ask questions, summarize readings, request first-principles explanations, or generate active-recall quizzes.
          </p>
        </div>

        {turns.length > 0 && (
          <button
            type="button"
            onClick={() => setTurns([])}
            className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-md border px-3 text-xs font-semibold transition-opacity hover:opacity-80"
            style={{ borderColor: 'var(--border-hairline)', color: 'var(--text-primary)' }}
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span>New Session</span>
          </button>
        )}
      </header>

      {/* Mode segmented selector */}
      <div className="mt-6 flex items-center gap-1.5 overflow-x-auto pb-1">
        {TUTOR_MODES.map((m) => {
          const active = mode === m.id;
          return (
            <button
              key={m.id}
              type="button"
              onClick={() => setMode(m.id)}
              className="cursor-pointer rounded-md px-4 py-2 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors"
              style={{
                backgroundColor: active ? 'var(--accent-ink)' : 'var(--bg-surface)',
                color: active ? 'var(--text-inverse)' : 'var(--text-secondary)',
                border: active ? '1px solid transparent' : '1px solid var(--border-hairline)',
              }}
            >
              {m.label}
            </button>
          );
        })}
      </div>

      {/* Conversation Transcript */}
      <div className="mt-6 space-y-6">
        {turns.length === 0 ? (
          <div
            className="rounded-xl border p-6 sm:p-8"
            style={{
              backgroundColor: 'var(--bg-surface)',
              borderColor: 'var(--border-hairline)',
            }}
          >
            <h2 className="font-serif text-xl font-semibold" style={{ color: 'var(--text-primary)' }}>
              Suggested starting prompts
            </h2>
            <p className="mt-1 text-sm" style={{ color: 'var(--text-secondary)' }}>
              Choose a prompt below or type your own study question. Relevant essays from the archive surface automatically.
            </p>
            <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2">
              {STARTER_PROMPTS.map((prompt) => (
                <button
                  key={prompt}
                  type="button"
                  onClick={() => sendMessage(prompt)}
                  className="cursor-pointer rounded-lg border p-4 text-left text-sm leading-snug transition-opacity hover:opacity-80"
                  style={{
                    backgroundColor: 'var(--bg-canvas)',
                    borderColor: 'var(--border-hairline)',
                    color: 'var(--text-primary)',
                  }}
                >
                  {prompt}
                </button>
              ))}
            </div>
          </div>
        ) : (
          turns.map((turn) => (
            <div
              key={turn.id}
              className="rounded-xl border p-6"
              style={{
                backgroundColor: 'var(--bg-surface)',
                borderColor: 'var(--border-hairline)',
              }}
            >
              <div className="flex items-center justify-between gap-4 border-b pb-3 text-xs" style={{ borderColor: 'var(--border-hairline)', color: 'var(--text-secondary)' }}>
                <span className="font-semibold capitalize" style={{ color: 'var(--accent-brand)' }}>
                  {turn.mode} mode
                </span>
                <span className="font-mono tabular-nums">{turn.timestamp}</span>
              </div>

              <h3 className="mt-4 font-serif text-xl font-semibold" style={{ color: 'var(--text-primary)' }}>
                {turn.question}
              </h3>

              <div className="mt-4">
                {turn.loading ? (
                  <p className="text-sm" style={{ color: 'var(--text-secondary)' }}>
                    Synthesizing response…
                  </p>
                ) : turn.error ? (
                  <p className="text-sm font-medium" style={{ color: 'var(--status-error)' }}>
                    {turn.error}
                  </p>
                ) : (
                  <>
                    <MarkdownContent content={turn.answer} onPostClick={onOpenPostById} />

                    <div className="mt-4 flex items-center justify-end">
                      <button
                        type="button"
                        onClick={() => handleCopy(turn.answer)}
                        className="inline-flex cursor-pointer items-center gap-1.5 text-xs font-medium transition-opacity hover:opacity-75"
                        style={{ color: 'var(--text-secondary)' }}
                      >
                        <Copy className="h-3.5 w-3.5" />
                        <span>Copy answer</span>
                      </button>
                    </div>

                    {turn.recommendations && turn.recommendations.length > 0 && (
                      <div
                        className="mt-5 border-t pt-4"
                        style={{ borderColor: 'var(--border-hairline)' }}
                      >
                        <p className="text-xs font-semibold" style={{ color: 'var(--text-secondary)' }}>
                          Related readings from Companion
                        </p>
                        <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
                          {turn.recommendations.map((rec) => (
                            <button
                              key={rec.id}
                              type="button"
                              onClick={() => onOpenPostById(rec.id)}
                              className="flex cursor-pointer items-start justify-between gap-3 rounded-lg border p-3.5 text-left transition-opacity hover:opacity-80"
                              style={{
                                backgroundColor: 'var(--bg-canvas)',
                                borderColor: 'var(--border-hairline)',
                              }}
                            >
                              <div className="min-w-0">
                                <p className="text-xs" style={{ color: 'var(--text-secondary)' }}>
                                  {rec.category} · {formatPrice(rec.price)}
                                </p>
                                <p className="mt-1 line-clamp-2 font-serif text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
                                  {rec.title}
                                </p>
                              </div>
                              <ArrowUpRight className="h-4 w-4 shrink-0" style={{ color: 'var(--text-secondary)' }} />
                            </button>
                          ))}
                        </div>
                      </div>
                    )}

                    {turn.followUps && turn.followUps.length > 0 && (
                      <div className="mt-5 flex flex-wrap gap-2">
                        {turn.followUps.map((f) => (
                          <button
                            key={f}
                            type="button"
                            onClick={() => sendMessage(f)}
                            className="cursor-pointer rounded-md border px-3 py-1.5 text-xs font-medium transition-opacity hover:opacity-80"
                            style={{
                              backgroundColor: 'var(--bg-canvas)',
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
          ))
        )}
        <div ref={bottomRef} />
      </div>

      {/* Prompt Composer */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          sendMessage();
        }}
        className="mt-8 flex items-end gap-3 rounded-xl border p-3"
        style={{
          backgroundColor: 'var(--bg-surface)',
          borderColor: 'var(--border-hairline)',
        }}
      >
        <textarea
          rows={2}
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              sendMessage();
            }
          }}
          placeholder={activeModeConfig.placeholder}
          className="min-h-[44px] flex-1 resize-none bg-transparent px-2 py-1.5 text-sm outline-none"
          style={{ color: 'var(--text-primary)' }}
        />
        <button
          type="submit"
          disabled={sending || !input.trim()}
          className="inline-flex h-10 cursor-pointer items-center gap-1.5 rounded-md px-4 text-xs font-semibold whitespace-nowrap shrink-0 transition-opacity hover:opacity-90 disabled:opacity-45"
          style={{
            backgroundColor: 'var(--accent-ink)',
            color: 'var(--text-inverse)',
          }}
        >
          <Send className="h-3.5 w-3.5" />
          <span>{sending ? 'Thinking…' : 'Send'}</span>
        </button>
      </form>
    </div>
  );
}
