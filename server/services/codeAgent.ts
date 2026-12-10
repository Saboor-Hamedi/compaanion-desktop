/**
 * @file server/services/codeAgent.ts
 * Streaming multi-step Code Studio AI Agent powered by the Vercel AI SDK (`ai` +
 * `@ai-sdk/openai` + `zod`) talking directly to DeepSeek via `.env`.
 * Streams live reasoning, structured execution stages, incremental tool progress,
 * and real-time file edits (`index.html`, `styles.css`, `script.js`), with clean
 * user-facing error handling for missing API keys, exhausted tokens, or bad models.
 * Modularization rule: keep every source file strictly <= 700 lines.
 */
import { createOpenAI } from '@ai-sdk/openai';
import { stepCountIs, streamText, tool } from 'ai';
import { z } from 'zod';
import { getDeepSeekDirectConfig } from '../config/env.ts';
import type { StudioProjectFiles } from '../../src/types/index.ts';
import {
  applyStudioToolCalls,
  readStudioFileLines,
  searchStudioCode,
  summarizeStudioArchitecture,
  validateStudioProject,
  type StudioToolExecutionLog,
  type StudioToolFile,
} from '../../src/utils/studioTools.ts';

const MAX_HISTORY_TURNS = 10;
const MAX_HISTORY_TURN_CHARS = 1600;
const MAX_AGENT_STEPS = 12;

export interface CodeAgentRequest {
  prompt: string;
  productType?: string;
  activeFile?: StudioToolFile;
  currentFiles?: StudioProjectFiles;
  runtimeErrors?: string[];
  history?: Array<{ role: 'user' | 'assistant'; content: string }>;
  postContext?: { title: string; content: string };
}

export interface CodeAgentResult {
  html: string;
  css: string;
  js: string;
  summary: string;
  title?: string;
  changed: boolean;
  toolLog: StudioToolExecutionLog[];
}

export type CodeAgentStreamEvent =
  | { type: 'status'; label: string }
  | { type: 'reasoning_delta'; delta: string }
  | { type: 'text_delta'; delta: string }
  | { type: 'tool_start'; tool: string; file?: StudioToolFile; label: string }
  | {
      type: 'file_update';
      file: StudioToolFile;
      content: string;
      detail: string;
      ok: boolean;
    }
  | { type: 'tool_done'; tool: string; file?: StudioToolFile; ok: boolean; detail: string }
  | { type: 'done'; result: CodeAgentResult }
  | { type: 'error'; message: string };

const FILE_KEY_SCHEMA = z.enum(['html', 'css', 'js']);

const FILE_LABEL: Record<StudioToolFile, string> = {
  html: 'index.html',
  css: 'styles.css',
  js: 'script.js',
};

/** Translates raw API/network/quota exceptions into clean, actionable user messages. */
export function formatFriendlyAiError(err: unknown, modelName?: string): string {
  const raw = err instanceof Error ? err.message : String(err || '');
  const lower = raw.toLowerCase();

  if (lower.includes('deepseek_api_key') || lower.includes('not configured')) {
    return 'No API key configured for Code Studio. Add DEEPSEEK_API_KEY to your .env file and restart the server.';
  }
  if (
    lower.includes('402') ||
    lower.includes('insufficient') ||
    lower.includes('balance') ||
    lower.includes('quota') ||
    lower.includes('credit') ||
    lower.includes('billing')
  ) {
    return 'Your AI account is out of credits or token balance. Top up your DeepSeek API balance and try again.';
  }
  if (
    lower.includes('401') ||
    lower.includes('unauthorized') ||
    lower.includes('invalid api key') ||
    lower.includes('authentication')
  ) {
    return 'Your DeepSeek API key is invalid or expired. Check DEEPSEEK_API_KEY in your .env file.';
  }
  if (lower.includes('429') || lower.includes('rate limit') || lower.includes('too many requests')) {
    return 'AI rate limit reached. Wait a few seconds and send your request again.';
  }
  if (lower.includes('model not exist') || lower.includes('model_not_found') || lower.includes('does not exist')) {
    return `The configured model ("${modelName || 'unknown'}") was rejected by the API. Check DEEPSEEK_MODEL in .env (e.g. deepseek-chat or deepseek-reasoner).`;
  }
  if (lower.includes('context_length') || lower.includes('maximum context') || lower.includes('max_tokens')) {
    return 'This request exceeded the model token limit. Try a shorter prompt or edit one file at a time.';
  }
  if (lower.includes('fetch failed') || lower.includes('econnrefused') || lower.includes('enotfound') || lower.includes('timeout')) {
    return 'Could not reach the DeepSeek API. Check your internet connection and DEEPSEEK_BASE_URL in .env.';
  }
  return raw || 'The AI Code Agent encountered an unexpected error. Please try again.';
}

