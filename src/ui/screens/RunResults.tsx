import { useEffect, useMemo } from 'react';
import type { Question } from '@/core/schema/question';
import { SENIORITY_INFO } from '@/core/run/balance';
import { itemById } from '@/core/run/data/items';
import { useContent } from '@/store/content';
import { useRun } from '@/store/run';
import { useUi } from '@/store/ui';
import { SessionResults, type ResultEntry } from '../common/SessionResults';
import { useRunScreen } from './Battle';
import { useProgress } from '@/store/progress';
import { ProgressReport } from '../progress/ProgressReport';

/** The end of a run: the verdict, accuracy by topic and the questions to study. */
export function RunResults() {
  const { run, ctx, blocker } = useRunScreen();
  const go = useUi((s) => s.go);
  const studyQuestions = useUi((s) => s.studyQuestions);
  const clear = useRun((s) => s.clear);
  const index = useContent((s) => s.index);
  // Normally recorded the moment the run ends; this catches a run that ended before a reload.
  useEffect(() => {
    if (run && (run.status === 'won' || run.status === 'lost')) {
      void useProgress.getState().finishRun(run);
    }
  }, [run]);

  const entries = useMemo((): ResultEntry[] => {
    if (!run || !ctx) return [];
    const byId = new Map<string, Question>(ctx.pool.map((q) => [q.id, q]));
    return run.results.map((r) => ({
      id: r.questionId,
      topics: r.topics,
      correct: r.correct,
      score: r.score,
      question: byId.get(r.questionId),
    }));
  }, [run, ctx]);

  if (blocker || !run || !ctx) return <div className="screen stack">{blocker}</div>;

  if (run.status !== 'won' && run.status !== 'lost') {
    return (
      <div className="screen stack">
        <p className="muted">This run is still going.</p>
        <button
          className="btn btn--primary"
          onClick={() => go(run.status === 'battle' ? 'battle' : 'map')}
        >
          ↻ Continue the run
        </button>
      </div>
    );
  }

  const won = run.status === 'won';
  const practice = run.config.length === 'practice';
  const cls = index?.classes.find((c) => c.id === run.config.classId);
  const role = `${SENIORITY_INFO[run.config.seniority].offer} ${cls?.name ?? 'Engineer'}`;
  const missed = [
    ...new Map(
      entries.filter((e) => !e.correct && e.question).map((e) => [e.id, e.question!]),
    ).values(),
  ];
  const floors = run.visited.length;
  const topicName = ctx.topicName ?? ((id: string) => id);
  const correct = entries.filter((e) => e.correct).length;

  return (
    <div className="screen stack run-results">
      {won && !practice ? (
        <section className="offer-letter" aria-label="Offer letter">
          <div className="offer-letter__seal" aria-hidden="true">
            📜
          </div>
          <h1 className="screen__title">Offer Letter</h1>
          <p>Dear candidate,</p>
          <p>
            We are delighted to offer you the position of <strong>{role}</strong>. The panel was
            impressed with how you handled the on-site.
          </p>
          <p className="dim small">Signed, The Hiring Committee</p>
        </section>
      ) : won ? (
        <h1 className="screen__title">Encounter cleared</h1>
      ) : (
        <section className="rejection" aria-label="Rejection">
          <h1 className="screen__title">We&apos;ll keep your résumé on file</h1>
          <p className="muted">
            Thank you for your interest in the {role} role. Every question you missed is below: that
            is exactly what to practise before the next one.
          </p>
        </section>
      )}

      <dl className="run-stats">
        <div>
          <dt>Questions</dt>
          <dd>
            {correct} / {entries.length} right
          </dd>
        </div>
        {!practice && (
          <div>
            <dt>Floors</dt>
            <dd>
              {floors} / {run.map.floors.length}
            </dd>
          </div>
        )}
        <div>
          <dt>Best streak</dt>
          <dd>×{run.bestStreak}</dd>
        </div>
        <div>
          <dt>XP</dt>
          <dd>{run.xp}</dd>
        </div>
        <div>
          <dt>Kudos</dt>
          <dd>{run.kudos}</dd>
        </div>
        {run.items.length > 0 && (
          <div>
            <dt>Items</dt>
            <dd>{run.items.map((i) => itemById(i)?.icon ?? '?').join(' ')}</dd>
          </div>
        )}
      </dl>
      <p className="small dim">
        Seed {run.config.seed}: type it in a new run to play the same map again.
      </p>

      <ProgressReport session={run.startedAt} />

      <SessionResults entries={entries} topicName={topicName}>
        {missed.length > 0 && (
          <button
            className="btn btn--primary"
            onClick={() => studyQuestions(missed, run.config.mode)}
          >
            ✎ Practise the {missed.length} missed in Study mode
          </button>
        )}
        <button
          className="btn"
          onClick={() => {
            void clear();
            go('create');
          }}
        >
          ▶ New run
        </button>
        <button className="btn btn--ghost" onClick={() => go('menu')}>
          ⌂ Main menu
        </button>
      </SessionResults>
    </div>
  );
}
