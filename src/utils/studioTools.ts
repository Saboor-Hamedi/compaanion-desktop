/**
 * @file src/utils/studioTools.ts
 * Deterministic 5-tool file engine (`read`, `update`, `insert`, `create`, `clear`)
 * for Companion Code Studio's AI agent. Enables surgical edits to user-imported
 * HTML, CSS, and JavaScript files without rewriting scripts from scratch.
 * Modularization rule: keep every source file strictly <= 700 lines.
 */
import type { StudioProjectFiles } from '../types/index.ts';

export type StudioToolFile = keyof StudioProjectFiles;

export type StudioToolOperation =
  | {
      tool: 'read';
      file: StudioToolFile;
      startLine?: number;
      endLine?: number;
    }
  | {
      tool: 'update';
      file: StudioToolFile;
      target: string;
      replacement: string;
    }
  | {
      tool: 'insert';
      file: StudioToolFile;
      position: 'start' | 'end' | 'before' | 'after';
      anchor?: string;
      content: string;
    }
  | {
      tool: 'create';
      file: StudioToolFile;
      content: string;
    }
  | {
      tool: 'clear';
      file: StudioToolFile;
    };

export interface StudioToolExecutionLog {
  tool: StudioToolOperation['tool'];
  file: StudioToolFile;
  ok: boolean;
  detail: string;
}

const FILE_DISPLAY_NAME: Record<StudioToolFile, string> = {
  html: 'index.html',
  css: 'styles.css',
  js: 'script.js',
};

/** Normalizes any filename alias (`index.html`, `styles.css`, `script.js`, etc.) to a StudioToolFile key. */
export function normalizeStudioFileKey(raw: unknown): StudioToolFile | null {
  const s = String(raw || '').trim().toLowerCase();
  if (s === 'html' || s === 'index.html' || s.endsWith('.html')) return 'html';
  if (s === 'css' || s === 'styles.css' || s === 'style.css' || s.endsWith('.css')) return 'css';
  if (s === 'js' || s === 'script.js' || s === 'main.js' || s.endsWith('.js')) return 'js';
  return null;
}

/** Reads a 1-based line slice of a file with line numbers for agent inspection. */
export function readStudioFileLines(
  files: StudioProjectFiles,
  file: StudioToolFile,
  startLine = 1,
  endLine?: number
): string {
  const lines = files[file].split('\n');
  const start = Math.max(1, Math.floor(startLine));
  const end = Math.min(lines.length, endLine ? Math.floor(endLine) : lines.length);
  if (lines.length === 1 && lines[0] === '') return '(empty file)';
  return lines
    .slice(start - 1, end)
    .map((line, idx) => `${start + idx}: ${line}`)
    .join('\n');
}

/**
 * Finds a contiguous line range in `sourceLines` whose trimmed lines match
 * `targetLines` (ignoring leading/trailing whitespace differences per line).
 * Returns the 0-based [startIdx, endIdxExclusive] or null when no unique match exists.
 */
function findTrimmedLineBlock(
  sourceLines: string[],
  targetLines: string[]
): [number, number] | null {
  const cleanTarget = targetLines.map((l) => l.trim());
  while (cleanTarget.length > 0 && cleanTarget[0] === '') cleanTarget.shift();
  while (cleanTarget.length > 0 && cleanTarget[cleanTarget.length - 1] === '') cleanTarget.pop();
  if (cleanTarget.length === 0) return null;

  for (let i = 0; i <= sourceLines.length - cleanTarget.length; i++) {
    let matched = true;
    for (let j = 0; j < cleanTarget.length; j++) {
      if (sourceLines[i + j].trim() !== cleanTarget[j]) {
        matched = false;
        break;
      }
    }
    if (matched) return [i, i + cleanTarget.length];
  }
  return null;
}

/**
 * Performs a surgical replacement inside `source`.
 * 1) Exact match
 * 2) CRLF-normalized match
 * 3) Indentation-tolerant line-trimmed block match (handles 2-space vs 4-space drift)
 */
function applySurgicalUpdate(
  source: string,
  target: string,
  replacement: string
): { next: string; matched: boolean } {
  if (!target) return { next: source, matched: false };
  if (source.includes(target)) {
    return { next: source.replace(target, replacement), matched: true };
  }
  const normSource = source.replace(/\r\n/g, '\n');
  const normTarget = target.replace(/\r\n/g, '\n');
  if (normSource.includes(normTarget)) {
    return { next: normSource.replace(normTarget, replacement), matched: true };
  }
  const sourceLines = normSource.split('\n');
  const targetLines = normTarget.split('\n');
  const block = findTrimmedLineBlock(sourceLines, targetLines);
  if (block) {
    const [start, end] = block;
    const replacementLines = replacement.replace(/\r\n/g, '\n').split('\n');
    const nextLines = [...sourceLines.slice(0, start), ...replacementLines, ...sourceLines.slice(end)];
    return { next: nextLines.join('\n'), matched: true };
  }
  return { next: source, matched: false };
}

