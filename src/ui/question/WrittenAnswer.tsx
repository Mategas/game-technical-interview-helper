import { useEffect, useMemo, useRef, useState } from 'react';
import type { LeafQuestion } from '@/core/schema/question';
import type { AnswerMode, PlayerResponse } from '@/core/grading/grade';
import { RUBRIC_PASS, keywordCoverage, rubricScore } from '@/core/grading/keywordRubric';
import {
  gradeWithAi,
  type AiGrade,
  type Exchange,
  type InterviewerPersona,
} from '@/core/grading/aiGrader';
import { AI_ERROR_HINTS, toAiError } from '@/core/ai/types';
import { isSpeechSupported, startDictation, type Dictation } from '@/core/speech/webSpeech';
import { getAiProvider, useAiLink } from '@/store/aiLink';
import { Markdown } from '../common/Markdown';

/** What an AI grader added to a written answer (kept with the answer for the feedback panel). */
export interface AiDetails {
  feedback: string;
  betterAnswer: string;
  comments: string[];
}

export interface AnswerExtra {
  ai?: AiDetails;
  /** A follow-up question the AI interviewer asked about this answer. */
  followUp?: LeafQuestion;
}

interface Props {
  question: LeafQuestion;
  /** The prompt as shown to the player (the written prompt in Written/Spoken mode). */
  prompt: string;
  mode: AnswerMode;
  graded: PlayerResponse | null;
  ai?: AiDetails;
  /** Let the AI interviewer ask a follow-up (not for follow-ups themselves). */
  allowFollowUp?: boolean;
  onSubmit: (r: PlayerResponse, extra?: AnswerExtra) => void;
  /** Fires when the player commits to an answer (Check, or "I don't know"): stops the clock. */
  onCommit?: () => void;
  /** Grade with the connected AI (default). False: always self-grade. */
  useAi?: boolean;
  /** The final panel: who is asking, and what was said before. */
  interviewer?: Interviewer;
  /** Called when AI grading fails (the answer then falls back to self-grading). */
  onAiError?: (message: string) => void;
  /**
   * Like a real interview: the AI's grade is kept, not shown, and the answer moves straight on.
   * Only with an AI (self-grading needs the model answer in view).
   */
  holdFeedback?: boolean;
}

export interface Interviewer {
  persona: InterviewerPersona;
  history: readonly Exchange[];
}

type Phase =
  | { name: 'answer' }
  | { name: 'grading'; controller: AbortController }
  | { name: 'ai-review'; grade: AiGrade }
  | { name: 'review'; error?: string };

/**
 * Free-text answer (typed, or dictated in Spoken mode). With an AI connected, the answer is
 * graded by the player's own model like an interviewer would; otherwise (or if that fails)
 * keyword-assisted self-grading pre-ticks the rubric points and the player confirms them
 * honestly with the model answer in view.
 */
