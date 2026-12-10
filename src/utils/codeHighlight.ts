/**
 * @file src/utils/codeHighlight.ts
 * Ultra-lightweight, zero-dependency syntax highlighter for HTML, CSS, and JS.
 * Escapes all user text before emitting colored <span> tokens so it is safe
 * and instant inside the Code Studio editor overlay.
 * Modularization rule: keep every source file strictly <= 700 lines.
 */
import type { StudioFileKey } from './codeTemplates.ts';

/** Escapes HTML special characters before tokenizing. */
function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

/** Highlights HTML comments, tags, attribute names, and quoted values without touching newlines. */
function highlightHtml(code: string): string {
  const escaped = escapeHtml(code);
  return escaped.replace(
    /(&lt;!--[\s\S]*?--&gt;)|(&lt;\/?[a-zA-Z0-9-]+)|([ \t]+[a-zA-Z0-9_:-]+)(=)("[^"\n]*"|'[^'\n]*')|(\/?&gt;)/g,
    (
      match,
      comment?: string,
      tag?: string,
      attr?: string,
      eq?: string,
      val?: string,
      close?: string
    ) => {
      if (comment) return `<span class="tok-comment">${comment}</span>`;
      if (tag) return `<span class="tok-tag">${tag}</span>`;
      if (attr) {
        return `<span class="tok-attr">${attr}</span>${eq || ''}<span class="tok-str">${val || ''}</span>`;
      }
      if (close) return `<span class="tok-tag">${close}</span>`;
      return match;
    }
  );
}

/** Highlights CSS comments, selectors, properties, hex colors, and numbers/units. */
function highlightCss(code: string): string {
  const escaped = escapeHtml(code);
  return escaped.replace(
    /(\/\*[\s\S]*?\*\/)|("[^"]*"|'[^']*')|([a-zA-Z-]+)(?=\s*:)|(#[0-9a-fA-F]{3,8}\b)|(\b\d+(?:\.\d+)?(?:px|rem|em|vh|vw|%|s|ms|deg)?\b)/g,
    (
      match,
      comment?: string,
      str?: string,
      prop?: string,
      hex?: string,
      num?: string
    ) => {
      if (comment) return `<span class="tok-comment">${comment}</span>`;
      if (str) return `<span class="tok-str">${str}</span>`;
      if (prop) return `<span class="tok-attr">${prop}</span>`;
      if (hex) return `<span class="tok-num">${hex}</span>`;
      if (num) return `<span class="tok-num">${num}</span>`;
      return match;
    }
  );
}

const JS_KEYWORDS = new Set([
  'const', 'let', 'var', 'function', 'return', 'if', 'else', 'for', 'while',
  'switch', 'case', 'break', 'continue', 'new', 'class', 'extends', 'this',
  'true', 'false', 'null', 'undefined', 'async', 'await', 'try', 'catch',
  'finally', 'throw', 'typeof', 'instanceof', 'import', 'export', 'from', 'of', 'in',
]);

/** Highlights JS comments, strings, keywords, numbers, and function calls. */
function highlightJs(code: string): string {
  const escaped = escapeHtml(code);
  return escaped.replace(
    /(\/\/[^\n]*|\/\*[\s\S]*?\*\/)|(`(?:[^`\\]|\\.)*`|"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*')|(\b\d+(?:\.\d+)?\b)|(\b[A-Za-z_$][A-Za-z0-9_$]*\b)(?=\s*\()|(\b[A-Za-z_$][A-Za-z0-9_$]*\b)/g,
    (
      match,
      comment?: string,
      str?: string,
      num?: string,
      fn?: string,
      ident?: string
    ) => {
      if (comment) return `<span class="tok-comment">${comment}</span>`;
      if (str) return `<span class="tok-str">${str}</span>`;
      if (num) return `<span class="tok-num">${num}</span>`;
      if (fn) {
        return JS_KEYWORDS.has(fn)
          ? `<span class="tok-kw">${fn}</span>`
          : `<span class="tok-fn">${fn}</span>`;
      }
      if (ident && JS_KEYWORDS.has(ident)) {
        return `<span class="tok-kw">${ident}</span>`;
      }
      return match;
    }
  );
}

/**
 * Tokenizes HTML, CSS, or JS source code into themed syntax-highlighted HTML.
 */
export function highlightStudioCode(code: string, file: StudioFileKey): string {
  if (!code) return '';
  if (file === 'html') return highlightHtml(code);
  if (file === 'css') return highlightCss(code);
  return highlightJs(code);
}