/**
 * Performs a targeted insertion (`start`, `end`, `before` anchor, or `after` anchor)
 * while leaving all other lines in the file untouched.
 */
function applySurgicalInsert(
  source: string,
  position: 'start' | 'end' | 'before' | 'after',
  content: string,
  anchor?: string
): { next: string; ok: boolean; detail: string } {
  if (!content) return { next: source, ok: false, detail: 'Empty insert content.' };

  if (position === 'start') {
    const next = source.trim() ? `${content}\n${source}` : content;
    return { next, ok: true, detail: 'Inserted at start of file' };
  }
  if (position === 'end') {
    const next = source.trim() ? `${source}\n${content}` : content;
    return { next, ok: true, detail: 'Appended to end of file' };
  }

  const normSource = source.replace(/\r\n/g, '\n');
  const normAnchor = (anchor || '').replace(/\r\n/g, '\n');
  if (!normAnchor) {
    return { next: source, ok: false, detail: `Missing anchor for "${position}" insert.` };
  }
  const idx = normSource.indexOf(normAnchor);
  if (idx === -1) {
    // Fallback: line-trimmed block match so minor indentation drift never breaks insert
    const sourceLines = normSource.split('\n');
    const block = findTrimmedLineBlock(sourceLines, normAnchor.split('\n'));
    if (!block) {
      return { next: source, ok: false, detail: `Anchor not found for "${position}" insert.` };
    }
    const [start, end] = block;
    const insertLines = content.replace(/\r\n/g, '\n').split('\n');
    const nextLines =
      position === 'before'
        ? [...sourceLines.slice(0, start), ...insertLines, ...sourceLines.slice(start)]
        : [...sourceLines.slice(0, end), ...insertLines, ...sourceLines.slice(end)];
    return {
      next: nextLines.join('\n'),
      ok: true,
      detail: position === 'before' ? 'Inserted before anchor' : 'Inserted after anchor',
    };
  }

  if (position === 'before') {
    const next = `${normSource.slice(0, idx)}${content}\n${normSource.slice(idx)}`;
    return { next, ok: true, detail: 'Inserted before anchor' };
  }
  const afterIdx = idx + normAnchor.length;
  const next = `${normSource.slice(0, afterIdx)}\n${content}${normSource.slice(afterIdx)}`;
  return { next, ok: true, detail: 'Inserted after anchor' };
}

/**
 * Parses and validates raw tool operation objects returned by the AI model.
 */
export function normalizeStudioOperations(rawOps: unknown): StudioToolOperation[] {
  if (!Array.isArray(rawOps)) return [];
  const valid: StudioToolOperation[] = [];
  for (const item of rawOps) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const tool = String(obj.tool || '').trim().toLowerCase();
    const file = normalizeStudioFileKey(obj.file);
    if (!file) continue;

    if (tool === 'read') {
      valid.push({
        tool: 'read',
        file,
        startLine: typeof obj.startLine === 'number' ? obj.startLine : undefined,
        endLine: typeof obj.endLine === 'number' ? obj.endLine : undefined,
      });
    } else if (
      tool === 'update' &&
      typeof obj.target === 'string' &&
      typeof obj.replacement === 'string'
    ) {
      valid.push({
        tool: 'update',
        file,
        target: obj.target,
        replacement: obj.replacement,
      });
    } else if (tool === 'insert' && typeof obj.content === 'string') {
      const pos = String(obj.position || 'end').toLowerCase();
      const position: 'start' | 'end' | 'before' | 'after' =
        pos === 'start' || pos === 'before' || pos === 'after' ? pos : 'end';
      valid.push({
        tool: 'insert',
        file,
        position,
        anchor: typeof obj.anchor === 'string' ? obj.anchor : undefined,
        content: obj.content,
      });
    } else if (tool === 'create' && typeof obj.content === 'string') {
      valid.push({ tool: 'create', file, content: obj.content });
    } else if (tool === 'clear') {
      valid.push({ tool: 'clear', file });
    }
  }
  return valid;
}

/**
 * Applies a sequence of Code Studio tool operations to `currentFiles` without
 * mutating the input object, returning the updated files and a tool execution log.
 */
