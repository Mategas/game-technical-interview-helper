import { useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core';
import {
  SortableContext,
  arrayMove,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import type { ChoiceOption, LeafQuestion } from '@/core/schema/question';
import type { PlayerResponse } from '@/core/grading/grade';
import { CodeBlock } from '../common/CodeBlock';
import { MermaidDiagram } from '../common/MermaidDiagram';
import { Markdown } from '../common/Markdown';

type Q<T extends LeafQuestion['type']> = Extract<LeafQuestion, { type: T }>;

export interface InputProps<T extends LeafQuestion['type']> {
  question: Q<T>;
  /** Display order (indices into the original arrays). */
  order: number[];
  /** Option indices removed by the "eliminate" spell. */
  eliminated?: readonly number[];
  graded: PlayerResponse | null;
  onSubmit: (r: PlayerResponse) => void;
}

function SubmitBar({
  disabled,
  onSubmit,
  children,
}: {
  disabled?: boolean;
  onSubmit: () => void;
  children?: ReactNode;
}) {
  return (
    <div className="row q-submit">
      {children}
      <button className="btn btn--primary" disabled={disabled} onClick={onSubmit}>
        Submit answer ⏎
      </button>
    </div>
  );
}

/** Number keys 1-9 pick options; Enter submits. */
function useOptionKeys(
  count: number,
  onPick: (i: number) => void,
  onEnter: () => void,
  active: boolean,
) {
  useEffect(() => {
    if (!active) return;
    const handler = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)) return;
      const n = Number(e.key);
      if (Number.isInteger(n) && n >= 1 && n <= count) {
        e.preventDefault();
        onPick(n - 1);
      } else if (e.key === 'Enter' && !(target?.tagName === 'BUTTON')) {
        onEnter();
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [count, onPick, onEnter, active]);
}

function optionState(
  opt: ChoiceOption,
  selected: boolean,
  graded: boolean,
): 'correct' | 'wrong' | 'missed' | 'selected' | '' {
  if (!graded) return selected ? 'selected' : '';
  if (opt.correct && selected) return 'correct';
  if (!opt.correct && selected) return 'wrong';
  if (opt.correct && !selected) return 'missed';
  return '';
}

// ---------------------------------------------------------------------------
// Options (single + multi choice, diagram/fix options)
// ---------------------------------------------------------------------------

export function OptionList({
  options,
  order,
  multi,
  selected,
  onToggle,
  graded,
  eliminated = [],
  name,
}: {
  options: ChoiceOption[];
  order: number[];
  multi: boolean;
  selected: number[];
  onToggle: (i: number) => void;
  graded: boolean;
  eliminated?: readonly number[];
  name: string;
}) {
  return (
    <div className="options" role={multi ? 'group' : 'radiogroup'} aria-label={name}>
      {order.map((i, pos) => {
        const opt = options[i]!;
        const isSel = selected.includes(i);
        const gone = eliminated.includes(i) && !graded;
        const state = optionState(opt, isSel, graded);
        return (
          <button
            key={i}
            type="button"
            role={multi ? 'checkbox' : 'radio'}
            aria-checked={isSel}
            className={`option option--${state} ${gone ? 'option--eliminated' : ''}`}
            disabled={graded || gone}
            onClick={() => onToggle(i)}
          >
            <span className="option__key">{pos + 1}</span>
            <span className="option__mark" aria-hidden="true">
              {multi ? (isSel ? '☑' : '☐') : isSel ? '◉' : '○'}
            </span>
            <span className="option__text">
              <Markdown>{opt.text}</Markdown>
            </span>
            {graded && state === 'correct' && <span className="option__verdict">✓</span>}
            {graded && state === 'wrong' && <span className="option__verdict">✗</span>}
            {graded && state === 'missed' && <span className="option__verdict">✓ missed</span>}
          </button>
        );
      })}
    </div>
  );
}

export function ChoiceInput({
  question,
  order,
  eliminated,
  graded,
  onSubmit,
}: InputProps<'single_choice' | 'multi_choice'>) {
  const multi = question.type === 'multi_choice';
  const [selected, setSelected] = useState<number[]>(() =>
    graded?.kind === 'single_choice'
      ? [graded.selected]
      : graded?.kind === 'multi_choice'
        ? graded.selected
        : [],
  );
  const toggle = (i: number) => {
    if (graded || eliminated?.includes(i)) return;
    setSelected((s) => (multi ? (s.includes(i) ? s.filter((x) => x !== i) : [...s, i]) : [i]));
  };
  // An option removed by a spell after it was picked no longer counts as picked.
  const live = graded ? selected : selected.filter((i) => !eliminated?.includes(i));
  const submit = () => {
    if (!live.length || graded) return;
    onSubmit(
      multi
        ? { kind: 'multi_choice', selected: live }
        : { kind: 'single_choice', selected: live[0]! },
    );
  };
  useOptionKeys(order.length, (pos) => toggle(order[pos]!), submit, !graded);
  return (
    <>
      {multi && !graded && <p className="dim small">Select all that apply.</p>}
      <OptionList
        options={question.options}
        order={order}
        multi={multi}
        selected={live}
        onToggle={toggle}
        graded={Boolean(graded)}
        eliminated={eliminated}
        name="Answer options"
      />
      {!graded && <SubmitBar disabled={!live.length} onSubmit={submit} />}
    </>
  );
}

// ---------------------------------------------------------------------------
// True / false
// ---------------------------------------------------------------------------

export function TrueFalseInput({ question, graded, onSubmit }: InputProps<'true_false'>) {
  const picked = graded?.kind === 'true_false' ? graded.value : null;
  const submit = (value: boolean) => !graded && onSubmit({ kind: 'true_false', value });
  useOptionKeys(
    2,
    (i) => submit(i === 0),
    () => undefined,
    !graded,
  );
  return (
    <div className="tf">
      {[true, false].map((v, i) => {
        let state = '';
        if (graded) state = v === question.answer ? 'correct' : picked === v ? 'wrong' : '';
        return (
          <button
            key={String(v)}
            className={`option tf__btn option--${state}`}
            disabled={Boolean(graded)}
            onClick={() => submit(v)}
          >
            <span className="option__key">{i + 1}</span>
            <span className="tf__label">{v ? 'True' : 'False'}</span>
          </button>
        );
      })}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Spot the bug
// ---------------------------------------------------------------------------

export function SpotTheBugInput({
  question,
  order,
  eliminated,
  graded,
  onSubmit,
}: InputProps<'spot_the_bug'>) {
  const g = graded?.kind === 'spot_the_bug' ? graded : null;
  const [lines, setLines] = useState<number[]>(g?.lines ?? []);
  const [fix, setFix] = useState<number | undefined>(g?.fix);
  const toggleLine = (n: number) =>
    !graded && setLines((s) => (s.includes(n) ? s.filter((x) => x !== n) : [...s, n]));
  const needsFix = Boolean(question.fix);
  const ready = lines.length > 0 && (!needsFix || fix !== undefined);
  const submit = () => ready && !graded && onSubmit({ kind: 'spot_the_bug', lines, fix });

  return (
    <>
      <CodeBlock
        code={question.code.source}
        language={question.code.language}
        onLineClick={graded ? undefined : toggleLine}
        selectedLines={lines}
        correctLines={graded ? question.bugLines : []}
        wrongLines={graded ? lines.filter((l) => !question.bugLines.includes(l)) : []}
      />
      {question.fix && (
        <div className="stack">
          <p className="muted small">…and how would you fix it?</p>
          <OptionList
            options={question.fix.options}
            order={order}
            multi={false}
            selected={fix === undefined || eliminated?.includes(fix) ? [] : [fix]}
            onToggle={(i) => !graded && !eliminated?.includes(i) && setFix(i)}
            graded={Boolean(graded)}
            eliminated={eliminated}
            name="Fix options"
          />
        </div>
      )}
      {!graded && (
        <SubmitBar disabled={!ready} onSubmit={submit}>
          <span className="dim small">
            {lines.length
              ? `Selected line${lines.length > 1 ? 's' : ''} ${[...lines].sort((a, b) => a - b).join(', ')}`
              : 'Click a line in the code'}
          </span>
        </SubmitBar>
      )}
    </>
  );
}

// ---------------------------------------------------------------------------
// Diagram review
// ---------------------------------------------------------------------------

export function DiagramInput({
  question,
  order,
  eliminated,
  graded,
  onSubmit,
}: InputProps<'diagram_review'>) {
  const g = graded?.kind === 'diagram_review' ? graded : null;
  const clickMode = Boolean(question.faultyNodes?.length);
  const [nodes, setNodes] = useState<string[]>(g?.nodes ?? []);
  const [option, setOption] = useState<number | undefined>(g?.option);
  const toggleNode = (id: string) =>
    !graded && setNodes((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));
  const ready = clickMode ? nodes.length > 0 : option !== undefined;
  const submit = () =>
    ready &&
    !graded &&
    onSubmit({ kind: 'diagram_review', nodes: clickMode ? nodes : undefined, option });
  const faulty = question.faultyNodes ?? [];
  return (
    <>
      <MermaidDiagram
        source={question.diagram.mermaid}
        onNodeClick={clickMode && !graded ? toggleNode : undefined}
        selectedNodes={nodes}
        correctNodes={graded ? faulty : []}
        wrongNodes={graded ? nodes.filter((n) => !faulty.includes(n)) : []}
      />
      {!clickMode && question.options && (
        <OptionList
          options={question.options}
          order={order}
          multi={false}
          selected={option === undefined ? [] : [option]}
          onToggle={(i) => !graded && setOption(i)}
          graded={Boolean(graded)}
          eliminated={eliminated}
          name="What is wrong?"
        />
      )}
      {!graded && (
        <SubmitBar disabled={!ready} onSubmit={submit}>
          {clickMode && (
            <span className="dim small">
              {nodes.length
                ? `Selected: ${nodes.join(', ')}`
                : 'Click the faulty step in the diagram'}
            </span>
          )}
        </SubmitBar>
      )}
    </>
  );
}

// ---------------------------------------------------------------------------
// Ordering
// ---------------------------------------------------------------------------

function SortableItem({
  id,
  text,
  index,
  total,
  state,
  disabled,
  onMove,
}: {
  id: number;
  text: string;
  index: number;
  total: number;
  state: string;
  disabled: boolean;
  onMove: (from: number, to: number) => void;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id,
    disabled,
  });
  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={`order-item order-item--${state} ${isDragging ? 'order-item--dragging' : ''}`}
    >
      <span
        className="order-item__handle"
        {...attributes}
        {...listeners}
        aria-label={`Drag "${text}"`}
      >
        ⋮⋮
      </span>
      <span className="order-item__pos">{index + 1}.</span>
      <span className="order-item__text">{text}</span>
      {!disabled && (
        <span className="order-item__moves">
          <button
            className="btn btn--ghost btn--small"
            aria-label={`Move "${text}" up`}
            disabled={index === 0}
            onClick={() => onMove(index, index - 1)}
          >
            ↑
          </button>
          <button
            className="btn btn--ghost btn--small"
            aria-label={`Move "${text}" down`}
            disabled={index === total - 1}
            onClick={() => onMove(index, index + 1)}
          >
            ↓
          </button>
        </span>
      )}
    </li>
  );
}

export function OrderingInput({
  question,
  order: initial,
  graded,
  onSubmit,
}: InputProps<'ordering'>) {
  const [order, setOrder] = useState<number[]>(
    graded?.kind === 'ordering' ? graded.order : initial,
  );
  const sensors = useSensors(
    useSensor(PointerSensor),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );
  const move = (from: number, to: number) => setOrder((o) => arrayMove(o, from, to));
  const onDragEnd = (e: DragEndEvent) => {
    if (!e.over || e.active.id === e.over.id) return;
    move(order.indexOf(Number(e.active.id)), order.indexOf(Number(e.over.id)));
  };
  return (
    <>
      <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
        <SortableContext items={order} strategy={verticalListSortingStrategy}>
          <ol className="order-list">
            {order.map((itemIndex, pos) => (
              <SortableItem
                key={itemIndex}
                id={itemIndex}
                text={question.items[itemIndex]!}
                index={pos}
                total={order.length}
                disabled={Boolean(graded)}
                state={graded ? (itemIndex === pos ? 'correct' : 'wrong') : ''}
                onMove={move}
              />
            ))}
          </ol>
        </SortableContext>
      </DndContext>
      {graded && (
        <div className="callout small">
          <strong>Correct order:</strong>
          <ol>
            {question.items.map((t) => (
              <li key={t}>{t}</li>
            ))}
          </ol>
        </div>
      )}
      {!graded && <SubmitBar onSubmit={() => onSubmit({ kind: 'ordering', order })} />}
    </>
  );
}

// ---------------------------------------------------------------------------
// Matching
// ---------------------------------------------------------------------------

export function MatchingInput({ question, order, graded, onSubmit }: InputProps<'matching'>) {
  const [assignment, setAssignment] = useState<(number | null)[]>(
    graded?.kind === 'matching' ? graded.assignment : question.pairs.map(() => null),
  );
  const complete = assignment.every((a) => a !== null);
  const used = new Set(assignment.filter((a): a is number => a !== null));
  return (
    <>
      <div className="matching">
        {question.pairs.map((pair, leftIndex) => {
          const value = assignment[leftIndex];
          const state = graded ? (value === leftIndex ? 'correct' : 'wrong') : '';
          return (
            <div key={leftIndex} className={`matching__row matching__row--${state}`}>
              <div className="matching__left">{pair.left}</div>
              <select
                aria-label={`Match for ${pair.left}`}
                value={value ?? ''}
                disabled={Boolean(graded)}
                onChange={(e) => {
                  const v = e.target.value === '' ? null : Number(e.target.value);
                  setAssignment((a) => a.map((x, i) => (i === leftIndex ? v : x)));
                }}
              >
                <option value="">— choose —</option>
                {order.map((rightIndex) => (
                  <option
                    key={rightIndex}
                    value={rightIndex}
                    disabled={used.has(rightIndex) && value !== rightIndex}
                  >
                    {question.pairs[rightIndex]!.right}
                  </option>
                ))}
              </select>
              {graded && value !== leftIndex && (
                <div className="matching__answer small">✓ {pair.right}</div>
              )}
            </div>
          );
        })}
      </div>
      {!graded && (
        <SubmitBar
          disabled={!complete}
          onSubmit={() => onSubmit({ kind: 'matching', assignment })}
        />
      )}
    </>
  );
}

// ---------------------------------------------------------------------------
// Fill the blank
// ---------------------------------------------------------------------------

export function FillBlankInput({ question, graded, onSubmit }: InputProps<'fill_blank'>) {
  const [text, setText] = useState(graded?.kind === 'fill_blank' ? graded.text : '');
  const submit = () => text.trim() && !graded && onSubmit({ kind: 'fill_blank', text });
  const accepted = useMemo(() => question.accepted.join(' / '), [question.accepted]);
  return (
    <>
      <div className="row">
        <input
          type="text"
          aria-label="Your answer"
          placeholder="Type the missing word…"
          value={text}
          disabled={Boolean(graded)}
          autoFocus
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && submit()}
          style={{ maxWidth: 420 }}
        />
        {!graded && (
          <button className="btn btn--primary" disabled={!text.trim()} onClick={submit}>
            Submit ⏎
          </button>
        )}
      </div>
      {graded && <p className="small muted">Accepted: {accepted}</p>}
    </>
  );
}
