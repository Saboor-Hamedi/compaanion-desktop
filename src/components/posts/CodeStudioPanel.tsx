/**
 * @file src/components/posts/CodeStudioPanel.tsx
 * Desktop IDE workbench for Companion Code Studio: pairs a collapsible left
 * Agent conversation rail (`StudioAgentPane`) with a clipped, overflow-safe
 * Code + Live Preview split workspace (`CodeEditorPane` + `LivePreviewPane`).
 * Modularization rule: keep every source file strictly <= 700 lines.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle } from 'lucide-react';
import { api } from '../../services/api.ts';
import type { ProductType, StudioProjectFiles } from '../../types/index.ts';
import {
  compileProjectToHtml,
  extractProjectFromHtml,
  hasStudioCode,
  STARTER_TEMPLATES,
  type StudioFileKey,
} from '../../utils/codeCompiler.ts';
import { AgentRailPane, type AgentRailMessage } from './studio/AgentRailPane.tsx';
import { CodeEditorPane } from './studio/CodeEditorPane.tsx';
import { LivePreviewPane, type StudioConsoleEntry } from './studio/LivePreviewPane.tsx';

type WorkbenchLayout = 'split' | 'code' | 'preview';

const CODE_SUGGESTIONS = [
  'Build a clean neon Pong game with score & AI paddle',
  'Create an interactive flashcard study deck with flip animation',
  'Build a minimalist Pomodoro timer with sound alert',
];

export interface CodeStudioPanelProps {
  title: string;
  postBody?: string;
  productType: ProductType;
  files: StudioProjectFiles;
  canUseAi: boolean;
  onChangeFiles: (next: StudioProjectFiles) => void;
  onSuggestTitle?: (suggestedTitle: string) => void;
  onCaptureCover: (dataUrl: string, auto: boolean) => void;
  onNotify: (title: string, message: string, variant?: 'success' | 'error' | 'info') => void;
}

/**
 * Full-height, overflow-safe Code Studio workbench combining the Agent thread,
 * syntax-highlighted 3-file editor, and sandboxed Blob live preview.
 */