export function applyStudioToolCalls(
  currentFiles: StudioProjectFiles,
  operations: StudioToolOperation[]
): {
  files: StudioProjectFiles;
  toolLog: StudioToolExecutionLog[];
  appliedCount: number;
} {
  const next: StudioProjectFiles = {
    html: currentFiles.html || '',
    css: currentFiles.css || '',
    js: currentFiles.js || '',
  };
  const toolLog: StudioToolExecutionLog[] = [];
  let appliedCount = 0;

  for (const op of operations) {
    const label = FILE_DISPLAY_NAME[op.file];
    if (op.tool === 'read') {
      const lineCount = next[op.file] ? next[op.file].split('\n').length : 0;
      toolLog.push({
        tool: 'read',
        file: op.file,
        ok: true,
        detail: `read ${label} (${lineCount} lines)`,
      });
    } else if (op.tool === 'create') {
      next[op.file] = op.content.trim();
      appliedCount += 1;
      toolLog.push({
        tool: 'create',
        file: op.file,
        ok: true,
        detail: `create ${label}`,
      });
    } else if (op.tool === 'clear') {
      next[op.file] = '';
      appliedCount += 1;
      toolLog.push({
        tool: 'clear',
        file: op.file,
        ok: true,
        detail: `clear ${label}`,
      });
    } else if (op.tool === 'update') {
      const res = applySurgicalUpdate(next[op.file], op.target, op.replacement);
      if (res.matched) {
        next[op.file] = res.next;
        appliedCount += 1;
        toolLog.push({
          tool: 'update',
          file: op.file,
          ok: true,
          detail: `update ${label}`,
        });
      } else {
        toolLog.push({
          tool: 'update',
          file: op.file,
          ok: false,
          detail: `update ${label} (target not found)`,
        });
      }
    } else if (op.tool === 'insert') {
      const res = applySurgicalInsert(next[op.file], op.position, op.content, op.anchor);
      if (res.ok) {
        next[op.file] = res.next;
        appliedCount += 1;
      }
      toolLog.push({
        tool: 'insert',
        file: op.file,
        ok: res.ok,
        detail: `insert ${label} (${op.position})`,
      });
    }
  }

  return { files: next, toolLog, appliedCount };
}

export interface StudioValidationReport {
  ok: boolean;
  errors: string[];
  warnings: string[];
}

/**
 * Validates a 3-file Code Studio project statically before returning it to the
 * user: checks JS syntax, cross-file DOM ID references, and sandbox-unsafe tags.
 */
