/**
 * @file src/components/posts/studio/CodeEditorPane.tsx
 * Clean, zero-dependency syntax-highlighted 3-file code editor (index.html,
 * styles.css, script.js) with flat underline tabs, line numbers, Tab
 * indentation, and drag-and-drop file import.
 * Modularization rule: keep every source file strictly <= 700 lines.
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronDown,
  Eye,
  Gamepad2,
  Globe,
  LayoutTemplate,
  PanelRightOpen,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type { StudioProjectFiles } from '../../../types/index.ts';
import type { StudioFileKey } from '../../../utils/codeCompiler.ts';
import { highlightStudioCode } from '../../../utils/codeHighlight.ts';

const FILE_TABS: Array<{ key: StudioFileKey; label: string; placeholder: string }> = [
  {
    key: 'html',
    label: 'index.html',
    placeholder: '<canvas id="game" width="640" height="360"></canvas>',
  },
  {
    key: 'css',
    label: 'styles.css',
    placeholder: 'body { margin: 0; background: #0b1020; color: #f8fafc; }',
  },
  {
    key: 'js',
    label: 'script.js',
    placeholder: '// Vanilla JavaScript game loop or interactive logic...',
  },
];

export interface CodeEditorPaneProps {
  files: StudioProjectFiles;
  activeFile: StudioFileKey;
  hasCode: boolean;
  dragOver: boolean;
  onSelectFile: (key: StudioFileKey) => void;
  onChangeActiveCode: (value: string) => void;
  onImportFiles: (fileList: FileList) => void;
  onLoadStarter: (kind: 'game' | 'website') => void;
  onClearAll: () => void;
  onRunShortcut: () => void;
  onClose?: () => void;
  onReopenPreview?: () => void;
  onReopenAgent?: () => void;
}

/**
 * Renders the syntax-highlighted 3-file editor pane with quiet hairline chrome.
 */
