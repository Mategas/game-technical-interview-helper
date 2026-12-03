import { useEffect, useMemo, useState } from 'react';
import { useContent } from '@/store/content';
import { useUi } from '@/store/ui';
import { useLibrary } from '@/store/library';
import type { Pack } from '@/core/schema/pack';
import { Glossary } from '../import/ImportReview';
import type { ContentIndex } from '@/core/schema/content';
import {
  QUESTION_TYPES,
  QUESTION_TYPE_LABELS,
  type Question,
  type QuestionType,
} from '@/core/schema/question';
import { ANSWER_MODES, type AnswerMode, type GradeResult } from '@/core/grading/grade';
import { classTopicIds } from '@/core/content/stats';
import { selectQuestions } from '@/core/content/selector';
import { createRng } from '@/core/rng';
import { isSpeechSupported } from '@/core/speech/webSpeech';
import { QuestionRunner } from '../question/QuestionView';
import { verdictOf } from '../question/Feedback';
import { studyListMarkdown } from '@/core/question/studyList';

const ALL = '__all__';
const COUNTS = [5, 10, 20, 0] as const;

interface Settings {
  classId: string;
  topics: string[];
  difficulties: number[];
  types: QuestionType[];
  mode: AnswerMode;
  count: number;
}

interface SessionResult {
  question: Question;
  result: GradeResult;
}

export function StudyMode() {
  const index = useContent((s) => s.index);
  const status = useContent((s) => s.status);
  const error = useContent((s) => s.error);
  const loadIndex = useContent((s) => s.loadIndex);
  const studyPackId = useUi((s) => s.studyPackId);
  const entries = useLibrary((s) => s.entries);
  const loadLibrary = useLibrary((s) => s.load);
  const pack = studyPackId
    ? (entries.find((e) => e.pack.meta.id === studyPackId)?.pack ?? null)
    : null;

  useEffect(() => {
    void loadIndex();
    void loadLibrary();
  }, [loadIndex, loadLibrary]);

  const [session, setSession] = useState<{
    queue: Question[];
    seed: number;
    mode: AnswerMode;
  } | null>(null);
  const [summary, setSummary] = useState<SessionResult[] | null>(null);

  if (!index) {
    return (
      <div className="screen stack">
        <h1 className="screen__title">Study mode</h1>
        {status === 'error' ? (
          <div className="callout callout--bad">
            Couldn&apos;t load the question bank: {error}{' '}
            <button className="btn btn--small" onClick={() => void loadIndex()}>
              Retry
            </button>
          </div>
        ) : (
          <p className="dim">Loading the question bank…</p>
        )}
      </div>
    );
  }

  const topicName = (id: string) =>
    pack?.meta.topics.find((t) => t.id === id)?.name ??
    index.topics.find((t) => t.id === id)?.name ??
    id;

  if (summary) {
    return (
      <Summary
        results={summary}
        topicName={topicName}
        onAgain={(questions) => {
          setSummary(null);
          setSession(session && { ...session, queue: questions, seed: Date.now() >>> 0 });
        }}
        onNew={() => {
          setSummary(null);
          setSession(null);
        }}
      />
    );
  }

  if (session) {
    return (
      <Session
        key={session.seed}
        queue={session.queue}
        seed={session.seed}
        mode={session.mode}
        topicName={topicName}
        onEnd={setSummary}
      />
    );
  }

  return (
    <Setup
      key={pack?.meta.id ?? 'bank'}
      index={index}
      pack={pack}
      onStart={(queue, mode) => setSession({ queue, mode, seed: Date.now() >>> 0 })}
    />
  );
}

// ---------------------------------------------------------------------------
// Setup
// ---------------------------------------------------------------------------

