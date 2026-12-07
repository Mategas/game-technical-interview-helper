import { useEffect, useEffectEvent, useMemo, useRef, useState } from 'react';
import type { LeafQuestion, Question } from '@/core/schema/question';
import { QUESTION_TYPE_LABELS } from '@/core/schema/question';
import {
  gradeResponse,
  type AnswerMode,
  type GradeResult,
  type PlayerResponse,
} from '@/core/grading/grade';
import {
  aggregate,
  displayOrder,
  inputKindFor,
  promptFor,
  stepsOf,
  type InputKind,
  type Step,
} from '@/core/question/flow';
import { Markdown } from '../common/Markdown';
import { CodeBlock } from '../common/CodeBlock';
import { MermaidDiagram } from '../common/MermaidDiagram';
import { DataTableView } from '../common/DataTableView';
import {
  ChoiceInput,
  DiagramInput,
  FillBlankInput,
  MatchingInput,
  OrderingInput,
  SpotTheBugInput,
  TrueFalseInput,
} from './inputs';
import { WrittenAnswer, type AiDetails, type AnswerExtra, type Interviewer } from './WrittenAnswer';
import type { Aids } from '@/core/run/types';
import { Feedback } from './Feedback';
import { ReadAloud } from './ReadAloud';

export interface Answered {
  response: PlayerResponse;
  result: GradeResult;
  /** Interviewer feedback when an AI graded the answer. */
  ai?: AiDetails;
  /** A follow-up the AI interviewer asked about this answer. */
  followUp?: LeafQuestion;
}

const STARS = (d: number) => '★'.repeat(d) + '☆'.repeat(5 - d);

export function QuestionMeta({
  question,
  topicName,
  kind,
}: {
  question: Question;
  topicName: (id: string) => string;
  kind?: InputKind;
}) {
  return (
    <div className="q-meta row">
      {question.topics.map((t) => (
        <span key={t} className="badge">
          {topicName(t)}
        </span>
      ))}
      <span className="badge badge--accent">{QUESTION_TYPE_LABELS[question.type]}</span>
      {kind === 'rubric' && question.type !== 'open_explain' && (
        <span className="badge">in your own words</span>
      )}
      <span
        className="q-meta__stars"
        role="img"
        title={`Difficulty ${question.difficulty} of 5`}
        aria-label={`Difficulty ${question.difficulty} of 5`}
      >
        {STARS(question.difficulty)}
      </span>
    </div>
  );
}

/** Code, diagram and table attached to a question (when not rendered by the input itself). */
function Context({ q, kind }: { q: LeafQuestion; kind: InputKind }) {
  const inputOwnsCode = kind === 'choice' && q.type === 'spot_the_bug';
  const inputOwnsDiagram = kind === 'choice' && q.type === 'diagram_review';
  return (
    <>
      {q.table && <DataTableView table={q.table} />}
      {q.code && !inputOwnsCode && <CodeBlock code={q.code.source} language={q.code.language} />}
      {q.diagram && !inputOwnsDiagram && <MermaidDiagram source={q.diagram.mermaid} />}
    </>
  );
}

/** Study aids: hints and the hidden clarification (spells do this in battle). */
function Assists({ q }: { q: LeafQuestion }) {
  const [hints, setHints] = useState(0);
  const [clarified, setClarified] = useState(false);
  const total = q.hints?.length ?? 0;
  if (!total && !q.clarification) return null;
  return (
    <div className="assists stack">
      <div className="row">
        {q.clarification && !clarified && (
          <button className="btn btn--ghost btn--small" onClick={() => setClarified(true)}>
            ? Ask a clarifying question
          </button>
        )}
        {hints < total && (
          <button className="btn btn--ghost btn--small" onClick={() => setHints((h) => h + 1)}>
            💡 Hint {total > 1 ? `(${hints + 1}/${total})` : ''}
          </button>
        )}
      </div>
      {clarified && q.clarification && (
        <div className="callout small">
          <div className="callout__title">Interviewer</div>
          <Markdown>{q.clarification}</Markdown>
        </div>
      )}
      {q.hints?.slice(0, hints).map((h, i) => (
        <div key={i} className="callout callout--warn small">
          <Markdown>{h}</Markdown>
        </div>
      ))}
    </div>
  );
}

/** What battle spells revealed for this question (controlled by the run, not by buttons here). */
function AidsView({ q, aids }: { q: LeafQuestion; aids: Aids }) {
  const hints = q.hints?.slice(0, aids.hints) ?? [];
  if (!aids.clarified && !hints.length && !aids.rubricRevealed.length) return null;
  return (
    <div className="assists stack" role="group" aria-label="Revealed by spells">
      {aids.clarified && q.clarification && (
        <div className="callout small">
          <div className="callout__title">Interviewer</div>
          <Markdown>{q.clarification}</Markdown>
        </div>
      )}
      {hints.map((h, i) => (
        <div key={i} className="callout callout--warn small">
          <Markdown>{h}</Markdown>
        </div>
      ))}
      {aids.rubricRevealed.map((i) => (
        <div key={`r${i}`} className="callout callout--warn small">
          <span className="dim">Key point:</span> {q.rubric[i]?.point}
        </div>
      ))}
    </div>
  );
}