export function WrittenAnswer({
  question,
  prompt,
  mode,
  graded,
  ai,
  allowFollowUp = true,
  onSubmit,
  onCommit,
  useAi = true,
  interviewer,
  onAiError,
  holdFeedback = false,
}: Props) {
  const g = graded?.kind === 'rubric' ? graded : null;
  const [text, setText] = useState(g?.text ?? '');
  const [phase, setPhase] = useState<Phase>({ name: 'answer' });
  const [covered, setCovered] = useState<boolean[]>(g?.covered ?? []);
  const aiConfig = useAiLink((s) => s.config);

  useEffect(
    () => () => {
      if (phase.name === 'grading') phase.controller.abort();
    },
    [phase],
  );

  const selfReview = (error?: string, start?: boolean[]) => {
    setCovered(start ?? keywordCoverage(text, question.rubric));
    setPhase({ name: 'review', error });
  };

  const check = async () => {
    onCommit?.();
    const providerPromise = aiConfig && useAi ? getAiProvider() : null;
    if (!providerPromise || !text.trim()) {
      selfReview();
      return;
    }
    const controller = new AbortController();
    setPhase({ name: 'grading', controller });
    try {
      const provider = await providerPromise;
      const grade = await gradeWithAi(provider, aiConfig!.models.grading, question, prompt, text, {
        allowFollowUp,
        signal: controller.signal,
        persona: interviewer?.persona,
        history: interviewer?.history,
      });
      if (controller.signal.aborted) return;
      if (holdFeedback) submitAi(grade);
      else setPhase({ name: 'ai-review', grade });
    } catch (e) {
      const err = toAiError(e);
      if (err.code === 'aborted') setPhase({ name: 'answer' });
      else {
        onAiError?.(err.message);
        selfReview(
          `AI grading failed: ${err.message} ${AI_ERROR_HINTS[err.code]} Grade yourself this time.`,
        );
      }
    }
  };

  const confirmSelf = () => onSubmit({ kind: 'rubric', text, covered, gradedBy: 'self' });

  function submitAi(grade: AiGrade) {
    onSubmit(
      { kind: 'rubric', text, covered: grade.covered, gradedBy: 'ai' },
      {
        ai: {
          feedback: grade.feedback,
          betterAnswer: grade.betterAnswer,
          comments: grade.comments,
        },
        followUp: grade.followUp ?? undefined,
      },
    );
  }

  if (g && holdFeedback && g.gradedBy === 'ai') {
    return (
      <div className="stack written">
        <AnswerQuote text={g.text} />
        <p className="small muted">Noted. Feedback comes at the end, like in a real interview.</p>
      </div>
    );
  }
  if (g) return <RubricResult text={g.text} question={question} covered={g.covered} ai={ai} />;

  if (phase.name === 'grading') {
    return (
      <div className="stack written">
        <AnswerQuote text={text} />
        <div className="row">
          <span className="spinner" aria-hidden="true" />
          <span className="muted">
            {interviewer?.persona.name ?? 'The interviewer'} is reading your answer…
          </span>
          <button className="btn btn--ghost btn--small" onClick={() => phase.controller.abort()}>
            Cancel
          </button>
        </div>
      </div>
    );
  }

  if (phase.name === 'ai-review') {
    const { grade } = phase;
    const score = rubricScore(grade.covered);
    return (
      <div className="stack written">
        <AnswerQuote text={text} />
        <ul className="rubric rubric--result" aria-label="Key points">
          {question.rubric.map((p, i) => (
            <li key={i} className={grade.covered[i] ? 'rubric__point--on' : 'rubric__point--off'}>
              <span aria-hidden="true">{grade.covered[i] ? '✓' : '✗'}</span> {p.point}
              {grade.comments[i] && (
                <div className="small dim rubric__comment">{grade.comments[i]}</div>
              )}
            </li>
          ))}
        </ul>
        <p className="small dim">
          Graded by your AI{interviewer ? `, as ${interviewer.persona.name}` : ''}. If a point was
          unfairly marked, you can grade it yourself instead.
        </p>
        {grade.followUp && (
          <p className="small muted">
            {interviewer?.persona.name ?? 'The interviewer'} has a follow-up question for you after
            this.
          </p>
        )}
        <div className="row q-submit">
          <span className={`badge ${score >= RUBRIC_PASS ? 'badge--good' : 'badge--bad'}`}>
            {Math.round(score * 100)}% ·{' '}
            {score >= RUBRIC_PASS ? 'pass' : `needs ${Math.round(RUBRIC_PASS * 100)}%`}
          </span>
          <button className="btn btn--ghost" onClick={() => selfReview(undefined, grade.covered)}>
            Disagree? Grade it myself
          </button>
          <button className="btn btn--primary" autoFocus onClick={() => submitAi(grade)}>
            Continue
          </button>
        </div>
      </div>
    );
  }

  if (phase.name === 'review') {
    const score = rubricScore(covered);
    return (
      <div className="stack written">
        {phase.error && <div className="callout callout--warn small">{phase.error}</div>}
        <AnswerQuote text={text} />
        <div className="callout">
          <div className="callout__title">Model answer</div>
          <Markdown>{question.modelAnswer}</Markdown>
        </div>
        <fieldset className="rubric">
          <legend>
            Which key points did you cover?{' '}
            <span className="dim small">(pre-ticked from keywords; adjust honestly)</span>
          </legend>
          {question.rubric.map((p, i) => (
            <label key={i} className={`rubric__point ${covered[i] ? 'rubric__point--on' : ''}`}>
              <input
                type="checkbox"
                checked={covered[i] ?? false}
                onChange={(e) =>
                  setCovered((c) => c.map((x, j) => (j === i ? e.target.checked : x)))
                }
              />
              <span>{p.point}</span>
            </label>
          ))}
        </fieldset>
        <div className="row q-submit">
          <span className={`badge ${score >= RUBRIC_PASS ? 'badge--good' : 'badge--bad'}`}>
            {Math.round(score * 100)}% ·{' '}
            {score >= RUBRIC_PASS ? 'pass' : `needs ${Math.round(RUBRIC_PASS * 100)}%`}
          </span>
          <button className="btn btn--ghost" onClick={() => setPhase({ name: 'answer' })}>
            ← Edit answer
          </button>
          <button className="btn btn--primary" onClick={confirmSelf} autoFocus>
            Confirm grade
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="stack written">
      {mode === 'spoken' && <MicControl text={text} setText={setText} />}
      <textarea
        aria-label="Your answer"
        className="written__input"
        rows={mode === 'spoken' ? 4 : 6}
        placeholder={
          mode === 'spoken'
            ? 'Your transcript appears here. You can fix it before checking.'
            : 'Answer as you would out loud in the interview. Ctrl+Enter to check.'
        }
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && text.trim()) void check();
        }}
        autoFocus={mode !== 'spoken'}
      />
      <div className="row q-submit">
        <span className="dim small">
          {wordCount(text)} words{aiConfig && useAi ? ' · graded by your AI' : ''}
        </span>
        <button
          className="btn btn--ghost"
          onClick={() => {
            onCommit?.();
            selfReview();
          }}
        >
          I don&apos;t know, show me
        </button>
        <button className="btn btn--primary" disabled={!text.trim()} onClick={() => void check()}>
          Check answer
        </button>
      </div>
    </div>
  );
}

