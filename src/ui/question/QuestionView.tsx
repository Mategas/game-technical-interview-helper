import { useEffect, useMemo, useRef, useState } from 'react';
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
import { WrittenAnswer } from './WrittenAnswer';
import { Feedback } from './Feedback';

export interface Answered {
  response: PlayerResponse;
  result: GradeResult;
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

interface LeafProps {
  question: LeafQuestion;
  mode: AnswerMode;
  seed: number;
  answered: Answered | null;
  onAnswer: (a: Answered) => void;
  /** Show hint/clarify buttons (study mode). */
  assists?: boolean;
  eliminated?: readonly number[];
  label?: string;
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
}: LeafProps) {
  const kind = inputKindFor(q, mode);
  const order = useMemo(() => displayOrder(q, seed), [q, seed]);
  const graded = answered?.response ?? null;
  const submit = (response: PlayerResponse) =>
    onAnswer({ response, result: gradeResponse(q, response) });

  let input: React.ReactNode;
  if (kind === 'rubric') {
    input = <WrittenAnswer question={q} mode={mode} graded={graded} onSubmit={submit} />;
  } else {
    const common = { order, eliminated, graded, onSubmit: submit };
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
        input = <WrittenAnswer question={q} mode={mode} graded={graded} onSubmit={submit} />;
    }
  }

  return (
    <article className="question stack" data-question-id={q.id} data-input-kind={kind}>
      {label && <div className="question__label">{label}</div>}
      <Markdown className="question__prompt">{promptFor(q, kind)}</Markdown>
      <Context q={q} kind={kind} />
      {assists && !answered && <Assists q={q} />}
      {/* key: reset input state when the question changes */}
      <div key={q.id}>{input}</div>
      {answered && (
        <Feedback
          question={q}
          result={answered.result}
          showModelAnswer={answered.response.kind !== 'rubric'}
        />
      )}
    </article>
  );
}

interface RunnerProps {
  question: Question;
  mode: AnswerMode;
  seed: number;
  topicName: (id: string) => string;
  assists?: boolean;
  /** Called once, when the last step has been answered. */
  onComplete: (result: GradeResult, steps: Answered[]) => void;
}

/** Runs a whole question: a single leaf, a leaf plus its follow-up, or a multi-step scenario. */
export function QuestionRunner({
  question,
  mode,
  seed,
  topicName,
  assists,
  onComplete,
}: RunnerProps) {
  const steps = useMemo(() => stepsOf(question), [question]);
  const [answers, setAnswers] = useState<Answered[]>([]);
  const [current, setCurrent] = useState(0);
  const lastRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (current > 0) lastRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, [current]);

  const answer = (i: number, a: Answered) => {
    const next = [...answers];
    next[i] = a;
    setAnswers(next);
    if (i === steps.length - 1)
      onComplete(
        aggregate(
          steps,
          next.map((a) => a.result),
        ),
        next,
      );
  };

  const isScenario = question.type === 'scenario';
  const firstKind = inputKindFor(steps[0]!.question, mode);

  return (
    <div className="runner stack">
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
        const label = isScenario
          ? `Step ${i + 1} of ${steps.length}`
          : step.role === 'followUp'
            ? 'Follow-up: the interviewer digs deeper'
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
            />
            {done && i === current && i < steps.length - 1 && (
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