export function CodeEditorPane({
  files,
  activeFile,
  hasCode,
  dragOver,
  onSelectFile,
  onChangeActiveCode,
  onImportFiles,
  onLoadStarter,
  onClearAll,
  onRunShortcut,
  onClose,
  onReopenPreview,
  onReopenAgent,
}: CodeEditorPaneProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const templatesMenuRef = useRef<HTMLDivElement | null>(null);
  const preRef = useRef<HTMLPreElement | null>(null);
  const gutterRef = useRef<HTMLDivElement | null>(null);
  const [templatesOpen, setTemplatesOpen] = useState(false);

  /** Closes the starter templates dropdown on outside click or Escape. */
  useEffect(() => {
    if (!templatesOpen) return;
    const onPointerDown = (e: PointerEvent) => {
      if (!templatesMenuRef.current?.contains(e.target as Node)) {
        setTemplatesOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setTemplatesOpen(false);
    };
    window.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [templatesOpen]);
  const currentCode = files[activeFile];
  const lineCount = Math.max(1, currentCode.split('\n').length);
  const highlightedHtml = useMemo(
    () => highlightStudioCode(currentCode, activeFile),
    [currentCode, activeFile]
  );

  /** Synchronizes the highlight overlay and line-number gutter with textarea scroll. */
  const handleScrollSync = (e: React.UIEvent<HTMLTextAreaElement>) => {
    const { scrollTop, scrollLeft } = e.currentTarget;
    if (preRef.current) {
      preRef.current.scrollTop = scrollTop;
      preRef.current.scrollLeft = scrollLeft;
    }
    if (gutterRef.current) {
      gutterRef.current.scrollTop = scrollTop;
    }
  };

  /** Handles 2-space Tab indentation and Ctrl/Cmd+Enter quick run. */
  const handleEditorKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Tab') {
      e.preventDefault();
      const target = e.currentTarget;
      const start = target.selectionStart;
      const end = target.selectionEnd;
      const updated = `${target.value.slice(0, start)}  ${target.value.slice(end)}`;
      onChangeActiveCode(updated);
      requestAnimationFrame(() => {
        target.selectionStart = target.selectionEnd = start + 2;
      });
    } else if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
      e.preventDefault();
      onRunShortcut();
    }
  };

  return (
    <div className="relative flex min-h-0 flex-1 flex-col overflow-hidden">
      {/* Quiet Flat File Tab Bar */}
      <div
        className="flex h-9 shrink-0 items-center justify-between border-b px-2"
        style={{
          backgroundColor: 'var(--bg-surface)',
          borderColor: 'var(--border-hairline)',
        }}
      >
        <div className="flex h-full items-stretch gap-0.5">
          {FILE_TABS.map((tab) => {
            const active = activeFile === tab.key;
            const filled = Boolean(files[tab.key].trim());
            return (
              <button
                key={tab.key}
                type="button"
                onClick={() => onSelectFile(tab.key)}
                className="relative inline-flex cursor-pointer items-center gap-1.5 px-2.5 font-mono text-[11px] font-medium transition-colors"
                style={{
                  color: active ? 'var(--text-primary)' : 'var(--text-secondary)',
                }}
              >
                <span>{tab.label}</span>
                {filled && (
                  <span
                    className="h-1 w-1 rounded-full"
                    style={{ backgroundColor: 'var(--accent-brand)' }}
                  />
                )}
                {active && (
                  <span
                    aria-hidden="true"
                    className="absolute inset-x-1.5 bottom-0 h-[1.5px]"
                    style={{ backgroundColor: 'var(--text-primary)' }}
                  />
                )}
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-1">
          <input
            ref={fileInputRef}
            type="file"
            accept=".html,.htm,.css,.js,.mjs,text/html,text/css,text/javascript"
            multiple
            className="hidden"
            onChange={(e) => {
              if (e.target.files?.length) {
                onImportFiles(e.target.files);
                e.target.value = '';
              }
            }}
          />
          <div ref={templatesMenuRef} className="relative">
            <button
              type="button"
              onClick={() => setTemplatesOpen((v) => !v)}
              className="inline-flex h-6 cursor-pointer items-center gap-1 rounded-[5px] px-2 text-[11px] font-medium transition-colors hover:bg-[var(--bg-muted)]"
              style={{
                color: templatesOpen ? 'var(--text-primary)' : 'var(--text-secondary)',
                backgroundColor: templatesOpen ? 'var(--bg-muted)' : 'transparent',
              }}
              title="Load a starter template"
              aria-expanded={templatesOpen}
              aria-haspopup="menu"
            >
              <LayoutTemplate className="h-3 w-3" />
              <span>Templates</span>
              <ChevronDown className="h-2.5 w-2.5 opacity-70" />
            </button>

            {templatesOpen && (
              <div
                role="menu"
                className="absolute right-0 top-full z-30 mt-1.5 w-48 overflow-hidden rounded-[7px] border p-1 shadow-lg"
                style={{
                  backgroundColor: 'var(--bg-surface)',
                  borderColor: 'var(--border-hairline)',
                }}
              >
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setTemplatesOpen(false);
                    onLoadStarter('game');
                  }}
                  className="flex w-full cursor-pointer items-center gap-2 rounded-[5px] px-2.5 py-1.5 text-left text-[11px] transition-colors hover:bg-[var(--bg-muted)]"
                  style={{ color: 'var(--text-primary)' }}
                >
                  <Gamepad2 className="h-3.5 w-3.5 shrink-0" style={{ color: 'var(--text-secondary)' }} />
                  <div className="min-w-0">
                    <div className="font-medium leading-tight">Arcade Game</div>
                    <div className="text-[10px]" style={{ color: 'var(--text-tertiary)' }}>
                      Canvas loop &amp; controls
                    </div>
                  </div>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setTemplatesOpen(false);
                    onLoadStarter('website');
                  }}
                  className="flex w-full cursor-pointer items-center gap-2 rounded-[5px] px-2.5 py-1.5 text-left text-[11px] transition-colors hover:bg-[var(--bg-muted)]"
                  style={{ color: 'var(--text-primary)' }}
                >
                  <Globe className="h-3.5 w-3.5 shrink-0" style={{ color: 'var(--text-secondary)' }} />
                  <div className="min-w-0">
                    <div className="font-medium leading-tight">Interactive Page</div>
                    <div className="text-[10px]" style={{ color: 'var(--text-tertiary)' }}>
                      Clean responsive layout
                    </div>
                  </div>
                </button>
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex h-6 cursor-pointer items-center gap-1 rounded-[5px] px-2 text-[11px] font-medium transition-colors hover:bg-[var(--bg-muted)]"
            style={{ color: 'var(--text-secondary)' }}
            title="Import .html, .css, or .js files (or drag & drop onto editor)"
          >
            <Upload className="h-3 w-3" />
            <span>Import</span>
          </button>
          {hasCode && (
            <button
              type="button"
              onClick={onClearAll}
              className="inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-[5px] transition-colors hover:bg-[var(--bg-muted)]"
              style={{ color: 'var(--text-secondary)' }}
              title="Clear all files"
              aria-label="Clear all files"
            >
              <Trash2 className="h-3 w-3" />
            </button>
          )}
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              className="inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-[5px] transition-colors hover:bg-[var(--bg-muted)]"
              style={{ color: 'var(--text-secondary)' }}
              title="Close code editor"
              aria-label="Close code editor"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
          {onReopenPreview && (
            <button
              type="button"
              onClick={onReopenPreview}
              className="inline-flex h-6 cursor-pointer items-center gap-1 rounded-[5px] px-2 text-[11px] font-medium transition-colors hover:bg-[var(--bg-muted)]"
              style={{ color: 'var(--text-secondary)' }}
              title="Show live preview"
            >
              <Eye className="h-3 w-3" />
              <span>Preview</span>
            </button>
          )}
          {onReopenAgent && (
            <button
              type="button"
              onClick={onReopenAgent}
              className="inline-flex h-6 cursor-pointer items-center gap-1 rounded-[5px] px-2 text-[11px] font-medium transition-colors hover:bg-[var(--bg-muted)]"
              style={{ color: 'var(--text-secondary)' }}
              title="Show AI Agent"
            >
              <PanelRightOpen className="h-3.5 w-3.5" />
              <span>Agent</span>
            </button>
          )}
        </div>
      </div>

      {/* Syntax-Highlighted Monospace Editor + Line Gutter */}
      <div className="relative flex min-h-0 flex-1 overflow-hidden">
        <div
          ref={gutterRef}
          aria-hidden="true"
          className="select-none overflow-hidden border-r px-2.5 pt-[12px] pb-[48px] text-right font-mono text-[11px] leading-[20px]"
          style={{
            minWidth: '2.75rem',
            backgroundColor: 'var(--bg-canvas)',
            borderColor: 'var(--border-hairline)',
            color: 'var(--text-secondary)',
          }}
        >
          {Array.from({ length: lineCount }, (_, idx) => (
            <div key={idx}>{idx + 1}</div>
          ))}
        </div>

        <div
          className="relative min-h-0 flex-1 overflow-hidden"
          style={{ backgroundColor: 'var(--bg-surface)' }}
        >
          <pre
            ref={preRef}
            aria-hidden="true"
            className="studio-code-layer studio-code-pre pointer-events-none absolute inset-0"
            style={{ color: 'var(--text-primary)' }}
            dangerouslySetInnerHTML={{ __html: `${highlightedHtml || ''}\n` }}
          />
          <textarea
            value={currentCode}
            onChange={(e) => onChangeActiveCode(e.target.value)}
            onKeyDown={handleEditorKeyDown}
            onScroll={handleScrollSync}
            spellCheck={false}
            autoCapitalize="off"
            autoCorrect="off"
            wrap="off"
            placeholder={FILE_TABS.find((t) => t.key === activeFile)?.placeholder}
            className="studio-code-layer studio-code-input relative z-10 h-full w-full resize-none overflow-auto bg-transparent outline-none"
          />
        </div>

        {dragOver && (
          <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center bg-black/55 text-xs font-semibold text-white backdrop-blur-xs">
            Drop .html, .css, or .js files to load into Code Studio
          </div>
        )}
      </div>
    </div>
  );
}
