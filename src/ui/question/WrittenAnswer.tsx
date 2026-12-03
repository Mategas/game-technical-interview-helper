import { useEffect, useMemo, useRef, useState } from 'react';
import type { LeafQuestion } from '@/core/schema/question';
import type { AnswerMode, PlayerResponse } from '@/core/grading/grade';
import { RUBRIC_PASS, keywordCoverage, rubricScore } from '@/core/grading/keywordRubric';
import { isSpeechSupported, startDictation, type Dictation } from '@/core/speech/webSpeech';
import { Markdown } from '../common/Markdown';

interface Props {
  question: LeafQuestion;
  mode: AnswerMode;
  graded: PlayerResponse | null;
  onSubmit: (r: PlayerResponse) => void;
}

/**
 * Free-text answer (typed, or dictated in Spoken mode), then keyword-assisted self-grading:
 * rubric points whose keywords appear in the answer are pre-ticked, and the player confirms or
 * adjusts them honestly with the model answer in view.
 */
export function WrittenAnswer({ question, mode, graded, onSubmit }: Props) {
  const g = graded?.kind === 'rubric' ? graded : null;
  const [text, setText] = useState(g?.text ?? '');
  const [phase, setPhase] = useState<'answer' | 'review'>('answer');
  const [covered, setCovered] = useState<boolean[]>(g?.covered ?? []);

  const check = () => {
    setCovered(keywordCoverage(text, question.rubric));
    setPhase('review');
  };
  const confirm = () => onSubmit({ kind: 'rubric', text, covered, gradedBy: 'self' });

  if (g) return <RubricResult text={g.text} question={question} covered={g.covered} />;

  if (phase === 'review') {
    const score = rubricScore(covered);
    return (
      <div className="stack written">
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
          <button className="btn btn--ghost" onClick={() => setPhase('answer')}>
            ← Edit answer
          </button>
          <button className="btn btn--primary" onClick={confirm} autoFocus>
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
          if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && text.trim()) check();
        }}
        autoFocus={mode !== 'spoken'}
      />
      <div className="row q-submit">
        <span className="dim small">{wordCount(text)} words</span>
        <button className="btn btn--ghost" onClick={check}>
          I don&apos;t know, show me
        </button>
        <button className="btn btn--primary" disabled={!text.trim()} onClick={check}>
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
}: {
  text: string;
  question: LeafQuestion;
  covered: boolean[];
}) {
  return (
    <div className="stack written">
      <AnswerQuote text={text} />
      <ul className="rubric rubric--result">
        {question.rubric.map((p, i) => (
          <li key={i} className={covered[i] ? 'rubric__point--on' : 'rubric__point--off'}>
            <span aria-hidden="true">{covered[i] ? '✓' : '✗'}</span> {p.point}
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