export function CodeStudioPanel({
  title,
  postBody,
  productType,
  files,
  canUseAi,
  onChangeFiles,
  onSuggestTitle,
  onCaptureCover,
  onNotify,
}: CodeStudioPanelProps) {
  const [agentOpen, setAgentOpen] = useState(canUseAi);
  const [agentWidth, setAgentWidth] = useState(280);
  const [layout, setLayout] = useState<WorkbenchLayout>('split');
  const [editorRatio, setEditorRatio] = useState(50);
  const [resizingMode, setResizingMode] = useState<'agent' | 'split' | null>(null);
  const [activeFile, setActiveFile] = useState<StudioFileKey>('html');
  const [previewBlobUrl, setPreviewBlobUrl] = useState<string>('');
  const [runNonce, setRunNonce] = useState(0);
  const [dirtySinceRun, setDirtySinceRun] = useState(false);
  const [viewport, setViewport] = useState<'desktop' | 'mobile'>('desktop');
  const [fullscreenPlay, setFullscreenPlay] = useState(false);
  const [consoleOpen, setConsoleOpen] = useState(false);
  const [consoleEntries, setConsoleEntries] = useState<StudioConsoleEntry[]>([]);
  const [dragOver, setDragOver] = useState(false);

  const [aiPrompt, setAiPrompt] = useState('');
  const [aiGenerating, setAiGenerating] = useState(false);
  const [aiStepLabel, setAiStepLabel] = useState('');
  const [messages, setMessages] = useState<AgentRailMessage[]>([]);
  const [undoSnapshot, setUndoSnapshot] = useState<StudioProjectFiles | null>(null);

  const frameRef = useRef<HTMLIFrameElement | null>(null);
  const fullscreenFrameRef = useRef<HTMLIFrameElement | null>(null);
  const splitContainerRef = useRef<HTMLDivElement | null>(null);
  const blobUrlRef = useRef<string>('');
  const nextLogIdRef = useRef(1);

  /** Handles smooth drag-to-resize for both the right-side Agent rail and Editor/Preview split. */
  useEffect(() => {
    if (!resizingMode) return;
    const onMove = (e: PointerEvent) => {
      if (resizingMode === 'agent') {
        const clamped = Math.max(220, Math.min(480, window.innerWidth - e.clientX));
        setAgentWidth(clamped);
      } else if (resizingMode === 'split' && splitContainerRef.current) {
        const rect = splitContainerRef.current.getBoundingClientRect();
        if (rect.width > 0) {
          const pct = ((e.clientX - rect.left) / rect.width) * 100;
          setEditorRatio(Math.max(20, Math.min(80, pct)));
        }
      }
    };
    const onUp = () => setResizingMode(null);
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
  }, [resizingMode]);

  const hasCode = useMemo(() => hasStudioCode(files), [files]);
  const errorEntries = useMemo(
    () => consoleEntries.filter((e) => e.level === 'error'),
    [consoleEntries]
  );

  /** Revokes any previous Blob URL and creates a fresh Blob preview document. */
  const replacePreviewBlob = useCallback((htmlDoc: string) => {
    if (blobUrlRef.current) {
      URL.revokeObjectURL(blobUrlRef.current);
      blobUrlRef.current = '';
    }
    if (!htmlDoc) {
      setPreviewBlobUrl('');
      return;
    }
    const nextUrl = URL.createObjectURL(new Blob([htmlDoc], { type: 'text/html;charset=utf-8' }));
    blobUrlRef.current = nextUrl;
    setPreviewBlobUrl(nextUrl);
  }, []);

  useEffect(() => {
    return () => {
      if (blobUrlRef.current) {
        URL.revokeObjectURL(blobUrlRef.current);
        blobUrlRef.current = '';
      }
    };
  }, []);

  /** Compiles all 3 files into a Blob HTML5 document and launches live preview. */
  const handleRunPreview = useCallback(
    (overrideFiles?: StudioProjectFiles) => {
      const targetFiles = overrideFiles || files;
      if (!hasStudioCode(targetFiles)) {
        replacePreviewBlob('');
        setDirtySinceRun(false);
        return;
      }
      const doc = compileProjectToHtml(targetFiles, {
        title: title || 'Companion Interactive',
        withConsoleBridge: true,
        withCaptureScript: true,
      });
      setConsoleEntries([]);
      replacePreviewBlob(doc);
      setRunNonce((n) => n + 1);
      setDirtySinceRun(false);
    },
    [files, replacePreviewBlob, title]
  );

  /** Listens for console logs and canvas snapshot responses from the preview iframe. */
  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      const activeWin = fullscreenPlay
        ? fullscreenFrameRef.current?.contentWindow
        : frameRef.current?.contentWindow;
      if (!activeWin || event.source !== activeWin) return;
      const msg = event.data as {
        type?: string;
        level?: string;
        message?: string;
        dataUrl?: string;
      } | null;
      if (!msg?.type) return;

      if (msg.type === 'companion:studio-console' && typeof msg.message === 'string') {
        const level: StudioConsoleEntry['level'] =
          msg.level === 'error' || msg.level === 'warn' ? msg.level : 'log';
        setConsoleEntries((prev) => [
          ...prev.slice(-49),
          { id: nextLogIdRef.current++, level, message: msg.message || '' },
        ]);
        if (level === 'error') setConsoleOpen(true);
      } else if (msg.type === 'companion:canvas-captured' && typeof msg.dataUrl === 'string') {
        onCaptureCover(msg.dataUrl, false);
      } else if (msg.type === 'companion:canvas-auto' && typeof msg.dataUrl === 'string') {
        onCaptureCover(msg.dataUrl, true);
      } else if (msg.type === 'companion:canvas-error') {
        onNotify(
          'Thumbnail capture blocked',
          'External images restrict snapshot export. Upload a cover image in Write instead.',
          'info'
        );
      }
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [fullscreenPlay, onCaptureCover, onNotify]);

  /** Closes fullscreen live play on Escape. */
  useEffect(() => {
    if (!fullscreenPlay) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setFullscreenPlay(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [fullscreenPlay]);

  /** Imports dropped or selected .html, .css, and .js files into their matching tabs. */
  const importFilesList = useCallback(
    async (fileList: FileList | File[]) => {
      const arr = Array.from(fileList);
      if (arr.length === 0) return;

      const next: StudioProjectFiles = { ...files };
      const importedLabels: string[] = [];

      for (const file of arr) {
        if (file.size > 2 * 1024 * 1024) {
          onNotify('File skipped', `${file.name} exceeds 2 MB limit.`, 'error');
          continue;
        }
        const text = await file.text();
        const lower = file.name.toLowerCase();
        if (lower.endsWith('.css')) {
          next.css = text;
          importedLabels.push('styles.css');
        } else if (lower.endsWith('.js') || lower.endsWith('.mjs')) {
          next.js = text;
          importedLabels.push('script.js');
        } else if (lower.endsWith('.html') || lower.endsWith('.htm')) {
          if (arr.length === 1 && (/<style[\s>]/i.test(text) || /<script[\s>]/i.test(text))) {
            const extracted = extractProjectFromHtml(text);
            next.html = extracted.html;
            if (extracted.css && !next.css.trim()) next.css = extracted.css;
            if (extracted.js && !next.js.trim()) next.js = extracted.js;
          } else {
            next.html = text;
          }
          importedLabels.push('index.html');
        }
      }

      if (importedLabels.length > 0) {
        onChangeFiles(next);
        handleRunPreview(next);
        onNotify('Files imported', `Loaded ${importedLabels.join(', ')}.`, 'success');
      } else {
        onNotify('Unsupported file', 'Drop or select .html, .css, or .js files.', 'info');
      }
    },
    [files, handleRunPreview, onChangeFiles, onNotify]
  );

  /** Loads a built-in starter template and runs it immediately. */
  const handleLoadStarter = (kind: 'game' | 'website') => {
    const starter = STARTER_TEMPLATES[kind].files;
    onChangeFiles({ ...starter });
    handleRunPreview(starter);
  };

  /** Streams a prompt to the Vercel AI SDK Code Agent and applies live tool edits in real time. */
  const handleAiSend = async (overridePrompt?: string) => {
    const promptText = (overridePrompt ?? aiPrompt).trim();
    if (!promptText || aiGenerating) return;

    setAiPrompt('');
    setAiGenerating(true);
    setAiStepLabel('Thinking…');

    const assistantId = `a-${Date.now()}`;
    setMessages((prev) => [
      ...prev.map((m) => ({ ...m, canRevert: false })),
      { id: `u-${Date.now()}`, role: 'user', text: promptText },
      { id: assistantId, role: 'assistant', text: '', tools: [] },
    ]);

    const previousFiles: StudioProjectFiles = { ...files };
    const working: StudioProjectFiles = { ...previousFiles };
    const liveTools: string[] = [];
    let streamedText = '';
    let streamedReasoning = '';
    let anyChanged = false;

    const historyPayload = messages
      .filter((m) => !m.error && m.text.trim())
      .slice(-10)
      .map((m) => ({ role: m.role, content: m.text }));

    const updateAssistantMsg = (patch: Partial<AgentRailMessage>) => {
      setMessages((prev) => prev.map((m) => (m.id === assistantId ? { ...m, ...patch } : m)));
    };

    try {
      const result = await api.aiStreamCode(
        {
          prompt: promptText,
          productType,
          activeFile,
          currentFiles: hasCode ? files : undefined,
          runtimeErrors: errorEntries.map((e) => e.message),
          history: historyPayload,
          postContext:
            title.trim() || postBody?.trim()
              ? { title: title.trim(), content: (postBody || '').slice(0, 2000) }
              : undefined,
        },
        (ev) => {
          if (ev.type === 'status' && ev.label) {
            setAiStepLabel(ev.label);
          } else if (ev.type === 'reasoning_delta' && ev.delta) {
            streamedReasoning += ev.delta;
            updateAssistantMsg({ reasoning: streamedReasoning });
          } else if (ev.type === 'text_delta' && ev.delta) {
            streamedText += ev.delta;
            updateAssistantMsg({ text: streamedText });
          } else if (ev.type === 'tool_start' && ev.label) {
            setAiStepLabel(ev.label);
            if (ev.file) setActiveFile(ev.file);
          } else if (ev.type === 'file_update' && ev.file && typeof ev.content === 'string') {
            anyChanged = true;
            working[ev.file] = ev.content;
            setActiveFile(ev.file);
            onChangeFiles({ ...working });
            if (ev.detail) {
              liveTools.push(ev.detail);
              updateAssistantMsg({ tools: [...liveTools] });
            }
          } else if (ev.type === 'tool_done' && ev.detail) {
            liveTools.push(ev.detail);
            updateAssistantMsg({ tools: [...liveTools] });
          }
        }
      );

      // Ensure final synced state matches the server's final result
      const finalFiles: StudioProjectFiles = {
        html: result.html,
        css: result.css,
        js: result.js,
      };
      const changed =
        anyChanged ||
        result.changed ||
        finalFiles.html !== previousFiles.html ||
        finalFiles.css !== previousFiles.css ||
        finalFiles.js !== previousFiles.js;

      if (changed) {
        onChangeFiles(finalFiles);
        setUndoSnapshot(previousFiles);
        setAiStepLabel('Compiling preview…');
        if (result.title && onSuggestTitle) onSuggestTitle(result.title);
        handleRunPreview(finalFiles);
      }

      const finalTools =
        liveTools.length > 0
          ? [...liveTools]
          : Array.isArray(result.toolLog)
          ? result.toolLog.map((t) => t.detail)
          : [];
      updateAssistantMsg({
        text: result.summary || streamedText || (changed ? 'Updated your Code Studio files.' : ''),
        tools: finalTools,
        badge: changed ? 'Verified' : 'Replied',
        canRevert: changed,
      });
    } catch (err) {
      const errText = err instanceof Error ? err.message : 'Unable to reach AI Code Agent.';
      updateAssistantMsg({ text: errText, error: true, canRevert: false });
    } finally {
      setAiGenerating(false);
      setAiStepLabel('');
    }
  };

  /** Reverts the last AI edit back to the user's previous files. */
  const handleRevert = () => {
    if (!undoSnapshot) return;
    onChangeFiles(undoSnapshot);
    handleRunPreview(undoSnapshot);
    setUndoSnapshot(null);
    setMessages((prev) => prev.map((m) => ({ ...m, canRevert: false })));
    onNotify('Reverted', 'Restored your previous code.', 'info');
  };

  /** Requests a cover thumbnail snapshot from the currently running preview iframe. */
  const handleTriggerCapture = () => {
    const targetWin = fullscreenPlay
      ? fullscreenFrameRef.current?.contentWindow
      : frameRef.current?.contentWindow;
    if (!targetWin) {
      onNotify('Run preview first', 'Click Run Preview before capturing a snapshot.', 'info');
      return;
    }
    targetWin.postMessage({ type: 'companion:capture-canvas' }, '*');
  };

  return (
    <div
      className="flex h-full min-h-0 flex-1 overflow-hidden"
      onDragOver={(e) => {
        e.preventDefault();
        setDragOver(true);
      }}
      onDragLeave={() => setDragOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDragOver(false);
        if (e.dataTransfer.files?.length) void importFilesList(e.dataTransfer.files);
      }}
    >
      {/* Main Left Zone: Editor + Preview — aligned 1:1 on a single h-9 top header line */}
      <div ref={splitContainerRef} className="flex min-h-0 min-w-0 flex-1 overflow-hidden">
        {layout !== 'preview' && (
          <div
            className="flex min-h-0 min-w-0 flex-col overflow-hidden"
            style={
              layout === 'split'
                ? { width: `${editorRatio}%`, flexShrink: 0 }
                : { flex: 1 }
            }
          >
            <CodeEditorPane
              files={files}
              activeFile={activeFile}
              hasCode={hasCode}
              dragOver={dragOver}
              onSelectFile={setActiveFile}
              onChangeActiveCode={(value) => {
                onChangeFiles({ ...files, [activeFile]: value });
                if (previewBlobUrl) setDirtySinceRun(true);
              }}
              onImportFiles={(list) => void importFilesList(list)}
              onLoadStarter={handleLoadStarter}
              onClearAll={() => {
                onChangeFiles({ html: '', css: '', js: '' });
                replacePreviewBlob('');
                setConsoleEntries([]);
                setDirtySinceRun(false);
              }}
              onRunShortcut={() => handleRunPreview()}
              onClose={layout === 'split' ? () => setLayout('preview') : undefined}
              onReopenPreview={layout === 'code' ? () => setLayout('split') : undefined}
              onReopenAgent={
                canUseAi && !agentOpen && layout === 'code' ? () => setAgentOpen(true) : undefined
              }
            />
          </div>
        )}

        {layout === 'split' && (
          <div
            role="separator"
            aria-orientation="vertical"
            aria-label="Resize editor and preview"
            onPointerDown={() => setResizingMode('split')}
            className="w-1 shrink-0 cursor-col-resize border-r transition-colors hover:bg-[var(--accent-brand)]/40"
            style={{ borderColor: 'var(--border-hairline)' }}
          />
        )}

        {layout !== 'code' && (
          <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
            <LivePreviewPane
              title={title}
              hasCode={hasCode}
              previewUrl={previewBlobUrl}
              runNonce={runNonce}
              dirtySinceRun={dirtySinceRun}
              viewport={viewport}
              fullscreenPlay={fullscreenPlay}
              consoleOpen={consoleOpen}
              consoleEntries={consoleEntries}
              errorCount={errorEntries.length}
              frameRef={frameRef}
              fullscreenFrameRef={fullscreenFrameRef}
              onRunPreview={() => handleRunPreview()}
              onRestart={() => setRunNonce((n) => n + 1)}
              onChangeViewport={setViewport}
              onToggleFullscreen={setFullscreenPlay}
              onToggleConsole={() => setConsoleOpen((v) => !v)}
              onClearConsole={() => setConsoleEntries([])}
              onCaptureCover={handleTriggerCapture}
              onClose={layout === 'split' ? () => setLayout('code') : undefined}
              onReopenCode={layout === 'preview' ? () => setLayout('split') : undefined}
              onReopenAgent={canUseAi && !agentOpen ? () => setAgentOpen(true) : undefined}
              isResizing={resizingMode !== null}
            />
          </div>
        )}
      </div>

      {/* Right Zone: Shared Collapsible & Resizable Agent Rail */}
      {canUseAi && agentOpen && (
        <>
          <div
            role="separator"
            aria-orientation="vertical"
            aria-label="Resize agent panel"
            onPointerDown={() => setResizingMode('agent')}
            className="w-1 shrink-0 cursor-col-resize transition-colors hover:bg-[var(--accent-brand)]/40"
          />
          <AgentRailPane
            title="Agent"
            widthPx={agentWidth}
            messages={messages}
            prompt={aiPrompt}
            placeholder={hasCode ? 'Ask to edit, insert, or clear code…' : 'Describe a game or website…'}
            emptyHeading={hasCode ? 'Ready to edit your code' : 'What would you like to build?'}
            emptySubtitle={
              hasCode
                ? 'Uses surgical read/update/insert/clear tools while preserving your existing script.'
                : 'Describe a game, lesson, or website — or drop .html, .css, and .js files into the editor.'
            }
            suggestions={hasCode ? [] : CODE_SUGGESTIONS}
            generating={aiGenerating}
            stepLabel={aiStepLabel}
            footerTop={
              errorEntries.length > 0 ? (
                <button
                  type="button"
                  disabled={aiGenerating}
                  onClick={() => void handleAiSend('Fix the runtime console errors in this project.')}
                  className="flex w-full cursor-pointer items-center justify-between rounded-[6px] px-2.5 py-1.5 text-[11px] font-medium transition-opacity hover:opacity-85 disabled:opacity-50"
                  style={{
                    backgroundColor: 'var(--tint-amber-bg)',
                    color: 'var(--tint-amber-fg)',
                  }}
                >
                  <span className="inline-flex items-center gap-1.5">
                    <AlertTriangle className="h-3 w-3" />
                    <span>
                      {errorEntries.length} console error{errorEntries.length > 1 ? 's' : ''}
                    </span>
                  </span>
                  <span className="font-semibold">Fix</span>
                </button>
              ) : undefined
            }
            onChangePrompt={setAiPrompt}
            onSend={(override) => void handleAiSend(override)}
            onRevert={handleRevert}
            onCollapse={() => setAgentOpen(false)}
          />
        </>
      )}
    </div>
  );
}