export function validateStudioProject(files: StudioProjectFiles): StudioValidationReport {
  const errors: string[] = [];
  const warnings: string[] = [];
  const html = files.html || '';
  const js = files.js || '';

  // 1) JavaScript syntax validation (without executing code)
  if (js.trim()) {
    try {
      // eslint-disable-next-line no-new-func
      new Function(js);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'JavaScript syntax error';
      errors.push(`script.js syntax error: ${msg}`);
    }
  }

  // 2) Cross-file DOM ID consistency & duplicate ID checks
  const htmlIds: string[] = [];
  const htmlIdRe = /\bid\s*=\s*["']([A-Za-z0-9_-]+)["']/gi;
  let idMatch: RegExpExecArray | null;
  while ((idMatch = htmlIdRe.exec(html)) !== null) {
    htmlIds.push(idMatch[1]);
  }
  const seenIds = new Set<string>();
  const dupIds = new Set<string>();
  for (const id of htmlIds) {
    if (seenIds.has(id)) dupIds.add(id);
    seenIds.add(id);
  }
  if (dupIds.size > 0) {
    errors.push(`Duplicate HTML id attribute(s) in index.html: #${Array.from(dupIds).join(', #')}.`);
  }

  if (js.trim()) {
    const referencedIds = new Set<string>();
    const idCallRe =
      /(?:getElementById\(\s*['"]([A-Za-z0-9_-]+)['"]\s*\)|querySelector\(\s*['"]#([A-Za-z0-9_-]+)['"]\s*\))/g;
    let match: RegExpExecArray | null;
    while ((match = idCallRe.exec(js)) !== null) {
      const id = match[1] || match[2];
      if (id) referencedIds.add(id);
    }
    if (referencedIds.size > 0 && !html.trim()) {
      errors.push(
        `index.html is empty, but script.js queries #${Array.from(referencedIds).join(', #')}.`
      );
    } else if (referencedIds.size > 0) {
      const missingIds: string[] = [];
      for (const id of referencedIds) {
        const inHtml = seenIds.has(id);
        const createdInJs =
          new RegExp(`\\.id\\s*=\\s*["'\`]${id}["'\`]`).test(js) ||
          new RegExp(`id=["']${id}["']`).test(js);
        if (!inHtml && !createdInJs) {
          missingIds.push(id);
        }
      }
      if (missingIds.length > 0) {
        errors.push(
          `DOM ID mismatch: script.js queries #${missingIds.join(', #')} which is missing from index.html.`
        );
      }
    }
  }

  // 3) Check CSS brace balance (ignoring comments and quoted strings)
  const css = files.css || '';
  if (css.trim()) {
    const strippedCss = css
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'/g, '');
    let depth = 0;
    for (const ch of strippedCss) {
      if (ch === '{') depth += 1;
      else if (ch === '}') depth -= 1;
      if (depth < 0) break;
    }
    if (depth !== 0) {
      errors.push('styles.css has unbalanced curly braces ({ / }).');
    }
  }

  // 4) Check for external CDN scripts/links that fail offline or inside sandboxed iframes
  if (/<script[^>]+src\s*=\s*["']https?:\/\//i.test(html)) {
    warnings.push('index.html loads an external <script src="https://..."> CDN which may fail offline.');
  }
  if (/<(?:script[^>]+src|link[^>]+href)\s*=\s*["'](?:\.\/)?(?:script\.js|styles?\.css)["']/i.test(html)) {
    warnings.push(
      'index.html references script.js or styles.css via external tag; Code Studio injects them automatically.'
    );
  }

  return { ok: errors.length === 0, errors, warnings };
}

/**
 * Builds a concise structural symbol map of all 3 default workspace files
 * (`index.html`, `styles.css`, `script.js`) so the AI agent immediately knows
 * existing DOM IDs, CSS variables, and JS functions before editing.
 */
export function summarizeStudioArchitecture(files: StudioProjectFiles): string {
  const html = files.html.trim();
  const css = files.css.trim();
  const js = files.js.trim();

  const htmlIds = Array.from(
    new Set(Array.from(html.matchAll(/\bid\s*=\s*["']([A-Za-z0-9_-]+)["']/gi), (m) => `#${m[1]}`))
  ).slice(0, 20);
  const hasCanvas = /<canvas[\s>]/i.test(html);

  const cssVars = Array.from(
    new Set(Array.from(css.matchAll(/(--[A-Za-z0-9_-]+)\s*:/g), (m) => m[1]))
  ).slice(0, 14);

  const jsSymbols = Array.from(
    new Set([
      ...Array.from(js.matchAll(/\bfunction\s+([A-Za-z_$][A-Za-z0-9_$]*)\s*\(/g), (m) => `${m[1]}()`),
      ...Array.from(js.matchAll(/\bclass\s+([A-Za-z_$][A-Za-z0-9_$]*)/g), (m) => `class ${m[1]}`),
    ])
  ).slice(0, 20);

  const htmlLine = html
    ? `- index.html ("html"): ${html.split('\n').length} lines${hasCanvas ? ', contains <canvas>' : ''}${htmlIds.length ? `, IDs: ${htmlIds.join(', ')}` : ''}`
    : '- index.html ("html"): empty';
  const cssLine = css
    ? `- styles.css ("css"): ${css.split('\n').length} lines${cssVars.length ? `, vars: ${cssVars.join(', ')}` : ''}`
    : '- styles.css ("css"): empty';
  const jsLine = js
    ? `- script.js ("js"): ${js.split('\n').length} lines${jsSymbols.length ? `, symbols: ${jsSymbols.join(', ')}` : ''}`
    : '- script.js ("js"): empty';

  return [htmlLine, cssLine, jsLine].join('\n');
}

/**
 * Searches across one or all 3 Code Studio files for a case-insensitive substring
 * and returns matching 1-based line numbers and trimmed snippets.
 */
export function searchStudioCode(
  files: StudioProjectFiles,
  query: string,
  file?: StudioToolFile
): Array<{ file: string; line: number; text: string }> {
  const needle = query.trim().toLowerCase();
  if (!needle) return [];
  const targets: StudioToolFile[] = file ? [file] : ['html', 'css', 'js'];
  const hits: Array<{ file: string; line: number; text: string }> = [];

  for (const key of targets) {
    const lines = (files[key] || '').split('\n');
    for (let i = 0; i < lines.length; i++) {
      if (lines[i].toLowerCase().includes(needle)) {
        hits.push({ file: FILE_DISPLAY_NAME[key], line: i + 1, text: lines[i].trim().slice(0, 140) });
        if (hits.length >= 30) return hits;
      }
    }
  }
  return hits;
}
