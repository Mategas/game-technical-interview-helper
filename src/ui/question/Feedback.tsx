import type { LeafQuestion } from '@/core/schema/question';
import type { GradeResult } from '@/core/grading/grade';
import { Markdown } from '../common/Markdown';
import type { AiDetails } from './WrittenAnswer';

export function verdictOf(result: Pick<GradeResult, 'score' | 'correct'>): {
  label: string;
  tone: 'good' | 'warn' | 'bad';
} {
  if (result.correct) return { label: result.score >= 0.999 ? 'Correct' : 'Pass', tone: 'good' };
  if (result.score > 0) return { label: 'Partly right', tone: 'warn' };
  return { label: 'Not quite', tone: 'bad' };
}

/** Shown after every answer: verdict, explanation, an interview-ready phrasing and references. */
export function Feedback({
  question,
  result,
  showModelAnswer = true,
  ai,
  interviewerName,
}: {
  question: LeafQuestion;
  result: GradeResult;
  /** Feedback from the player's AI, when it graded the answer. */
  ai?: AiDetails;
  /** Written answers already showed the model answer during self-grading. */
  showModelAnswer?: boolean;
  /** Who gave the AI feedback (a panel persona). */
  interviewerName?: string;
}) {
  const v = verdictOf(result);
  return (
    <section className={`feedback feedback--${v.tone}`} aria-label="Feedback">
      <header className="feedback__head">
        <strong className="feedback__verdict">
          {v.tone === 'good' ? '✓' : v.tone === 'warn' ? '◐' : '✗'} {v.label}
        </strong>
        <span className="dim small">{Math.round(result.score * 100)}%</span>
        {result.notes.map((n) => (
          <span key={n} className="small muted">
            · {n}
          </span>
        ))}
      </header>
      {ai && (
        <div className="feedback__section">
          <div className="feedback__label">{interviewerName ?? 'Interviewer'}</div>
          <Markdown>{ai.feedback}</Markdown>
        </div>
      )}
      {ai?.betterAnswer && (
        <div className="feedback__section">
          <div className="feedback__label">Your answer, made stronger</div>
          <Markdown className="feedback__model">{ai.betterAnswer}</Markdown>
        </div>
      )}
      <div className="feedback__section">
        <div className="feedback__label">Why</div>
        <Markdown>{question.explanation}</Markdown>
      </div>
      {showModelAnswer && (
        <div className="feedback__section">
          <div className="feedback__label">Say it like this</div>
          <Markdown className="feedback__model">{question.modelAnswer}</Markdown>
        </div>
      )}
      {question.references?.length ? (
        <div className="feedback__section">
          <div className="feedback__label">Read more</div>
          <ul className="feedback__refs">
            {question.references.map((r) => (
              <li key={r.url}>
                <a href={r.url} target="_blank" rel="noopener noreferrer">
                  {r.title} ↗
                </a>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </section>
  );
}
