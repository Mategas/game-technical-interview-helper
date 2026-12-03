import { useEffect, useState } from 'react';
import type { ThemedToken } from 'shiki/core';
import { tokenize } from './highlighter';

interface Props {
  code: string;
  language?: string;
  /** When set, lines become clickable (spot-the-bug). Line numbers are 1-based. */
  onLineClick?: (line: number) => void;
  selectedLines?: readonly number[];
  /** Lines to mark after grading. */
  correctLines?: readonly number[];
  wrongLines?: readonly number[];
  caption?: string;
}

export function CodeBlock({
  code,
  language,
  onLineClick,
  selectedLines = [],
  correctLines = [],
  wrongLines = [],
  caption,
}: Props) {
  const source = code.replace(/\n+$/, '');
  const [tokens, setTokens] = useState<ThemedToken[][] | null>(null);

  useEffect(() => {
    let alive = true;
    tokenize(source, language)
      .then((t) => alive && setTokens(t))
      .catch(() => alive && setTokens(null));
    return () => {
      alive = false;
    };
  }, [source, language]);

  const lines = source.split('\n');
  const interactive = Boolean(onLineClick);

  return (
    <figure className={`code ${interactive ? 'code--interactive' : ''}`}>
      <figcaption className="code__header">
        <span>{caption ?? language ?? 'text'}</span>
        {interactive && <span>click the faulty line</span>}
      </figcaption>
      <pre
        className="code__pre"
        role={interactive ? 'listbox' : undefined}
        aria-label={interactive ? 'Code lines: pick the faulty ones' : undefined}
        aria-multiselectable={interactive || undefined}
      >
        {lines.map((text, i) => {
          const n = i + 1;
          const selected = selectedLines.includes(n);
          const cls = [
            'code__line',
            selected ? 'code__line--selected' : '',
            correctLines.includes(n) ? 'code__line--correct' : '',
            wrongLines.includes(n) ? 'code__line--wrong' : '',
          ].join(' ');
          const content = tokens?.[i]
            ? tokens[i]!.map((t, j) => (
                <span key={j} style={{ color: t.color }}>
                  {t.content}
                </span>
              ))
            : text;
          if (!interactive) {
            return (
              <div key={n} className={cls}>
                <span className="code__ln" aria-hidden="true">
                  {n}
                </span>
                <code>{content || ' '}</code>
              </div>
            );
          }
          return (
            <div
              key={n}
              className={cls}
              role="option"
              aria-selected={selected}
              tabIndex={0}
              data-line={n}
              onClick={() => onLineClick?.(n)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  onLineClick?.(n);
                }
              }}
            >
              {/* Named by its content: "Line 3: …" (the number is visible, the word is not). */}
              <span className="code__ln">
                <span className="sr-only">Line </span>
                {n}
                <span className="sr-only">: </span>
              </span>
              <code>{content || ' '}</code>
            </div>
          );
        })}
      </pre>
    </figure>
  );
}