/** Picks a safe maxOutputTokens cap for the configured DeepSeek model. */
function resolveMaxOutputTokens(model: string): number {
  const envCap = Number(process.env.DEEPSEEK_MAX_TOKENS);
  if (Number.isFinite(envCap) && envCap >= 1024) return Math.min(Math.floor(envCap), 65536);
  const lower = model.toLowerCase();
  if (lower.includes('reasoner') || lower.includes('flash') || lower.includes('v4')) {
    return 32768;
  }
  return 8192;
}

/** Strips redundant external script.js / styles.css tags that 404 inside Blob previews. */
function cleanInjectedHtmlTags(html: string): string {
  return html
    .replace(/<link[^>]+href\s*=\s*["'](?:\.\/)?styles?\.css["'][^>]*>\s*/gi, '')
    .replace(/<script[^>]+src\s*=\s*["'](?:\.\/)?(?:script|main)\.js["'][^>]*>\s*<\/script>\s*/gi, '')
    .trim();
}

/** Normalizes recent conversation history for Vercel AI SDK `messages`. */
function buildAgentMessages(
  params: CodeAgentRequest,
  workspaceSummary: string
): Array<{ role: 'user' | 'assistant'; content: string }> {
  const history = (params.history || [])
    .filter((m) => m && m.content?.trim())
    .slice(-MAX_HISTORY_TURNS)
    .map((m) => ({
      role: m.role,
      content:
        m.content.trim().length <= MAX_HISTORY_TURN_CHARS
          ? m.content.trim()
          : `${m.content.trim().slice(0, MAX_HISTORY_TURN_CHARS - 1)}…`,
    }));

  const contextParts: string[] = [
    `[WORKSPACE SNAPSHOT]\n${workspaceSummary}`,
    params.activeFile ? `Active editor tab: ${FILE_LABEL[params.activeFile]} ("${params.activeFile}")` : '',
    params.productType ? `Project type: ${params.productType}` : '',
    params.postContext && (params.postContext.title || params.postContext.content)
      ? `Post context — Title: "${params.postContext.title || '(untitled)'}" | Notes: ${params.postContext.content.slice(0, 800)}`
      : '',
    Array.isArray(params.runtimeErrors) && params.runtimeErrors.length > 0
      ? `Live preview runtime console errors:\n${params.runtimeErrors.slice(-8).join('\n')}`
      : '',
    `[USER MESSAGE]\n${params.prompt}`,
  ].filter(Boolean);

  return [...history, { role: 'user', content: contextParts.join('\n\n') }];
}

/** Builds the senior coding-agent system prompt with deep 3-file awareness & intent discipline. */
function buildAgentSystemPrompt(): string {
  return [
    'You are the Companion Code Studio AI Agent — a sharp, senior HTML5 game & interactive web engineer.',
    '',
    '1. UNDERSTAND INTENT FIRST (CRITICAL):',
    '- If the user greets you ("hello", "hi", "hey") or makes casual conversation, reply briefly and warmly in plain Markdown. DO NOT call any file tools and DO NOT generate code.',
    '- If the user asks a question about their project or wants ideas/explanations, call `read_file` or `search_code` if needed to inspect their code, then answer clearly without modifying files.',
    '- Whenever the user asks to create, build, edit, fix, add, style, or clear code: keep internal reasoning brief and focused (do NOT overthink), write 1 short planning sentence, and call ONE file tool per step (`index.html` first, then `styles.css`, then `script.js`, then `validate_project`) so every file streams cleanly and never hits output token limits.',
    '',
    '2. DEEP UNDERSTANDING OF THE 3 DEFAULT WORKSPACE FILES:',
    '- Companion Code Studio ALWAYS operates on 3 default files:',
    '  1) `index.html` (tool key `"html"`): semantic body markup (containers, HUD, controls, `<canvas>`). Never add `<link href="styles.css">` or `<script src="script.js">`.',
    '  2) `styles.css` (tool key `"css"`): complete styling, CSS variables, responsive layout, animations, and HUD typography. Injected automatically inside `<head><style>...</style></head>`.',
    '  3) `script.js` (tool key `"js"`): 100% self-contained vanilla ES6+ JavaScript (state, rendering, input, audio, logic). Injected automatically inside `<script>...</script>` at the end of `<body>`.',
    '- Keep a strict contract across all 3 files: every DOM `id` or class queried in `script.js` or styled in `styles.css` MUST match `index.html` exactly.',
    '- NEVER use external CDNs, external fonts, or remote image URLs — everything must run 100% offline inside a sandboxed Blob iframe.',
    '',
    '3. INSPECT BEFORE EDITING EXISTING CODE:',
    '- The `[WORKSPACE SNAPSHOT]` shows each file’s line count, HTML IDs, CSS variables, and JS functions. Whenever files are non-empty and the user requests a change or fix, call `read_file` (or `search_code`) FIRST so you fully understand the existing code before touching it.',
    '- Use surgical `update_file` or `insert_code` edits to preserve working unrelated code. Only use `create_file` to overwrite a whole file when starting from an empty workspace or when the user explicitly asks to start over / rebuild from scratch.',
    '',
    '4. ENGINEERING QUALITY FOR GAMES & INTERACTIVE APPS:',
    '- Layout: `*, *::before, *::after { box-sizing: border-box; }` and `html, body { margin: 0; padding: 0; width: 100%; height: 100%; }`. Games should use `overflow: hidden` and resize `<canvas>` dynamically on `window.resize` with `window.devicePixelRatio`.',
    '- Gameplay: complete state machine (`menu`, `playing`, `gameover`), instant restart, clamped delta-time `requestAnimationFrame` (`const dt = Math.min((now - last) / 1000, 0.05)`), keyboard + pointer/touch controls, and `e.preventDefault()` on Arrow keys and Spacebar.',
    '- Craft: cohesive palette, crisp HUD, tactile feedback/particles, optional Web Audio SFX wrapped in `try/catch`, zero TODO placeholders, zero truncated code.',
    '- Concise, clean code: aim for ~30–70 lines for `index.html`, ~60–120 lines for `styles.css`, and ~140–280 lines for `script.js` — tight, playable, well-structured code without verbose filler comments.',
    '',
    '5. ALWAYS VERIFY & SUMMARIZE IN CLEAN MARKDOWN:',
    '- After creating or editing code, ALWAYS call `validate_project` to check JS syntax, CSS braces, and cross-file DOM IDs. If it reports any error, fix it immediately and re-validate before replying.',
    '- Format your final reply in clean, concise Markdown (short summary + brief bullets referencing `` `index.html` ``, `` `styles.css` ``, or `` `script.js` ``).',
  ].join('\n');
}

/** Formats a human-readable progress label for a tool call. */
function formatToolStartLabel(toolName: string, fileKey?: StudioToolFile): string {
  const fileName = fileKey ? FILE_LABEL[fileKey] : 'workspace';
  switch (toolName) {
    case 'read_file':
      return `Reading ${fileName}…`;
    case 'search_code':
      return `Searching ${fileKey ? fileName : 'workspace'}…`;
    case 'create_file':
      return fileKey ? `Writing ${fileName}…` : 'Writing file…';
    case 'update_file':
      return fileKey ? `Updating ${fileName}…` : 'Updating file…';
    case 'insert_code':
      return fileKey ? `Inserting into ${fileName}…` : 'Inserting code…';
    case 'clear_file':
      return fileKey ? `Clearing ${fileName}…` : 'Clearing file…';
    case 'validate_project':
      return 'Validating syntax & DOM IDs…';
    case 'set_title':
      return 'Setting project title…';
    default:
      return `Running ${toolName}…`;
  }
}

/**
 * Runs the streaming Vercel AI SDK Code Studio Agent, invoking `onEvent` for
 * reasoning chunks, live text tokens, incremental tool progress, and file edits.
 */
export async function streamCodeStudioAgent(
  params: CodeAgentRequest,
  onEvent: (event: CodeAgentStreamEvent) => void
): Promise<CodeAgentResult> {
  const direct = getDeepSeekDirectConfig();
  if (!direct.configured) {
    throw new Error(formatFriendlyAiError('DEEPSEEK_API_KEY not configured'));
  }

  const baseFiles: StudioProjectFiles = {
    html: params.currentFiles?.html || '',
    css: params.currentFiles?.css || '',
    js: params.currentFiles?.js || '',
  };
  let workingFiles: StudioProjectFiles = { ...baseFiles };
  const toolLog: StudioToolExecutionLog[] = [];
  let suggestedTitle: string | undefined;
  let capturedStreamError: unknown = null;

  const provider = createOpenAI({
    apiKey: direct.apiKey,
    baseURL: direct.apiBaseUrl,
  });

  const tools = {
    read_file: tool({
      description: 'Read line-numbered contents of index.html ("html"), styles.css ("css"), or script.js ("js").',
      inputSchema: z.object({
        file: FILE_KEY_SCHEMA,
        startLine: z.number().int().min(1).optional(),
        endLine: z.number().int().min(1).optional(),
      }),
      execute: async ({ file, startLine, endLine }) => {
        const content = readStudioFileLines(workingFiles, file, startLine ?? 1, endLine ?? 1200);
        const lineCount = workingFiles[file].trim() ? workingFiles[file].split('\n').length : 0;
        const detail = `read ${FILE_LABEL[file]} (${lineCount} lines)`;
        toolLog.push({ tool: 'read', file, ok: true, detail });
        onEvent({ type: 'tool_done', tool: 'read', file, ok: true, detail });
        return { file: FILE_LABEL[file], lineCount, content };
      },
    }),

    search_code: tool({
      description: 'Search across index.html, styles.css, and script.js for a symbol, DOM ID, CSS selector, or function name.',
      inputSchema: z.object({
        query: z.string().min(1),
        file: FILE_KEY_SCHEMA.optional(),
      }),
      execute: async ({ query, file }) => {
        const matches = searchStudioCode(workingFiles, query, file);
        const detail = `search "${query.slice(0, 24)}" (${matches.length} hit${matches.length === 1 ? '' : 's'})`;
        toolLog.push({ tool: 'read', file: file || 'js', ok: true, detail });
        onEvent({ type: 'tool_done', tool: 'search_code', file, ok: true, detail });
        return { query, count: matches.length, matches };
      },
    }),

    create_file: tool({
      description: 'Create or completely replace index.html ("html"), styles.css ("css"), or script.js ("js").',
      inputSchema: z.object({
        file: FILE_KEY_SCHEMA,
        content: z.string(),
      }),
      execute: async ({ file, content }) => {
        const cleaned = file === 'html' ? cleanInjectedHtmlTags(content) : content.trim();
        workingFiles = { ...workingFiles, [file]: cleaned };
        const detail = `write ${FILE_LABEL[file]} (${cleaned ? cleaned.split('\n').length : 0} lines)`;
        toolLog.push({ tool: 'create', file, ok: true, detail });
        onEvent({ type: 'file_update', file, content: cleaned, detail, ok: true });
        return { ok: true, file: FILE_LABEL[file], lines: cleaned ? cleaned.split('\n').length : 0 };
      },
    }),

    update_file: tool({
      description: 'Surgically replace an exact snippet inside a file while keeping all other code untouched.',
      inputSchema: z.object({
        file: FILE_KEY_SCHEMA,
        target: z.string().describe('Exact existing snippet copied from the file (no line numbers).'),
        replacement: z.string().describe('New code to replace the target snippet.'),
      }),
      execute: async ({ file, target, replacement }) => {
        const applied = applyStudioToolCalls(workingFiles, [
          { tool: 'update', file, target, replacement },
        ]);
        const entry = applied.toolLog[0];
        if (entry?.ok) {
          const nextContent =
            file === 'html' ? cleanInjectedHtmlTags(applied.files[file]) : applied.files[file];
          workingFiles = { ...workingFiles, [file]: nextContent };
          toolLog.push(entry);
          onEvent({ type: 'file_update', file, content: nextContent, detail: entry.detail, ok: true });
          return { ok: true, detail: entry.detail };
        }
        const failDetail = entry?.detail || `update ${FILE_LABEL[file]} (target not found)`;
        toolLog.push({ tool: 'update', file, ok: false, detail: failDetail });
        onEvent({ type: 'tool_done', tool: 'update', file, ok: false, detail: failDetail });
        const firstLine = target
          .split('\n')
          .map((l) => l.trim())
          .find((l) => l.length >= 3);
        const nearby = firstLine ? searchStudioCode(workingFiles, firstLine.slice(0, 32), file).slice(0, 5) : [];
        return {
          ok: false,
          error: 'Target snippet was not found in the file. Call read_file to inspect exact lines and retry.',
          nearbyMatches: nearby,
        };
      },
    }),

    insert_code: tool({
      description: 'Insert code at the start, end, before an anchor, or after an anchor in a file.',
      inputSchema: z.object({
        file: FILE_KEY_SCHEMA,
        position: z.enum(['start', 'end', 'before', 'after']),
        anchor: z.string().optional(),
        content: z.string(),
      }),
      execute: async ({ file, position, anchor, content }) => {
        const applied = applyStudioToolCalls(workingFiles, [
          { tool: 'insert', file, position, anchor, content },
        ]);
        const entry = applied.toolLog[0];
        if (entry?.ok) {
          const nextContent =
            file === 'html' ? cleanInjectedHtmlTags(applied.files[file]) : applied.files[file];
          workingFiles = { ...workingFiles, [file]: nextContent };
          toolLog.push(entry);
          onEvent({ type: 'file_update', file, content: nextContent, detail: entry.detail, ok: true });
          return { ok: true, detail: entry.detail };
        }
        const failDetail = entry?.detail || `insert ${FILE_LABEL[file]} failed`;
        toolLog.push({ tool: 'insert', file, ok: false, detail: failDetail });
        onEvent({ type: 'tool_done', tool: 'insert', file, ok: false, detail: failDetail });
        return { ok: false, error: failDetail };
      },
    }),

    clear_file: tool({
      description: 'Clear all contents of index.html ("html"), styles.css ("css"), or script.js ("js").',
      inputSchema: z.object({ file: FILE_KEY_SCHEMA }),
      execute: async ({ file }) => {
        workingFiles = { ...workingFiles, [file]: '' };
        const detail = `clear ${FILE_LABEL[file]}`;
        toolLog.push({ tool: 'clear', file, ok: true, detail });
        onEvent({ type: 'file_update', file, content: '', detail, ok: true });
        return { ok: true, detail };
      },
    }),

    validate_project: tool({
      description: 'Run static validation on all 3 files (JS syntax check, cross-file DOM ID check, and CSS brace checks).',
      inputSchema: z.object({}),
      execute: async () => {
        const report = validateStudioProject(workingFiles);
        const detail = report.ok
          ? 'validated project (0 errors)'
          : `validation failed (${report.errors.length} error${report.errors.length > 1 ? 's' : ''})`;
        toolLog.push({ tool: 'read', file: 'js', ok: report.ok, detail });
        onEvent({ type: 'tool_done', tool: 'validate_project', ok: report.ok, detail });
        return report;
      },
    }),

    set_title: tool({
      description: 'Set a concise title for the Code Studio game or interactive project.',
      inputSchema: z.object({ title: z.string().min(1).max(120) }),
      execute: async ({ title }) => {
        suggestedTitle = title.replace(/^["']|["']$/g, '').trim();
        return { ok: true, title: suggestedTitle };
      },
    }),
  };

  onEvent({ type: 'status', label: 'Understanding request…' });

  const stream = streamText({
    model: provider.chat(direct.model),
    system: buildAgentSystemPrompt(),
    messages: buildAgentMessages(params, summarizeStudioArchitecture(baseFiles)),
    tools,
    stopWhen: stepCountIs(MAX_AGENT_STEPS),
    temperature: 0.25,
    maxOutputTokens: resolveMaxOutputTokens(direct.model),
    onError: ({ error }) => {
      capturedStreamError = error;
    },
  });

  let fullText = '';
  let lastFinishReason = '';
  // Track in-flight streaming tool inputs so users see live progress while large files stream
  const pendingTools = new Map<string, { toolName: string; buf: string; file?: StudioToolFile; lastEmitBytes: number }>();

  try {
    for await (const part of stream.fullStream) {
      if (part.type === 'reasoning-delta') {
        const rText = 'text' in part && typeof part.text === 'string' ? part.text : '';
        if (rText) {
          onEvent({ type: 'status', label: 'Reasoning…' });
          onEvent({ type: 'reasoning_delta', delta: rText });
        }
      } else if (part.type === 'text-delta') {
        fullText += part.text;
        onEvent({ type: 'text_delta', delta: part.text });
      } else if (part.type === 'tool-input-start') {
        const label = formatToolStartLabel(part.toolName);
        pendingTools.set(part.id, { toolName: part.toolName, buf: '', lastEmitBytes: 0 });
        onEvent({ type: 'tool_start', tool: part.toolName, label });
      } else if (part.type === 'tool-input-delta') {
        const entry = pendingTools.get(part.id);
        if (entry) {
          entry.buf += part.delta;
          if (!entry.file) {
            const fm = entry.buf.match(/"file"\s*:\s*"(html|css|js)"/);
            if (fm) {
              entry.file = fm[1] as StudioToolFile;
              onEvent({
                type: 'tool_start',
                tool: entry.toolName,
                file: entry.file,
                label: formatToolStartLabel(entry.toolName, entry.file),
              });
            }
          } else if (entry.buf.length - entry.lastEmitBytes >= 600) {
            entry.lastEmitBytes = entry.buf.length;
            const kb = (entry.buf.length / 1024).toFixed(1);
            onEvent({
              type: 'status',
              label: `${formatToolStartLabel(entry.toolName, entry.file).replace('…', '')} (${kb} KB)…`,
            });
          }
        }
      } else if (part.type === 'tool-call') {
        const inputObj =
          part.input && typeof part.input === 'object' ? (part.input as Record<string, unknown>) : {};
        const fileKey =
          inputObj.file === 'html' || inputObj.file === 'css' || inputObj.file === 'js'
            ? (inputObj.file as StudioToolFile)
            : undefined;
        onEvent({
          type: 'tool_start',
          tool: part.toolName,
          file: fileKey,
          label: formatToolStartLabel(part.toolName, fileKey),
        });
      } else if (part.type === 'tool-error') {
        const errDetail = formatFriendlyAiError(part.error, direct.model);
        onEvent({ type: 'tool_done', tool: part.toolName, ok: false, detail: `error: ${errDetail.slice(0, 80)}` });
      } else if (part.type === 'finish') {
        lastFinishReason = String(part.finishReason || '');
      } else if (part.type === 'error') {
        capturedStreamError = part.error;
        throw new Error(formatFriendlyAiError(part.error, direct.model));
      }
    }
  } catch (err) {
    throw new Error(formatFriendlyAiError(err, direct.model));
  }

  if (capturedStreamError && !fullText.trim() && toolLog.length === 0) {
    throw new Error(formatFriendlyAiError(capturedStreamError, direct.model));
  }

  const changed =
    workingFiles.html !== baseFiles.html ||
    workingFiles.css !== baseFiles.css ||
    workingFiles.js !== baseFiles.js;

  const trimmedText = fullText.trim();
  if (!trimmedText && !changed) {
    if (lastFinishReason === 'length') {
      throw new Error(
        'The response hit the model output token limit before finishing. Try a simpler prompt or edit one file at a time.'
      );
    }
    throw new Error(
      `The AI model ("${direct.model}") returned an empty response without writing code. Verify DEEPSEEK_MODEL and your API key/balance in .env, then try again.`
    );
  }

  const finalValidation = changed
    ? validateStudioProject(workingFiles)
    : { ok: true, errors: [], warnings: [] };
  const summary = !finalValidation.ok
    ? `${trimmedText || 'Updated your Code Studio files.'}\n\n> Validation warning: ${finalValidation.errors[0]}`
    : trimmedText || 'Updated your Code Studio files.';

  const result: CodeAgentResult = {
    html: workingFiles.html,
    css: workingFiles.css,
    js: workingFiles.js,
    summary,
    title: suggestedTitle,
    changed,
    toolLog,
  };

  onEvent({ type: 'done', result });
  return result;
}

/** Non-streaming wrapper for callers that expect a single JSON response. */
export async function runCodeStudioAgent(params: CodeAgentRequest): Promise<CodeAgentResult> {
  return streamCodeStudioAgent(params, () => {});
}
