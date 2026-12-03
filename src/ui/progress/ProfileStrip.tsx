import { useState } from 'react';
import type { AnswerMode } from '@/core/grading/grade';
import type { Question } from '@/core/schema/question';
import { levelFor, type LevelInfo } from '@/core/progress/levels';
import { currentStreak, dueCards, dueOn, nextDueDay } from '@/core/progress/progress';
import { daysBetween } from '@/core/progress/srs';
import { loadDueQuestions } from '@/store/progress';
import { useUi } from '@/store/ui';
import { useProgressData } from './hooks';

/** "Lv 4 ▰▰▱ 120 / 250 XP" */
export function LevelBar({ level }: { level: LevelInfo }) {
  const pct = level.span ? (level.into / level.span) * 100 : 0;
  return (
    <span
      className="level-bar"
      title={`${level.into} of ${level.span} XP to level ${level.level + 1}`}
    >
      <span className="level-bar__lv">Lv {level.level}</span>
      <span
        className="meter meter--xp"
        role="meter"
        aria-label="XP to the next level"
        aria-valuemin={0}
        aria-valuemax={level.span}
        aria-valuenow={level.into}
      >
        <span className="meter__fill" style={{ width: `${pct}%` }} />
      </span>
      <span className="small dim">
        {level.into} / {level.span} XP
      </span>
    </span>
  );
}

/** Level, title, daily streak and questions due: shown on the main menu. */
export function ProfileStrip() {
  const { progress, today } = useProgressData();
  const go = useUi((s) => s.go);
  const level = levelFor(progress.xp);
  const streak = currentStreak(progress, today);
  const due = dueCards(progress, today).length;
  if (!progress.totals.answered) return null;
  return (
    <div className="profile-strip" role="group" aria-label="Your profile">
      <LevelBar level={level} />
      <span className="profile-strip__title">{level.title}</span>
      {streak > 0 && (
        <span className="badge badge--warn" title="Days in a row with at least one answer">
          🔥 {streak} day{streak === 1 ? '' : 's'}
        </span>
      )}
      <button
        className={`btn btn--small ${due ? 'btn--primary' : 'btn--ghost'}`}
        onClick={() => go('grimoire')}
      >
        {due ? `✦ ${due} due for review` : '✦ Grimoire'}
      </button>
    </div>
  );
}

/** When the next review comes up, in words. */
export function nextReviewText(day: string | null, today: string, count: number): string {
  if (!day)
    return 'Answer some questions and they will come back here when it is time to review them.';
  const n = daysBetween(today, day);
  const when = n === 1 ? 'tomorrow' : `in ${n} days`;
  return `Nothing due right now. Next review ${when} (${count} question${count === 1 ? '' : 's'}).`;
}

/** "Review N due" button: loads the due questions and starts a study session with them. */
export function ReviewDue({
  mode,
  onStart,
}: {
  mode: AnswerMode;
  /** Starts the session; by default it opens Study mode. */
  onStart?: (questions: Question[], mode: AnswerMode) => void;
}) {
  const { progress, today } = useProgressData();
  const studyQuestions = useUi((s) => s.studyQuestions);
  const [state, setState] = useState<'idle' | 'loading' | 'empty'>('idle');
  const due = dueCards(progress, today).length;

  if (!due) {
    const next = nextDueDay(progress, today);
    return (
      <p className="small muted">
        {nextReviewText(next, today, next ? dueOn(progress, next, today) : 0)}
      </p>
    );
  }
  const start = async () => {
    setState('loading');
    const questions = await loadDueQuestions();
    if (!questions.length) return setState('empty');
    setState('idle');
    (onStart ?? studyQuestions)(questions, mode);
  };
  return (
    <div className="row">
      <button
        className="btn btn--primary"
        disabled={state === 'loading'}
        onClick={() => void start()}
      >
        {state === 'loading' ? 'Loading…' : `▶ Review ${Math.min(due, 20)} due`}
      </button>
      <span className="small muted">
        {due} question{due === 1 ? ' is' : 's are'} due{due > 20 ? ' (20 at a time)' : ''}.
      </span>
      {state === 'empty' && (
        <span className="small warn">
          Those questions are no longer in the bank or your library.
        </span>
      )}
    </div>
  );
}
