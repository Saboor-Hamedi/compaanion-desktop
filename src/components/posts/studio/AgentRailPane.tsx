/**
 * @file src/components/posts/studio/AgentRailPane.tsx
 * Single shared right-hand AI Agent rail used by BOTH the Write tab and Code
 * Studio. Displays Antigravity-style `Agent` prefix badges, collapsible live
 * reasoning, structured tool-action badges, Markdown replies, 1-click revert,
 * and an auto-growing composer that avoids premature scrollbars.
 * Modularization rule: keep every source file strictly <= 700 lines.
 */
import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowUp,
  Check,
  ChevronDown,
  ChevronRight,
  Loader2,
  PanelRightClose,
  RotateCcw,
} from 'lucide-react';
import { AgentMarkdown } from './AgentMarkdown.tsx';

export interface AgentRailMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  reasoning?: string;
  tools?: string[];
  badge?: string;
  error?: boolean;
  canRevert?: boolean;
}

export interface AgentRailPaneProps {
  title: string;
  widthPx: number;
  messages: AgentRailMessage[];
  prompt: string;
  placeholder: string;
  emptyHeading: string;
  emptySubtitle: string;
  suggestions?: string[];
  generating: boolean;
  stepLabel: string;
  footerTop?: React.ReactNode;
  onChangePrompt: (next: string) => void;
  onSend: (overridePrompt?: string) => void;
  onRevert: () => void;
  onCollapse: () => void;
}

/** Splits a tool log entry like `"write index.html (42 lines)"` into a clean badge + detail. */
function parseToolBadge(entry: string): { verb: string; detail: string; isError: boolean } {
  const trimmed = entry.trim();
  const isError = /\b(error|failed|not found)\b/i.test(trimmed);
  const match = trimmed.match(/^([a-zA-Z]+)\s+(.+)$/);
  if (match) {
    return { verb: match[1].toLowerCase(), detail: match[2], isError };
  }
  return { verb: 'step', detail: trimmed, isError };
}

/** Collapsible thought/reasoning block matching Antigravity's quiet IDE style. */
function ThoughtDisclosure({ reasoning, active }: { reasoning: string; active: boolean }) {
  const [open, setOpen] = useState(active);
  useEffect(() => {
    if (!active) setOpen(false);
  }, [active]);

  return (
    <div
      className="overflow-hidden rounded-[6px] border"
      style={{
        backgroundColor: 'var(--bg-surface)',
        borderColor: 'var(--border-hairline)',
      }}
    >
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex w-full cursor-pointer items-center gap-1.5 px-2 py-1 text-left text-[10.5px] font-medium transition-colors hover:bg-[var(--bg-muted)]"
        style={{ color: 'var(--text-secondary)' }}
      >
        {open ? <ChevronDown className="h-3 w-3 shrink-0" /> : <ChevronRight className="h-3 w-3 shrink-0" />}
        <span>{active ? 'Thinking…' : 'Thought process'}</span>
      </button>
      {open && (
        <div
          className="max-h-32 overflow-y-auto border-t px-2.5 py-1.5 font-mono text-[10px] leading-relaxed whitespace-pre-wrap"
          style={{
            borderColor: 'var(--border-hairline)',
            color: 'var(--text-tertiary)',
          }}
        >
          {reasoning}
        </div>
      )}
    </div>
  );
}

/**
 * Renders the collapsible right-hand AI Agent conversation rail shared across
 * both Write and Code Studio tabs.
 */