function wordCount(s: string) {
  return s.trim() ? s.trim().split(/\s+/).length : 0;
}

function AnswerQuote({ text }: { text: string }) {
  return (
    <blockquote className="answer-quote">
      <div className="dim small">Your answer</div>
      {text.trim() ? <p>{text}</p> : <p className="dim">(no answer)</p>}
    </blockquote>
  );
}

function RubricResult({
  text,
  question,
  covered,
  ai,
}: {
  text: string;
  question: LeafQuestion;
  covered: boolean[];
  ai?: AiDetails;
}) {
  return (
    <div className="stack written">
      <AnswerQuote text={text} />
      <ul className="rubric rubric--result" aria-label="Key points">
        {question.rubric.map((p, i) => (
          <li key={i} className={covered[i] ? 'rubric__point--on' : 'rubric__point--off'}>
            <span aria-hidden="true">{covered[i] ? '✓' : '✗'}</span> {p.point}
            {ai?.comments[i] && <div className="small dim rubric__comment">{ai.comments[i]}</div>}
          </li>
        ))}
      </ul>
    </div>
  );
}

function MicControl({ text, setText }: { text: string; setText: (s: string) => void }) {
  const supported = useMemo(() => isSpeechSupported(), []);
  const [listening, setListening] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const dictation = useRef<Dictation | null>(null);
  const base = useRef('');

  useEffect(() => () => dictation.current?.stop(), []);

  if (!supported) {
    return (
      <div className="callout callout--warn small">
        This browser has no speech recognition, so type your answer instead. Chrome, Edge and Safari
        support it.
      </div>
    );
  }

  const toggle = () => {
    if (listening) {
      dictation.current?.stop();
      return;
    }
    setError(null);
    base.current = text.trim() ? `${text.trim()} ` : '';
    dictation.current = startDictation({
      onText: (t) => setText(base.current + t),
      onError: (e) =>
        setError(e === 'not-allowed' ? 'Microphone access was blocked.' : `Speech error: ${e}`),
      onEnd: () => setListening(false),
    });
    setListening(Boolean(dictation.current));
  };

  return (
    <div className="mic">
      <button
        className={`btn ${listening ? 'btn--danger' : 'btn--primary'} mic__btn`}
        onClick={toggle}
        aria-pressed={listening}
      >
        {listening ? '■ Stop' : '🎙 Start answering'}
      </button>
      <span className="dim small">
        {listening ? (
          <span className="mic__live">● listening…</span>
        ) : (
          'Speak your answer. Your browser turns it into text (Chrome and Edge send the audio to their speech service).'
        )}
      </span>
      {error && <span className="bad small">{error}</span>}
    </div>
  );
}