/** Hooks a battle uses to drive a question; Study mode uses none of them. */
export interface BattleHooks {
  /** Spell effects for this question; replaces the study hint buttons. */
  aids?: Aids;
  /** The player committed to an answer (stop the clock). */
  onCommit?: () => void;
  /** Return true to swallow an answer before feedback (the "retry" spell). */
  intercept?: (a: Answered) => boolean;
  /** The final panel's interviewer, for AI grading in their voice. */
  interviewer?: Interviewer;
  /** Grade written answers with the connected AI (default true). */
  useAi?: boolean;
  onAiError?: (message: string) => void;
  /** Mock interview: keep AI grades hidden until the end (see WrittenAnswer). */
  holdFeedback?: boolean;
}

interface LeafProps extends BattleHooks {
  question: LeafQuestion;
  mode: AnswerMode;
  seed: number;
  answered: Answered | null;
  onAnswer: (a: Answered) => void;
  /** Show hint/clarify buttons (study mode). */
  assists?: boolean;
  eliminated?: readonly number[];
  label?: string;
  /** Let a connected AI ask a follow-up about a written answer. */
  allowFollowUp?: boolean;
}

/** One answerable question: prompt, attachments, the right input for the mode, then feedback. */
export function LeafView({
  question: q,
  mode,
  seed,
  answered,
  onAnswer,
  assists,
  eliminated,
  label,
  allowFollowUp = false,
  aids,
  onCommit,
  intercept,
  interviewer,
  useAi,
  onAiError,
  holdFeedback,
}: LeafProps) {
  const kind = inputKindFor(q, mode);
  const prompt = promptFor(q, kind);
  const order = useMemo(() => displayOrder(q, seed), [q, seed]);
  const graded = answered?.response ?? null;
  // Bumped when an answer is swallowed (retry), so the input starts fresh.
  const [attempt, setAttempt] = useState(0);
  const submit = (response: PlayerResponse, extra?: AnswerExtra) => {
    onCommit?.();
    const a: Answered = { response, result: gradeResponse(q, response), ...extra };
    if (intercept?.(a)) {
      setAttempt((n) => n + 1);
      return;
    }
    onAnswer(a);
  };

  const written = (
    <WrittenAnswer
      question={q}
      prompt={prompt}
      mode={mode}
      graded={graded}
      ai={answered?.ai}
      allowFollowUp={allowFollowUp}
      onSubmit={submit}
      onCommit={onCommit}
      useAi={useAi}
      interviewer={interviewer}
      onAiError={onAiError}
      holdFeedback={holdFeedback}
    />
  );

  let input: React.ReactNode;
  if (kind === 'rubric') {
    input = written;
  } else {
    const common = { order, eliminated: aids?.eliminated ?? eliminated, graded, onSubmit: submit };
    switch (q.type) {
      case 'single_choice':
      case 'multi_choice':
        input = <ChoiceInput question={q} {...common} />;
        break;
      case 'true_false':
        input = <TrueFalseInput question={q} {...common} />;
        break;
      case 'spot_the_bug':
        input = <SpotTheBugInput question={q} {...common} />;
        break;
      case 'diagram_review':
        input = <DiagramInput question={q} {...common} />;
        break;
      case 'ordering':
        input = <OrderingInput question={q} {...common} />;
        break;
      case 'matching':
        input = <MatchingInput question={q} {...common} />;
        break;
      case 'fill_blank':
        input = <FillBlankInput question={q} {...common} />;
        break;
      default:
        input = written;
    }
  }

  return (
    <article className="question stack" data-question-id={q.id} data-input-kind={kind}>
      {label && <div className="question__label">{label}</div>}
      <div className="question__prompt-row">
        <Markdown className="question__prompt">{prompt}</Markdown>
        <ReadAloud
          text={prompt}
          speaker={interviewer?.persona.name}
          autoKey={answered ? null : `${q.id}:${kind}`}
        />
      </div>
      <Context q={q} kind={kind} />
      {aids && !answered ? (
        <AidsView q={q} aids={aids} />
      ) : (
        assists && !answered && <Assists q={q} />
      )}
      {/* key: reset input state when the question changes (or a retry starts over) */}
      <div key={`${q.id}:${attempt}`}>{input}</div>
      {answered && !(holdFeedback && answered.ai) && (
        <Feedback
          question={q}
          result={answered.result}
          ai={answered.ai}
          interviewerName={interviewer?.persona.name}
          showModelAnswer={
            answered.response.kind !== 'rubric' || answered.response.gradedBy === 'ai'
          }
        />
      )}
    </article>
  );
}