function Setup({
  index,
  pack,
  onStart,
}: {
  index: ContentIndex;
  /** A library pack to study instead of the built-in bank. */
  pack: Pack | null;
  onStart: (queue: Question[], mode: AnswerMode) => void;
}) {
  const go = useUi((s) => s.go);
  const studyPackId = useUi((s) => s.studyPackId);
  const setStudyPack = useUi((s) => s.setStudyPack);
  const entries = useLibrary((s) => s.entries);
  const questionsForTopics = useContent((s) => s.questionsForTopics);
  const speech = useMemo(() => isSpeechSupported(), []);
  const [s, setS] = useState<Settings>(() => ({
    classId: index.classes.some((c) => c.id === 'data-engineer') ? 'data-engineer' : ALL,
    topics: [],
    difficulties: [1, 2, 3, 4, 5],
    types: [...QUESTION_TYPES],
    mode: 'choice',
    count: 10,
  }));
  const [bankPool, setPool] = useState<Question[] | null>(null);
  const pool = pack ? pack.questions : bankPool;

  // Topics on offer for the chosen class (or pack), with their question counts.
  const offered = useMemo(() => {
    if (pack) {
      return pack.meta.topics
        .map((t) => ({
          id: t.id,
          name: t.name,
          count: pack.questions.filter((q) => q.topics.includes(t.id)).length,
        }))
        .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
    }
    const cls = index.classes.find((c) => c.id === s.classId);
    const ids = cls ? classTopicIds(cls, index) : index.topics.map((t) => t.id);
    return ids
      .map((id) => ({
        id,
        name: index.topics.find((t) => t.id === id)?.name ?? id,
        count: index.topicStats[id]?.count ?? 0,
      }))
      .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
  }, [index, s.classId, pack]);

  const withQuestions = useMemo(
    () => offered.filter((t) => t.count > 0).map((t) => t.id),
    [offered],
  );

  // Changing class selects all of its topics that have questions.
  const pickClass = (classId: string) => setS((p) => ({ ...p, classId, topics: [] }));
  const topics = s.topics.length ? s.topics : withQuestions;

  useEffect(() => {
    if (pack) return;
    let alive = true;
    void questionsForTopics(withQuestions).then((qs) => alive && setPool(qs));
    return () => {
      alive = false;
    };
  }, [questionsForTopics, withQuestions, pack]);

  const filtered = useMemo(
    () =>
      (pool ?? []).filter(
        (q) =>
          q.topics.some((t) => topics.includes(t)) &&
          s.difficulties.includes(q.difficulty) &&
          s.types.includes(q.type),
      ),
    [pool, topics, s.difficulties, s.types],
  );

  const toggle = <T,>(list: T[], v: T) =>
    list.includes(v) ? list.filter((x) => x !== v) : [...list, v];

  const start = () => {
    const rng = createRng();
    const weights = Object.fromEntries(topics.map((t) => [t, 1]));
    const count = s.count || filtered.length;
    onStart(selectQuestions(filtered, rng, { topicWeights: weights, count }), s.mode);
  };

  const guilds = index.guilds.filter((g) => g.id !== 'core');

  return (
    <div className="screen stack study-setup">
      <div>
        <h1 className="screen__title">Study mode</h1>
        <p className="muted">
          A quick quiz with no timer and no monsters. Pick what to practise; every answer shows the
          reasoning and an interview-ready way to say it.
        </p>
      </div>

      {entries.length > 0 && (
        <div className="field">
          <label htmlFor="study-source">Questions from</label>
          <select
            id="study-source"
            value={studyPackId ?? ''}
            onChange={(e) => setStudyPack(e.target.value || null)}
          >
            <option value="">The built-in question bank</option>
            <optgroup label="Your library">
              {entries.map((e) => (
                <option key={e.pack.meta.id} value={e.pack.meta.id}>
                  {e.pack.meta.title} ({e.pack.questions.length})
                </option>
              ))}
            </optgroup>
          </select>
        </div>
      )}

      {pack?.meta.glossary?.length ? (
        <details className="callout">
          <summary>
            <strong>Domain primer</strong>{' '}
            <span className="small muted">
              {pack.meta.glossary.length} terms to read before you start
            </span>
          </summary>
          <Glossary glossary={pack.meta.glossary} />
        </details>
      ) : null}

      {!pack && (
        <div className="field">
          <label htmlFor="study-class">Class</label>
          <select id="study-class" value={s.classId} onChange={(e) => pickClass(e.target.value)}>
            <option value={ALL}>All topics</option>
            {guilds.map((g) => (
              <optgroup key={g.id} label={g.name}>
                {index.classes
                  .filter((c) => c.guild === g.id)
                  .map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                      {index.classReadiness[c.id]?.earlyAccess ? ' (early access)' : ''}
                    </option>
                  ))}
              </optgroup>
            ))}
          </select>
        </div>
      )}

      <fieldset className="field">
        <legend>
          Topics{' '}
          <button
            className="btn btn--ghost btn--small"
            onClick={() => setS((p) => ({ ...p, topics: withQuestions }))}
          >
            all
          </button>
        </legend>
        <div className="chips">
          {offered.map((t) => (
            <button
              key={t.id}
              className="chip"
              aria-pressed={topics.includes(t.id)}
              disabled={t.count === 0}
              title={t.count === 0 ? 'No questions yet' : undefined}
              onClick={() => {
                const next = toggle(topics, t.id);
                setS((p) => ({ ...p, topics: next.length ? next : p.topics }));
              }}
            >
              {t.name} <span className="chip__count">{t.count}</span>
            </button>
          ))}
        </div>
      </fieldset>

      <div className="study-setup__row">
        <fieldset className="field">
          <legend>Difficulty</legend>
          <div className="chips">
            {[1, 2, 3, 4, 5].map((d) => (
              <button
                key={d}
                className="chip"
                aria-pressed={s.difficulties.includes(d)}
                onClick={() => setS((p) => ({ ...p, difficulties: toggle(p.difficulties, d) }))}
              >
                {'★'.repeat(d)}
              </button>
            ))}
          </div>
        </fieldset>
        <fieldset className="field">
          <legend>Questions</legend>
          <div className="chips">
            {COUNTS.map((c) => (
              <button
                key={c}
                className="chip"
                aria-pressed={s.count === c}
                onClick={() => setS((p) => ({ ...p, count: c }))}
              >
                {c || 'All'}
              </button>
            ))}
          </div>
        </fieldset>
      </div>

      <fieldset className="field">
        <legend>Question types</legend>
        <div className="chips">
          {QUESTION_TYPES.map((t) => (
            <button
              key={t}
              className="chip"
              aria-pressed={s.types.includes(t)}
              onClick={() => setS((p) => ({ ...p, types: toggle(p.types, t) }))}
            >
              {QUESTION_TYPE_LABELS[t]}
            </button>
          ))}
        </div>
      </fieldset>

      <fieldset className="field">
        <legend>Answer mode</legend>
        <div className="mode-cards" role="radiogroup" aria-label="Answer mode">
          {ANSWER_MODES.map((m) => {
            const disabled = m.id === 'spoken' && !speech;
            return (
              <button
                key={m.id}
                role="radio"
                aria-checked={s.mode === m.id}
                className="mode-card"
                disabled={disabled}
                onClick={() => setS((p) => ({ ...p, mode: m.id }))}
              >
                <span className="mode-card__name">
                  {m.name} <span className="badge">×{m.multiplier}</span>
                </span>
                <span className="small muted">
                  {disabled ? 'Needs a browser with speech recognition.' : m.desc}
                </span>
              </button>
            );
          })}
        </div>
        {s.mode !== 'choice' && (
          <p className="small dim">
            Without an AI connected, you check your own answer: the key points you mentioned are
            ticked automatically, then you compare with the model answer.{' '}
            <button className="btn btn--ghost btn--small" onClick={() => go('ai')}>
              Connect an AI for real grading
            </button>
          </p>
        )}
      </fieldset>

      <div className="row">
        <button className="btn btn--primary" disabled={!filtered.length} onClick={start}>
          ▶ Start ({Math.min(s.count || filtered.length, filtered.length)} of {filtered.length})
        </button>
        {pool === null && <span className="dim small">loading questions…</span>}
        {pool !== null && !filtered.length && (
          <span className="warn small">No questions match these filters.</span>
        )}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Session
