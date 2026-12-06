import React from 'react';
import { isSafeHttpUrl } from '../../utils/youtube.ts';

interface MarkdownContentProps {
  content: string;
  enableDropCap?: boolean;
  onTagClick?: (tag: string) => void;
  /** Opens an in-app post (e.g. tutor citations) instead of a new tab. */
  onPostClick?: (postId: string) => void;
}

/** Extracts a post id from any `/post/<id>` link (absolute or relative). */
function getPostIdFromHref(href: string): string | null {
  try {
    const url = new URL(href, window.location.origin);
    const match = url.pathname.match(/^\/post\/([A-Za-z0-9-]+)\/?$/);
    return match ? match[1] : null;
  } catch {
    return null;
  }
}

function renderInline(
  text: string,
  onTagClick?: (tag: string) => void,
  onPostClick?: (postId: string) => void
): React.ReactNode[] {
  const tokenRegex =
    /(\*\*[^*]+\*\*|\*[^*]+\*|`[^`]+`|\[[^\]]+\]\([^)]+\)|#[a-zA-Z0-9_]{2,32})/g;
  const parts = text.split(tokenRegex);

  return parts.map((part, idx) => {
    if (part.startsWith('**') && part.endsWith('**')) {
      return (
        <strong key={idx} className="font-semibold" style={{ color: 'var(--text-primary)' }}>
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (part.startsWith('*') && part.endsWith('*')) {
      return (
        <em key={idx} className="italic">
          {part.slice(1, -1)}
        </em>
      );
    }
    if (part.startsWith('`') && part.endsWith('`')) {
      return (
        <code
          key={idx}
          className="rounded px-1.5 py-0.5 font-mono text-[0.88em]"
          style={{ backgroundColor: 'var(--bg-muted)', color: 'var(--text-primary)' }}
        >
          {part.slice(1, -1)}
        </code>
      );
    }
    const linkMatch = part.match(/^\[([^\]]+)\]\(([^)]+)\)$/);
    if (linkMatch) {
      const [, label, href] = linkMatch;

      // Tutor citations like [Title](https://.../post/<id>) open in-app
      // (web, desktop, and mobile) rather than in a new browser tab.
      const postId = getPostIdFromHref(href);
      if (postId && onPostClick) {
        return (
          <button
            key={idx}
            type="button"
            onClick={() => onPostClick(postId)}
            className="cursor-pointer text-left font-medium underline decoration-1 underline-offset-4 transition-opacity hover:opacity-75"
            style={{ color: 'var(--accent-brand)' }}
          >
            {label}
          </button>
        );
      }

      if (isSafeHttpUrl(href)) {
        return (
          <a
            key={idx}
            href={href}
            target="_blank"
            rel="noopener noreferrer"
            className="underline decoration-1 underline-offset-4 transition-opacity hover:opacity-75"
            style={{ color: 'var(--accent-brand)' }}
          >
            {label}
          </a>
        );
      }
      return <span key={idx}>{label}</span>;
    }
    if (part.startsWith('#') && part.length > 2) {
      return (
        <button
          key={idx}
          type="button"
          onClick={() => onTagClick?.(part)}
          className="cursor-pointer font-medium transition-opacity hover:underline hover:opacity-80"
          style={{ color: 'var(--accent-brand)' }}
        >
          {part}
        </button>
      );
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

export function MarkdownContent({
  content,
  enableDropCap = false,
  onTagClick,
  onPostClick,
}: MarkdownContentProps) {
  const blocks = content.replace(/\r\n/g, '\n').split(/\n{2,}/);
  const inline = (text: string) => renderInline(text, onTagClick, onPostClick);

  return (
    <div className={enableDropCap ? 'reader-prose space-y-6' : 'space-y-4 text-[15px] leading-relaxed'}>
      {blocks.map((rawBlock, idx) => {
        const block = rawBlock.trim();
        if (!block) return null;

        if (block.startsWith('```')) {
          const code = block.replace(/^```[^\n]*\n?/, '').replace(/\n?```$/, '');
          return (
            <pre
              key={idx}
              className="overflow-x-auto rounded-lg border p-4 font-mono text-xs leading-relaxed"
              style={{
                backgroundColor: 'var(--bg-muted)',
                borderColor: 'var(--border-hairline)',
                color: 'var(--text-primary)',
              }}
            >
              <code>{code}</code>
            </pre>
          );
        }

        if (block.startsWith('### ')) {
          return (
            <h3
              key={idx}
              className="pt-2 font-serif text-xl font-semibold tracking-tight text-balance"
              style={{ color: 'var(--text-primary)' }}
            >
              {inline(block.slice(4))}
            </h3>
          );
        }

        if (block.startsWith('## ')) {
          return (
            <h2
              key={idx}
              className="pt-3 font-serif text-2xl font-semibold tracking-tight text-balance"
              style={{ color: 'var(--text-primary)' }}
            >
              {inline(block.slice(3))}
            </h2>
          );
        }

        if (block.startsWith('# ')) {
          return (
            <h1
              key={idx}
              className="pt-3 font-serif text-3xl font-semibold tracking-tight text-balance"
              style={{ color: 'var(--text-primary)' }}
            >
              {inline(block.slice(2))}
            </h1>
          );
        }

        if (block.startsWith('>')) {
          const quoteText = block
            .split('\n')
            .map((line) => line.replace(/^>\s?/, ''))
            .join(' ');
          return (
            <blockquote
              key={idx}
              className="my-6 border-y py-5 text-center font-serif text-xl italic leading-relaxed"
              style={{
                borderColor: 'var(--border-hairline)',
                color: 'var(--text-primary)',
              }}
            >
              {inline(quoteText)}
            </blockquote>
          );
        }

        const lines = block.split('\n');
        const isUnorderedList = lines.every((l) => /^[-*•]\s+/.test(l.trim()));
        if (isUnorderedList) {
          return (
            <ul key={idx} className="list-disc space-y-2 pl-5" style={{ color: 'var(--text-primary)' }}>
              {lines.map((line, lIdx) => (
                <li key={lIdx}>{inline(line.trim().replace(/^[-*•]\s+/, ''))}</li>
              ))}
            </ul>
          );
        }

        const isOrderedList = lines.every((l) => /^\d+\.\s+/.test(l.trim()));
        if (isOrderedList) {
          return (
            <ol
              key={idx}
              className="list-decimal space-y-2 pl-5"
              style={{ color: 'var(--text-primary)' }}
            >
              {lines.map((line, lIdx) => (
                <li key={lIdx}>{inline(line.trim().replace(/^\d+\.\s+/, ''))}</li>
              ))}
            </ol>
          );
        }

        return (
          <p key={idx} style={{ color: 'var(--text-primary)' }}>
            {inline(lines.join(' '))}
          </p>
        );
      })}
    </div>
  );
}