interface RunnerProps extends Omit<BattleHooks, 'aids' | 'onCommit' | 'intercept'> {
  question: Question;
  mode: AnswerMode;
  seed: number;
  topicName: (id: string) => string;
  assists?: boolean;
  /** Let a connected AI interviewer add one follow-up question (default on). */
  aiFollowUps?: boolean;
  /** Called once, when the last step has been answered. */
  onComplete: (result: GradeResult, steps: Answered[]) => void;
  /** Called for every answered step (battles resolve each answer as it comes). */
  onStep?: (index: number, step: Step, answered: Answered) => void;
  /** The step now on screen (battles start the clock and aim spells at it). */
  onActive?: (leaf: LeafQuestion, index: number) => void;
  /** Spell effects for a step. */
  aidsFor?: (leaf: LeafQuestion) => Aids | undefined;
  onCommit?: (leaf: LeafQuestion) => void;
  intercept?: (leaf: LeafQuestion, a: Answered) => boolean;
  /** False hides "Next step" (the fight ended mid-scenario). */
  canAdvance?: boolean;
}

/** Runs a whole question: a single leaf, a leaf plus its follow-up, or a multi-step scenario. */
export function QuestionRunner({
  question,
  mode,
  seed,
  topicName,
  assists,
  aiFollowUps = true,
  onComplete,
  onStep,
  onActive,
  aidsFor,
  onCommit,
  intercept,
  canAdvance = true,
  interviewer,
  useAi,
  onAiError,
  holdFeedback,
}: RunnerProps) {
  // Steps can grow: an AI interviewer may add one follow-up after a written answer.
  const [steps, setSteps] = useState<Step[]>(() => stepsOf(question));
  const [askedFollowUp, setAskedFollowUp] = useState(false);
  const [answers, setAnswers] = useState<Answered[]>([]);
  const [current, setCurrent] = useState(0);
  const lastRef = useRef<HTMLDivElement>(null);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (current > 0) lastRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, [current]);

  // A new question takes the last one's place: if the player had scrolled past its start to
  // answer the last one (on a phone, nearly always), bring the new question's start into view.
  useEffect(() => {
    const el = rootRef.current;
    if (!el) return;
    const scroller = el.closest('.editor');
    const visibleTop = scroller ? scroller.getBoundingClientRect().top : 0;
    if (el.getBoundingClientRect().top < visibleTop) el.scrollIntoView({ block: 'start' });
  }, []);

  const activeLeaf = steps[current]!.question;
  const fireActive = useEffectEvent((leaf: LeafQuestion, i: number) => onActive?.(leaf, i));
  useEffect(() => {
    fireActive(activeLeaf, current);
  }, [activeLeaf, current]);

  const canFollowUp = (i: number) =>
    aiFollowUps &&
    !askedFollowUp &&
    steps[i]!.role !== 'followUp' &&
    steps[i + 1]?.role !== 'followUp';

  const answer = (i: number, a: Answered) => {
    const next = [...answers];
    next[i] = a;
    setAnswers(next);
    let nextSteps = steps;
    if (a.followUp && canFollowUp(i)) {
      nextSteps = [
        ...steps.slice(0, i + 1),
        { question: a.followUp, role: 'followUp' },
        ...steps.slice(i + 1),
      ];
      setSteps(nextSteps);
      setAskedFollowUp(true);
    }
    onStep?.(i, nextSteps[i]!, a);
    if (i === nextSteps.length - 1)
      onComplete(
        aggregate(
          nextSteps,
          next.map((a) => a.result),
        ),
        next,
      );
  };

  const isScenario = question.type === 'scenario';
  const firstKind = inputKindFor(steps[0]!.question, mode);

  return (
    <div className="runner stack" ref={rootRef}>
      <QuestionMeta
        question={question}
        topicName={topicName}
        kind={isScenario ? undefined : firstKind}
      />
      {isScenario && (
        <div className="scenario stack">
          <Markdown className="question__prompt">{question.prompt}</Markdown>
          {question.table && <DataTableView table={question.table} />}
          {question.code && (
            <CodeBlock code={question.code.source} language={question.code.language} />
          )}
          {question.diagram && <MermaidDiagram source={question.diagram.mermaid} />}
        </div>
      )}
      {steps.slice(0, current + 1).map((step, i) => {
        const done = answers[i];
        const label =
          step.role === 'followUp'
            ? 'Follow-up: the interviewer digs deeper'
            : isScenario
              ? `Step ${steps.slice(0, i + 1).filter((s) => s.role !== 'followUp').length} of ${steps.filter((s) => s.role !== 'followUp').length}`
              : undefined;
        return (
          <div
            key={i}
            ref={i === current ? lastRef : undefined}
            className={i > 0 ? 'runner__step' : undefined}
          >
            <LeafView
              question={step.question}
              mode={mode}
              seed={seed}
              answered={done ?? null}
              onAnswer={(a) => answer(i, a)}
              assists={assists}
              label={label}
              allowFollowUp={canFollowUp(i)}
              aids={aidsFor?.(step.question)}
              onCommit={onCommit && (() => onCommit(step.question))}
              intercept={intercept && ((a) => intercept(step.question, a))}
              interviewer={interviewer}
              useAi={useAi}
              onAiError={onAiError}
              holdFeedback={holdFeedback}
            />
            {done && canAdvance && i === current && i < steps.length - 1 && (
              <div className="row q-next">
                <button className="btn btn--primary" autoFocus onClick={() => setCurrent(i + 1)}>
                  {steps[i + 1]!.role === 'followUp' ? 'Follow-up question →' : 'Next step →'}
                </button>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