// ---------------------------------------------------------------------------

function Session({
  queue,
  seed,
  mode,
  topicName,
  onEnd,
}: {
  queue: Question[];
  seed: number;
  mode: AnswerMode;
  topicName: (id: string) => string;
  onEnd: (results: SessionResult[]) => void;
}) {
  const [i, setI] = useState(0);
  const [results, setResults] = useState<SessionResult[]>([]);
  const q = queue[i]!;
  const done = results.length > i;
  const last = i === queue.length - 1;
  const correct = results.filter((r) => r.result.correct).length;

  return (
    <div className="screen stack study-session">
      <div className="row study-session__bar">
        <span className="muted small">
          Question {i + 1} of {queue.length}
        </span>
        <div className="progress" aria-hidden="true">
          <div
            className="progress__fill"
            style={{ width: `${((i + (done ? 1 : 0)) / queue.length) * 100}%` }}
          />
        </div>
        <span className="small">
          <span className="good">✓ {correct}</span> ·{' '}
          <span className="bad">✗ {results.length - correct}</span>
        </span>
        <span className="badge">{ANSWER_MODES.find((m) => m.id === mode)?.name}</span>
        <button className="btn btn--ghost btn--small" onClick={() => onEnd(results)}>
          End session
        </button>
      </div>

      <QuestionRunner
        key={q.id}
        question={q}
        mode={mode}
        seed={seed}
        topicName={topicName}
        assists
        onComplete={(result) => setResults((r) => [...r, { question: q, result }])}
      />

      {done && (
        <div className="row q-next">
          <span className={`badge badge--${verdictOf(results[i]!.result).tone}`}>
            {verdictOf(results[i]!.result).label}
          </span>
          <button
            className="btn btn--primary"
            autoFocus
            onClick={() => (last ? onEnd(results) : setI(i + 1))}
          >
            {last ? 'See results' : 'Next question →'}
          </button>
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Summary
// ---------------------------------------------------------------------------

function Summary({
  results,
  topicName,
  onAgain,
  onNew,
}: {
  results: SessionResult[];
  topicName: (id: string) => string;
  onAgain: (questions: Question[]) => void;
  onNew: () => void;
}) {
  const [copied, setCopied] = useState(false);
  const correct = results.filter((r) => r.result.correct).length;
  const missed = results.filter((r) => !r.result.correct);
  const byTopic = new Map<string, { n: number; ok: number }>();
  for (const r of results) {
    for (const t of r.question.topics) {
      const e = byTopic.get(t) ?? { n: 0, ok: 0 };
      e.n++;
      if (r.result.correct) e.ok++;
      byTopic.set(t, e);
    }
  }

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(
        studyListMarkdown(
          missed.map((m) => m.question),
          topicName,
        ),
      );
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div className="screen stack study-summary">
      <h1 className="screen__title">Session results</h1>
      {results.length === 0 ? (
        <p className="muted">No questions answered.</p>
      ) : (
        <>
          <p className="study-summary__score">
            <strong>{correct}</strong> / {results.length} correct
            <span className="dim small">
              {' '}
              · average score{' '}
              {Math.round((results.reduce((s, r) => s + r.result.score, 0) / results.length) * 100)}
              %
            </span>
          </p>
          <div className="data-table">
            <table>
              <thead>
                <tr>
                  <th>Topic</th>
                  <th>Answered</th>
                  <th>Correct</th>
                </tr>
              </thead>
              <tbody>
                {[...byTopic].map(([t, e]) => (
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
            {missed.map((m) => (
              <li key={m.question.id}>
                <span className="badge">{topicName(m.question.topics[0]!)}</span>{' '}
                {firstLine(m.question.prompt)}
              </li>
            ))}
          </ul>
        </section>
      )}

      <div className="row">
        {missed.length > 0 && (
          <>
            <button
              className="btn btn--primary"
              onClick={() => onAgain(missed.map((m) => m.question))}
            >
              ↻ Retry the {missed.length} missed
            </button>
            <button className="btn" onClick={() => void copy()}>
              {copied ? '✓ Copied' : '⧉ Copy study list (Markdown)'}
            </button>
          </>
        )}
        <button className="btn btn--ghost" onClick={onNew}>
          New session
        </button>
      </div>
    </div>
  );
}

/** First paragraph of a markdown prompt as plain text, shortened for a list. */
function firstLine(md: string) {
  const para = md.trim().split(/\n\s*\n/)[0] ?? '';
  const plain = para
    .replace(/[*_`#>]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  return plain.length > 120 ? `${plain.slice(0, 117)}…` : plain;
}
