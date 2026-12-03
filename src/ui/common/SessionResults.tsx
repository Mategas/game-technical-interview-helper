import { useState } from 'react';
import type { Question } from '@/core/schema/question';
import { studyListMarkdown } from '@/core/question/studyList';
import { summaryLine } from '../import/ImportReview';

/** One answered question, for the results table. */
export interface ResultEntry {
  id: string;
  topics: string[];
  correct: boolean;
  score: number;
  /** The question itself, when known (AI follow-ups aren't kept). */
  question?: Question;
}

/**
 * Score, accuracy by topic and the questions to review, with a Markdown study list to copy.
 * Shared by Study mode and the end of a run.
 */
export function SessionResults({
  entries,
  topicName,
  children,
}: {
  entries: ResultEntry[];
  topicName: (id: string) => string;
  /** Extra buttons, shown next to "Copy study list". */
  children?: React.ReactNode;
}) {
  const [copied, setCopied] = useState<'idle' | 'copied' | 'failed'>('idle');
  const correct = entries.filter((r) => r.correct).length;
  // A question missed twice is listed once.
  const missed = [
    ...new Map(
      entries.filter((r) => !r.correct && r.question).map((r) => [r.id, r.question!]),
    ).values(),
  ];
  const byTopic = new Map<string, { n: number; ok: number }>();
  for (const r of entries) {
    for (const t of r.topics) {
      const e = byTopic.get(t) ?? { n: 0, ok: 0 };
      e.n++;
      if (r.correct) e.ok++;
      byTopic.set(t, e);
    }
  }

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(studyListMarkdown(missed, topicName));
      setCopied('copied');
    } catch {
      setCopied('failed');
    }
  };

  return (
    <div className="stack session-results">
      {entries.length === 0 ? (
        <p className="muted">No questions answered.</p>
      ) : (
        <>
          <p className="study-summary__score">
            <strong>{correct}</strong> / {entries.length} correct
            <span className="dim small">
              {' '}
              · average score{' '}
              {Math.round((entries.reduce((s, r) => s + r.score, 0) / entries.length) * 100)}%
            </span>
          </p>
          <div className="data-table">
            <table>
              <caption className="sr-only">Accuracy by topic</caption>
              <thead>
                <tr>
                  <th>Topic</th>
                  <th>Answered</th>
                  <th>Correct</th>
                </tr>
              </thead>
              <tbody>
                {[...byTopic]
                  .sort((a, b) => a[1].ok / a[1].n - b[1].ok / b[1].n)
                  .map(([t, e]) => (
                    <tr key={t}>
                      <td>{topicName(t)}</td>
                      <td>{e.n}</td>
                      <td className={e.ok / e.n >= 0.6 ? 'good' : 'bad'}>
                        {e.ok} ({Math.round((e.ok / e.n) * 100)}%)
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        </>
      )}

      {missed.length > 0 && (
        <section className="stack">
          <h2 className="h2">To review ({missed.length})</h2>
          <ul className="missed-list">
            {missed.map((q) => (
              <li key={q.id}>
                <span className="badge">{topicName(q.topics[0]!)}</span>{' '}
                {summaryLine(q.prompt, 120)}
              </li>
            ))}
          </ul>
        </section>
      )}

      <div className="row">
        {children}
        {missed.length > 0 && (
          <button className="btn" onClick={() => void copy()}>
            {copied === 'copied'
              ? '✓ Copied'
              : copied === 'failed'
                ? 'Copy failed: clipboard blocked'
                : '⧉ Copy study list (Markdown)'}
          </button>
        )}
      </div>
    </div>
  );
}