export function AgentRailPane({
  title,
  widthPx,
  messages,
  prompt,
  placeholder,
  emptyHeading,
  emptySubtitle,
  suggestions = [],
  generating,
  stepLabel,
  footerTop,
  onChangePrompt,
  onSend,
  onRevert,
  onCollapse,
}: AgentRailPaneProps) {
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages, stepLabel, generating]);

  /** Auto-grows the composer smoothly up to 140px without premature scrollbars. */
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    const nextHeight = Math.min(el.scrollHeight, 140);
    el.style.height = `${Math.max(nextHeight, 26)}px`;
    el.style.overflowY = el.scrollHeight > 140 ? 'auto' : 'hidden';
  }, [prompt]);

  return (
    <aside
      className="flex h-full shrink-0 flex-col overflow-hidden border-l"
      style={{
        width: `${widthPx}px`,
        backgroundColor: 'var(--bg-canvas)',
        borderColor: 'var(--border-hairline)',
      }}
    >
      {/* Aligned h-9 Header (matches Write & Code Studio 1:1) */}
      <div
        className="flex h-9 shrink-0 items-center justify-between border-b px-2.5"
        style={{
          backgroundColor: 'var(--bg-surface)',
          borderColor: 'var(--border-hairline)',
        }}
      >
        <div className="flex items-center gap-1.5">
          <span
            className="text-[11px] font-semibold tracking-wide uppercase"
            style={{ color: 'var(--text-secondary)' }}
          >
            {title}
          </span>
          {generating && (
            <span
              className="inline-flex items-center gap-1 rounded-[4px] px-1.5 py-0.5 text-[9.5px] font-medium"
              style={{
                backgroundColor: 'var(--bg-muted)',
                color: 'var(--text-secondary)',
              }}
            >
              <Loader2 className="h-2.5 w-2.5 animate-spin" />
              <span>Active</span>
            </span>
          )}
        </div>
        <button
          type="button"
          onClick={onCollapse}
          title={`Hide ${title.toLowerCase()}`}
          aria-label={`Hide ${title.toLowerCase()}`}
          className="inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-[5px] transition-colors hover:bg-[var(--bg-muted)]"
          style={{ color: 'var(--text-secondary)' }}
        >
          <PanelRightClose className="h-3 w-3" />
        </button>
      </div>

      {/* Scrollable Conversation Thread */}
      <div ref={scrollRef} className="min-h-0 flex-1 space-y-3 overflow-y-auto px-2.5 py-2.5">
        {messages.length === 0 && !generating ? (
          <div className="flex h-full flex-col justify-end pb-1">
            <p className="text-xs font-medium" style={{ color: 'var(--text-primary)' }}>
              {emptyHeading}
            </p>
            <p className="mt-1 text-[11px] leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
              {emptySubtitle}
            </p>
            {suggestions.length > 0 && (
              <div className="mt-2.5 space-y-1.5">
                {suggestions.map((item) => (
                  <button
                    key={item}
                    type="button"
                    onClick={() => onSend(item)}
                    className="block w-full cursor-pointer rounded-[6px] border px-2.5 py-1.5 text-left text-[11px] leading-snug transition-colors hover:bg-[var(--bg-surface)]"
                    style={{
                      borderColor: 'var(--border-hairline)',
                      color: 'var(--text-secondary)',
                    }}
                  >
                    {item}
                  </button>
                ))}
              </div>
            )}
          </div>
        ) : (
          <>
            {messages.map((msg, msgIdx) => {
              const isStreamingThis = generating && msgIdx === messages.length - 1 && msg.role === 'assistant';
              const badgeLabel = msg.error
                ? 'Error'
                : isStreamingThis
                ? 'Working'
                : msg.badge || (msg.tools && msg.tools.length > 0 ? 'Done' : '');
              return (
                <div key={msg.id} className="space-y-1.5">
                  {msg.role === 'user' ? (
                    <div
                      className="rounded-[6px] px-2.5 py-1.5 text-xs leading-relaxed"
                      style={{
                        backgroundColor: 'var(--bg-muted)',
                        color: 'var(--text-primary)',
                      }}
                    >
                      {msg.text}
                    </div>
                  ) : (
                    <div className="space-y-1.5 px-0.5 text-xs leading-relaxed">
                      {/* Agent Prefix + Status Badge */}
                      <div className="flex items-center gap-1.5">
                        <span
                          className="text-[10.5px] font-semibold tracking-tight"
                          style={{ color: 'var(--text-primary)' }}
                        >
                          Agent
                        </span>
                        {badgeLabel && (
                          <span
                            className="inline-flex items-center rounded-[4px] border px-1.5 py-0.2 text-[9.5px] font-medium"
                            style={{
                              borderColor: msg.error
                                ? 'rgba(239, 68, 68, 0.35)'
                                : 'var(--border-hairline)',
                              backgroundColor: msg.error
                                ? 'rgba(239, 68, 68, 0.08)'
                                : 'var(--bg-surface)',
                              color: msg.error ? 'var(--status-error)' : 'var(--text-secondary)',
                            }}
                          >
                            {badgeLabel}
                          </span>
                        )}
                      </div>

                      {/* Collapsible Reasoning Block */}
                      {msg.reasoning && (
                        <ThoughtDisclosure reasoning={msg.reasoning} active={isStreamingThis && !msg.text} />
                      )}

                      {/* Tool Action Badges */}
                      {msg.tools && msg.tools.length > 0 && (
                        <div
                          className="space-y-1 rounded-[6px] border px-2 py-1.5 font-mono text-[10px]"
                          style={{
                            backgroundColor: 'var(--bg-surface)',
                            borderColor: 'var(--border-hairline)',
                            color: 'var(--text-secondary)',
                          }}
                        >
                          {msg.tools.map((toolItem, idx) => {
                            const { verb, detail, isError } = parseToolBadge(toolItem);
                            return (
                              <div key={idx} className="flex items-center gap-1.5">
                                {isError ? (
                                  <AlertCircle
                                    className="h-3 w-3 shrink-0"
                                    style={{ color: 'var(--status-error)' }}
                                  />
                                ) : (
                                  <Check
                                    className="h-3 w-3 shrink-0"
                                    style={{ color: 'var(--status-success)' }}
                                  />
                                )}
                                <span
                                  className="shrink-0 rounded-[3px] px-1 py-0.2 text-[9px] font-semibold uppercase"
                                  style={{
                                    backgroundColor: 'var(--bg-muted)',
                                    color: 'var(--text-primary)',
                                  }}
                                >
                                  {verb}
                                </span>
                                <span className="truncate">{detail}</span>
                              </div>
                            );
                          })}
                        </div>
                      )}

                      {/* Live Stage Indicator inside active turn */}
                      {isStreamingThis && stepLabel && (
                        <div
                          className="flex items-center gap-1.5 rounded-[5px] border px-2 py-1 text-[10.5px]"
                          style={{
                            backgroundColor: 'var(--bg-surface)',
                            borderColor: 'var(--border-hairline)',
                            color: 'var(--text-secondary)',
                          }}
                        >
                          <Loader2
                            className="h-3 w-3 shrink-0 animate-spin"
                            style={{ color: 'var(--accent-brand)' }}
                          />
                          <span className="truncate">{stepLabel}</span>
                        </div>
                      )}

                      {msg.text && <AgentMarkdown text={msg.text} isError={Boolean(msg.error)} />}

                      {msg.canRevert && (
                        <button
                          type="button"
                          onClick={onRevert}
                          className="inline-flex cursor-pointer items-center gap-1 text-[11px] font-medium hover:underline"
                          style={{ color: 'var(--text-secondary)' }}
                        >
                          <RotateCcw className="h-3 w-3" />
                          <span>Revert</span>
                        </button>
                      )}
                    </div>
                  )}
                </div>
              );
            })}

            {generating && messages[messages.length - 1]?.role !== 'assistant' && (
              <div
                className="flex items-center gap-1.5 rounded-[6px] border px-2 py-1.5 text-[11px]"
                style={{
                  backgroundColor: 'var(--bg-surface)',
                  borderColor: 'var(--border-hairline)',
                  color: 'var(--text-secondary)',
                }}
              >
                <Loader2
                  className="h-3 w-3 shrink-0 animate-spin"
                  style={{ color: 'var(--accent-brand)' }}
                />
                <span className="truncate">{stepLabel || 'Thinking…'}</span>
              </div>
            )}
          </>
        )}
      </div>

      {/* Bottom Auto-Growing Composer (no premature scrollbars) */}
      <div
        className="shrink-0 space-y-1.5 border-t p-2"
        style={{
          backgroundColor: 'var(--bg-surface)',
          borderColor: 'var(--border-hairline)',
        }}
      >
        {footerTop}

        <div
          className="flex items-end gap-1.5 rounded-[6px] border px-2 py-1.5 transition-colors focus-within:border-[var(--border-strong)]"
          style={{
            backgroundColor: 'var(--bg-canvas)',
            borderColor: 'var(--border-hairline)',
          }}
        >
          <textarea
            ref={textareaRef}
            rows={1}
            value={prompt}
            onChange={(e) => onChangePrompt(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                onSend();
              }
            }}
            placeholder={placeholder}
            className="flex-1 resize-none border-0 bg-transparent py-0.5 text-xs leading-relaxed outline-none"
            style={{ color: 'var(--text-primary)', height: '26px', overflowY: 'hidden' }}
          />
          <button
            type="button"
            disabled={generating || !prompt.trim()}
            onClick={() => onSend()}
            aria-label="Send to agent"
            title="Send (Enter)"
            className="inline-flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded-[5px] transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-35"
            style={{
              backgroundColor: 'var(--accent-ink)',
              color: 'var(--text-inverse)',
            }}
          >
            {generating ? (
              <Loader2 className="h-3 w-3 animate-spin" />
            ) : (
              <ArrowUp className="h-3 w-3" />
            )}
          </button>
        </div>
      </div>
    </aside>
  );
}
