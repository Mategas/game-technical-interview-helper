import { useEffect, useMemo, useRef, useState } from 'react';
import { useContent } from '@/store/content';
import { useLibrary } from '@/store/library';
import { useAiLink } from '@/store/aiLink';
import { useUi } from '@/store/ui';
import { useVoice } from '@/store/voice';
import { reviewWeightNow, useProgress } from '@/store/progress';
import type { ContentIndex } from '@/core/schema/content';
import type { Pack, Seniority } from '@/core/schema/pack';
import { SENIORITIES } from '@/core/schema/pack';
import type { Question } from '@/core/schema/question';
import type { AnswerMode, GradeResult } from '@/core/grading/grade';
import type { Exchange } from '@/core/grading/aiGrader';
import { classTopicIds } from '@/core/content/stats';
import { createRng } from '@/core/rng';
import { inputKindFor, promptFor, type Step } from '@/core/question/flow';
import { answerInput } from '@/core/progress/fromRun';
import { PERSONAS, type PersonaDef } from '@/core/run/data/panel';
import { SENIORITY_INFO } from '@/core/run/balance';
import { isSpeechSupported } from '@/core/speech/webSpeech';
import { isTtsSupported } from '@/core/speech/tts';
import {
  HIRE_SIGNALS,
  MOCK_FORMATS,
  answerableAloud,
  mockFormat,
  pickMockQuestions,
  scorecard,
  transcriptMarkdown,
  type MockAnswer,
  type MockFormatId,
  type TranscriptEntry,
} from '@/core/mock/mock';
import { QuestionRunner, type Answered } from '../question/QuestionView';
import { Markdown } from '../common/Markdown';
import { PixelSprite } from '../common/PixelSprite';
import { ProgressReport } from '../progress/ProgressReport';
import { formatClock } from '../run/useSoftTimer';

interface MockSetup {
  source: string;
  classId: string;
  format: MockFormatId;
  level: Seniority;
  personaId: string;
  mode: Extract<AnswerMode, 'written' | 'spoken'>;
  holdFeedback: boolean;
}

interface Session {
  setup: MockSetup;
  queue: Question[];
  seed: number;
  title: string;
}

interface Finished {
  session: Session;
  answers: MockAnswer[];
  transcript: TranscriptEntry[];
  missed: Question[];
}

/** A straight mock interview: no monsters, no spells, a clock and an interviewer. */
export function MockInterview() {
  const index = useContent((s) => s.index);
  const status = useContent((s) => s.status);
  const loadIndex = useContent((s) => s.loadIndex);
  const loadLibrary = useLibrary((s) => s.load);
  const libraryLoaded = useLibrary((s) => s.loaded);
  const [session, setSession] = useState<Session | null>(null);
  const [finished, setFinished] = useState<Finished | null>(null);

  useEffect(() => {
    void loadIndex();
    void loadLibrary();
  }, [loadIndex, loadLibrary]);

  if (!index || !libraryLoaded) {
    return (
      <div className="screen stack">
        <h1 className="screen__title">Mock interview</h1>
        <p className="dim">{status === 'error' ? 'The question bank did not load.' : 'Loading…'}</p>
      </div>
    );
  }
  const topicName = (id: string) => index.topics.find((t) => t.id === id)?.name ?? id;

  if (finished) {
    return (
      <Report
        finished={finished}
        topicName={(id) => packTopicName(finished.session, id) ?? topicName(id)}
        onAgain={() => {
          setFinished(null);
          setSession(null);
        }}
      />
    );
  }
  if (session) {
    return (
      <Interview
        key={session.seed}
        session={session}
        topicName={(id) => packTopicName(session, id) ?? topicName(id)}
        onEnd={setFinished}
      />
    );
  }
  return <Setup index={index} onStart={setSession} />;
}

const packTopics = new Map<string, Pack>();
function packTopicName(session: Session, id: string): string | undefined {
  return packTopics.get(session.setup.source)?.meta.topics.find((t) => t.id === id)?.name;
}

const mockSession = (seed: number) => `mock:${seed}`;

function newSeed(): number {
  return (Date.now() ^ Math.floor(Math.random() * 0xffffffff)) >>> 0;
}

// ---------------------------------------------------------------------------
// Setup
// ---------------------------------------------------------------------------

function Setup({ index, onStart }: { index: ContentIndex; onStart: (s: Session) => void }) {
  const go = useUi((s) => s.go);
  const entries = useLibrary((s) => s.entries);
  const questionsForTopics = useContent((s) => s.questionsForTopics);
  const ai = useAiLink((s) => s.config);
  const autoRead = useVoice((s) => s.autoRead);
  const setAutoRead = useVoice((s) => s.setAutoRead);
  const speech = useMemo(() => isSpeechSupported(), []);
  const tts = useMemo(() => isTtsSupported(), []);
  const [f, setF] = useState<MockSetup>({
    source: '',
    classId: index.classes.some((c) => c.id === 'data-engineer')
      ? 'data-engineer'
      : index.classes[0]!.id,
    format: 'technical',
    level: 'mid',
    personaId: PERSONAS[0]!.id,
    mode: 'written',
    holdFeedback: true,
  });
  const set = (patch: Partial<MockSetup>) => setF((p) => ({ ...p, ...patch }));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const pack = entries.find((e) => e.pack.meta.id === f.source)?.pack ?? null;
  const format = mockFormat(f.format);
  const hold = Boolean(ai) && f.holdFeedback;

  const start = async () => {
    setBusy(true);
    setError(null);
    try {
      const cls = index.classes.find((c) => c.id === f.classId)!;
      let pool: Question[];
      let topicWeights: Record<string, number>;
      if (pack) {
        packTopics.set(pack.meta.id, pack);
        pool = pack.questions;
        topicWeights = Object.fromEntries(pack.meta.topics.map((t) => [t.id, 1]));
      } else {
        const ids = classTopicIds(cls, index);
        pool = await questionsForTopics(ids);
        topicWeights = Object.fromEntries(ids.map((t) => [t, cls.topics[t] ?? 0.5]));
      }
      const seed = newSeed();
      const queue = pickMockQuestions(pool, createRng(seed), {
        format,
        seniority: f.level,
        topicWeights,
        weight: reviewWeightNow(),
      });
      if (!queue.length) {
        setError(
          'No questions here can be answered in your own words yet. Pick another role or pack.',
        );
        return;
      }
      onStart({
        setup: { ...f, holdFeedback: hold },
        queue,
        seed,
        title: `${format.name}: ${SENIORITY_INFO[f.level].offer} ${pack ? pack.meta.title : cls.name}`,
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const guilds = index.guilds.filter((g) => g.id !== 'core');
  const usableInPack = pack ? pack.questions.filter(answerableAloud).length : null;

  return (
    <div className="screen stack mock-setup">
      <div>
        <h1 className="screen__title">Mock interview</h1>
        <p className="muted">
          The real thing, without the game: an interviewer, a clock and questions you answer in your
          own words. No spells, no second tries.
        </p>
      </div>

      <div className="study-setup__row">
        {entries.length > 0 && (
          <div className="field">
            <label htmlFor="mock-source">Questions from</label>
            <select
              id="mock-source"
              value={f.source}
              onChange={(e) => set({ source: e.target.value })}
            >
              <option value="">The built-in question bank</option>
              <optgroup label="Your library">
                {entries.map((e) => (
                  <option key={e.pack.meta.id} value={e.pack.meta.id}>
                    {e.pack.meta.title}
                  </option>
                ))}
              </optgroup>
            </select>
            {usableInPack !== null && (
              <span className="small dim">
                {usableInPack} of {pack!.questions.length} questions can be answered out loud.
              </span>
            )}
          </div>
        )}
        {!pack && (
          <div className="field">
            <label htmlFor="mock-role">Role</label>
            <select
              id="mock-role"
              value={f.classId}
              onChange={(e) => set({ classId: e.target.value })}
            >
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
      </div>

      <fieldset className="field">
        <legend>Round</legend>
        <div className="mode-cards" role="radiogroup" aria-label="Round">
          {MOCK_FORMATS.map((m) => (
            <button
              key={m.id}
              role="radio"
              aria-checked={f.format === m.id}
              className="mode-card"
              onClick={() => set({ format: m.id })}
            >
              <span className="mode-card__name">{m.name}</span>
              <span className="small muted">{m.desc}</span>
            </button>
          ))}
        </div>
      </fieldset>

      <fieldset className="field">
        <legend>Level</legend>
        <div className="chips" role="radiogroup" aria-label="Level">
          {SENIORITIES.map((s) => (
            <button
              key={s}
              role="radio"
              aria-checked={f.level === s}
              className="chip"
              onClick={() => set({ level: s })}
            >
              {SENIORITY_INFO[s].offer}
            </button>
          ))}
        </div>
      </fieldset>

      <fieldset className="field">
        <legend>Interviewer</legend>
        <div className="mode-cards" role="radiogroup" aria-label="Interviewer">
          {PERSONAS.map((p) => (
            <button
              key={p.id}
              role="radio"
              aria-checked={f.personaId === p.id}
              className="mode-card persona-pick"
              onClick={() => set({ personaId: p.id })}
            >
              <span className="row">
                <PixelSprite sprite={p.sprite} scale={2} />
                <span className="mode-card__name">{p.role}</span>
              </span>
              <span className="small muted">{p.style.split('. ')[0]}.</span>
            </button>
          ))}
        </div>
      </fieldset>

      <div className="study-setup__row">
        <fieldset className="field">
          <legend>Answer</legend>
          <div className="mode-cards" role="radiogroup" aria-label="Answer">
            <button
              role="radio"
              aria-checked={f.mode === 'written'}
              className="mode-card"
              onClick={() => set({ mode: 'written' })}
            >
              <span className="mode-card__name">Typed</span>
              <span className="small muted">Write it as you would say it.</span>
            </button>
            <button
              role="radio"
              aria-checked={f.mode === 'spoken'}
              className="mode-card"
              disabled={!speech}
              onClick={() => set({ mode: 'spoken' })}
            >
              <span className="mode-card__name">Out loud</span>
              <span className="small muted">
                {speech ? 'Speak; your browser writes it down.' : 'Needs speech recognition.'}
              </span>
            </button>
          </div>
        </fieldset>
        <fieldset className="field">
          <legend>Feedback</legend>
          <div className="mode-cards" role="radiogroup" aria-label="Feedback">
            <button
              role="radio"
              aria-checked={hold}
              className="mode-card"
              disabled={!ai}
              onClick={() => set({ holdFeedback: true })}
            >
              <span className="mode-card__name">At the end</span>
              <span className="small muted">
                {ai
                  ? 'Like a real interview: no verdicts until the debrief.'
                  : 'Needs an AI to grade.'}
              </span>
            </button>
            <button
              role="radio"
              aria-checked={!hold}
              className="mode-card"
              onClick={() => set({ holdFeedback: false })}
            >
              <span className="mode-card__name">After each answer</span>
              <span className="small muted">See how you did before the next question.</span>
            </button>
          </div>
        </fieldset>
      </div>

      {tts && (
        <label className="row small">
          <input
            type="checkbox"
            checked={autoRead}
            onChange={(e) => setAutoRead(e.target.checked)}
          />
          The interviewer reads each question aloud
        </label>
      )}

      {!ai && (
        <div className="callout small">
          No AI connected: you grade yourself against the model answer after each question, and
          there are no follow-up questions.{' '}
          <button className="btn btn--ghost btn--small" onClick={() => go('ai')}>
            Connect an AI
          </button>
        </div>
      )}
      {error && <div className="callout callout--bad">{error}</div>}

      <div className="row">
        <button className="btn btn--primary" disabled={busy} onClick={() => void start()}>
          {busy ? 'Preparing…' : '▶ Start the interview'}
        </button>
        <span className="small dim">
          {format.questions} questions · about {format.minutes} minutes
        </span>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// The interview
// ---------------------------------------------------------------------------

function useElapsed(running: boolean): number {
  const [s, setS] = useState(0);
  useEffect(() => {
    if (!running) return;
    let last = performance.now();
    const id = setInterval(() => {
      const now = performance.now();
      setS((x) => x + (now - last) / 1000);
      last = now;
    }, 500);
    return () => clearInterval(id);
  }, [running]);
  return s;
}

function Interview({
  session,
  topicName,
  onEnd,
}: {
  session: Session;
  topicName: (id: string) => string;
  onEnd: (f: Finished) => void;
}) {
  const ai = useAiLink((s) => s.config);
  const { setup, queue, seed } = session;
  const persona = PERSONAS.find((p) => p.id === setup.personaId) as PersonaDef;
  const format = mockFormat(setup.format);
  const [i, setI] = useState(0);
  const [done, setDone] = useState<GradeResult | null>(null);
  const answers = useRef<MockAnswer[]>([]);
  const transcript = useRef<TranscriptEntry[]>([]);
  const [history, setHistory] = useState<Exchange[]>([]);
  const results = useRef<{ q: Question; result: GradeResult }[]>([]);
  const questionStart = useRef(0);
  const stepStart = useRef(0);
  /** Time spent on this question's follow-ups (counted with them, not with the question). */
  const followUpSecs = useRef(0);
  useEffect(() => {
    questionStart.current = stepStart.current = performance.now();
  }, []);
  const elapsed = useElapsed(true);
  const q = queue[i]!;
  const last = i === queue.length - 1;
  const budget = format.minutes * 60;

  const finish = () => {
    const missed = results.current.filter((r) => !r.result.correct).map((r) => r.q);
    void useProgress.getState().recordAnswers(
      results.current.map((r) => answerInput(r.q, setup.mode, r.result)),
      { session: mockSession(seed), earnXp: true },
    );
    onEnd({ session, answers: answers.current, transcript: transcript.current, missed });
  };

  const onStep = (_index: number, step: Step, a: Answered) => {
    const leaf = step.question;
    const prompt = promptFor(leaf, inputKindFor(leaf, setup.mode));
    const text = a.response.kind === 'rubric' ? a.response.text : '';
    const now = performance.now();
    const seconds = (now - stepStart.current) / 1000;
    stepStart.current = now;
    transcript.current.push({
      prompt,
      answer: text,
      score: a.result.score,
      followUp: step.role === 'followUp',
      feedback: a.ai?.feedback,
      betterAnswer: a.ai?.betterAnswer,
      modelAnswer: leaf.modelAnswer,
    });
    setHistory((h) => [...h, { question: prompt, answer: text }]);
    if (step.role === 'followUp') {
      followUpSecs.current += seconds;
      answers.current.push({
        questionId: leaf.id,
        topics: leaf.topics,
        score: a.result.score,
        correct: a.result.correct,
        followUp: true,
        seconds,
      });
    }
  };

  const onComplete = (result: GradeResult) => {
    const seconds = (performance.now() - questionStart.current) / 1000;
    answers.current.push({
      questionId: q.id,
      topics: q.topics,
      score: result.score,
      correct: result.correct,
      seconds: Math.max(0, seconds - followUpSecs.current),
    });
    results.current.push({ q, result });
    setDone(result);
  };

  const next = () => {
    if (last) return finish();
    setDone(null);
    setI(i + 1);
    questionStart.current = performance.now();
    stepStart.current = performance.now();
    followUpSecs.current = 0;
  };

  const over = elapsed > budget;
  return (
    <div className="screen stack mock-interview">
      <header className="row mock-interview__bar">
        <PixelSprite sprite={persona.sprite} scale={2} />
        <div className="stack mock-interview__who">
          <strong>{persona.role}</strong>
          <span className="small muted">{session.title}</span>
        </div>
        <span className="small muted">
          Question {i + 1} of {queue.length}
        </span>
        <span
          className={`clock ${over ? 'clock--over' : elapsed > budget - 120 ? 'clock--low' : ''}`}
          title="Time in the interview, and the time it is planned for"
          data-testid="mock-clock"
        >
          ⏱ {formatClock(elapsed)} / {formatClock(budget)}
        </span>
        <button className="btn btn--ghost btn--small" onClick={finish}>
          End interview
        </button>
      </header>

      <QuestionRunner
        key={q.id}
        question={q}
        mode={setup.mode}
        seed={seed}
        topicName={topicName}
        aiFollowUps={Boolean(ai)}
        interviewer={{ persona, history }}
        holdFeedback={setup.holdFeedback}
        onStep={onStep}
        onComplete={onComplete}
      />

      {done && (
        <div className="row q-next">
          <button className="btn btn--primary" autoFocus onClick={next}>
            {last ? 'Finish and see the debrief →' : 'Next question →'}
          </button>
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Debrief
// ---------------------------------------------------------------------------

function Report({
  finished,
  topicName,
  onAgain,
}: {
  finished: Finished;
  topicName: (id: string) => string;
  onAgain: () => void;
}) {
  const studyQuestions = useUi((s) => s.studyQuestions);
  const { session, answers, transcript, missed } = finished;
  const format = mockFormat(session.setup.format);
  const persona = PERSONAS.find((p) => p.id === session.setup.personaId)!;
  const card = scorecard(answers, format);
  const signal = HIRE_SIGNALS[card.signal];
  const [copied, setCopied] = useState<'idle' | 'copied' | 'failed'>('idle');
  const pct = (x: number) => `${Math.round(x * 100)}%`;

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(
        transcriptMarkdown({
          title: session.title,
          interviewer: persona.role,
          card,
          entries: transcript,
          topicName,
        }),
      );
      setCopied('copied');
    } catch {
      setCopied('failed');
    }
  };

  return (
    <div className="screen stack mock-report">
      <h1 className="screen__title">Debrief</h1>
      {answers.length === 0 ? (
        <p className="muted">The interview ended before any answer.</p>
      ) : (
        <section
          className={`callout mock-report__verdict mock-report__verdict--${signal.tone}`}
          aria-label="Verdict"
        >
          <div className="row">
            <PixelSprite sprite={persona.sprite} scale={3} />
            <div className="stack">
              <span className="small muted">{persona.role}&apos;s write-up</span>
              <strong className="mock-report__signal">{signal.label}</strong>
              <span className="small">{signal.desc}</span>
            </div>
          </div>
          <dl className="run-stats">
            <div>
              <dt>Score</dt>
              <dd>{pct(card.score)}</dd>
            </div>
            <div>
              <dt>Answers passed</dt>
              <dd>
                {card.passed} / {card.total}
              </dd>
            </div>
            <div>
              <dt>Time</dt>
              <dd>
                {formatClock(card.seconds)}
                <span className="small dim"> of {format.minutes}:00</span>
              </dd>
            </div>
          </dl>
        </section>
      )}

      {card.byTopic.length > 0 && (
        <section className="card stack" aria-label="By topic">
          <h2 className="h2">By topic</h2>
          <ul className="mock-report__topics">
            {card.byTopic.map((t) => (
              <li key={t.topic} className="row">
                <span>{topicName(t.topic)}</span>
                <span className="mock-report__bar" aria-hidden="true">
                  <span style={{ width: pct(t.score) }} />
                </span>
                <span className="small">{pct(t.score)}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {transcript.length > 0 && (
        <section className="stack" aria-label="Transcript">
          <h2 className="h2">Transcript</h2>
          {transcript.map((e, n) => (
            <details key={n} className="card mock-report__entry" open={e.score < 0.6}>
              <summary>
                <span className={`badge ${e.score >= 0.6 ? 'badge--good' : 'badge--bad'}`}>
                  {pct(e.score)}
                </span>{' '}
                {e.followUp && <span className="badge">follow-up</span>} {firstLine(e.prompt)}
              </summary>
              <div className="stack">
                <Markdown className="question__prompt">{e.prompt}</Markdown>
                <blockquote className="answer-quote">
                  <div className="dim small">Your answer</div>
                  {e.answer.trim() ? <p>{e.answer}</p> : <p className="dim">(no answer)</p>}
                </blockquote>
                {e.feedback && (
                  <div>
                    <div className="feedback__label">{persona.role}</div>
                    <Markdown>{e.feedback}</Markdown>
                  </div>
                )}
                <div>
                  <div className="feedback__label">A strong answer</div>
                  <Markdown className="feedback__model">{e.betterAnswer || e.modelAnswer}</Markdown>
                </div>
              </div>
            </details>
          ))}
        </section>
      )}

      {answers.length > 0 && <ProgressReport session={mockSession(session.seed)} />}

      <div className="row">
        <button className="btn btn--primary" onClick={onAgain}>
          ↻ Another interview
        </button>
        {missed.length > 0 && (
          <button className="btn" onClick={() => studyQuestions(missed, session.setup.mode)}>
            ✎ Practise the {missed.length} missed in Study mode
          </button>
        )}
        {transcript.length > 0 && (
          <button className="btn btn--ghost" onClick={() => void copy()}>
            {copied === 'copied'
              ? '✓ Copied'
              : copied === 'failed'
                ? 'Copy failed'
                : '⧉ Copy the transcript (Markdown)'}
          </button>
        )}
      </div>
    </div>
  );
}

function firstLine(md: string): string {
  const line = md.trim().split('\n')[0] ?? '';
  const clean = line.replace(/[*_`#>]/g, '');
  return clean.length > 90 ? `${clean.slice(0, 88)}…` : clean;
}
