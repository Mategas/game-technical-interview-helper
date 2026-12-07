import { useEffect, useMemo, useRef, useState } from 'react';
import type { GradeResult } from '@/core/grading/grade';
import type { LeafQuestion, Question } from '@/core/schema/question';
import { inputKindFor } from '@/core/question/flow';
import { NODE_INFO } from '@/core/run/balance';
import { timeLimit } from '@/core/run/combat';
import { monsterById } from '@/core/run/data/monsters';
import { itemById } from '@/core/run/data/items';
import { currentQuestion } from '@/core/run/run';
import { aidsFor, runSpells } from '@/core/run/spells';
import type { Encounter, RunContext, RunState, SpellDef } from '@/core/run/types';
import { screenForRun, useRun } from '@/store/run';
import { useUi } from '@/store/ui';
import { QuestionRunner, type Answered } from '../question/QuestionView';
import { verdictOf } from '../question/Feedback';
import { RunHud } from '../run/RunHud';
import { SpellBar } from '../run/SpellBar';
import { BattleLog } from '../run/BattleLog';
import { formatClock, useSoftTimer } from '../run/useSoftTimer';
import { useBattleViewport } from '../run/useBattleViewport';
import { PanelBoss } from './PanelBoss';

/** Loads the pool for a saved run, or explains why there's nothing to show. */
export function useRunScreen() {
  const run = useRun((s) => s.run);
  const ctx = useRun((s) => s.ctx);
  const loading = useRun((s) => s.loading);
  const error = useRun((s) => s.error);
  const hydrated = useRun((s) => s.hydrated);
  const prepare = useRun((s) => s.prepare);
  const hydrate = useRun((s) => s.hydrate);
  useEffect(() => {
    void hydrate();
  }, [hydrate]);
  useEffect(() => {
    if (run && !ctx && !loading && !error) void prepare();
  }, [run, ctx, loading, error, prepare]);

  let blocker: React.ReactNode = null;
  if (!run) blocker = hydrated ? <NoRun /> : <p className="dim">Loading…</p>;
  else if (!ctx)
    blocker = error ? (
      <div className="callout callout--bad">
        Couldn&apos;t load this run: {error}{' '}
        <button className="btn btn--small" onClick={() => void prepare()}>
          Retry
        </button>
      </div>
    ) : (
      <p className="dim">Loading the questions for this run…</p>
    );
  return { run, ctx, blocker };
}

function NoRun() {
  const go = useUi((s) => s.go);
  return (
    <div className="stack">
      <p className="muted">There is no run in progress.</p>
      <div className="row">
        <button className="btn btn--primary" onClick={() => go('create')}>
          ▶ New run
        </button>
      </div>
    </div>
  );
}

export function Battle() {
  const { run, ctx, blocker } = useRunScreen();
  const go = useUi((s) => s.go);
  const enc = run?.encounter;
  useEffect(() => {
    if (run && !run.encounter) go(screenForRun(run));
  }, [run, go]);

  if (blocker || !run || !ctx) return <div className="screen stack">{blocker}</div>;
  if (!enc) return null;
  return enc.kind === 'panel' ? (
    <PanelBoss run={run} ctx={ctx} />
  ) : (
    <MonsterBattle run={run} ctx={ctx} />
  );
}

interface ActiveStep {
  turn: number;
  leaf: LeafQuestion;
  index: number;
  /** Answered, or committed (checking a written answer): the clock stops. */
  done: boolean;
}

/** Shared by monster battles and the panel: the clock, spells, and resolving each answer. */
export function useTurn(run: RunState, ctx: RunContext, mode: RunState['config']['mode']) {
  const enc = run.encounter!;
  const dispatch = useRun((s) => s.dispatch);
  const [active, setActive] = useState<ActiveStep | null>(null);
  const cur = active && active.turn === enc.turn ? active : null;
  const stepResults = useRef<{ turn: number; results: GradeResult[] }>({ turn: -1, results: [] });
  const spells = useMemo(() => runSpells(run, ctx.spell), [run, ctx]);

  // A fight that ends mid-scenario still records the question.
  useEffect(() => {
    const r = stepResults.current;
    const id = enc.questionId ?? enc.adhoc?.id;
    const cutShort = enc.outcome !== 'fighting' || Boolean(enc.panel?.personaDone);
    if (cutShort && !enc.questionDone && r.turn === enc.turn && r.results.length && id) {
      const correct = r.results.every((x) => x.correct);
      const score = r.results.reduce((s, x) => s + x.score, 0) / r.results.length;
      dispatch({ type: 'questionDone', questionId: id, result: { score, correct, notes: [] } });
    }
  }, [
    enc.outcome,
    enc.panel?.personaDone,
    enc.questionDone,
    enc.turn,
    enc.questionId,
    enc.adhoc,
    dispatch,
  ]);

  const timed = run.config.pacing === 'interview';
  const extra = cur ? aidsFor(enc, cur.leaf.id).extraTime : 0;
  const limit = cur ? timeLimit(cur.leaf, mode, run.items, enc.nodeType) + extra : 0;
  const running =
    timed && Boolean(cur) && !cur!.done && enc.outcome === 'fighting' && !enc.questionDone;
  const remaining = useSoftTimer(`${enc.turn}:${cur?.index ?? -1}`, limit, running, () => {
    if (cur) dispatch({ type: 'timeout', leaf: cur.leaf });
  });

  const cast = (spell: SpellDef) => {
    if (cur && !cur.done) dispatch({ type: 'castSpell', spellId: spell.id, leaf: cur.leaf, mode });
  };

  const hooks = {
    onActive: (leaf: LeafQuestion, index: number) =>
      setActive({ turn: enc.turn, leaf, index, done: false }),
    onCommit: () => setActive((a) => a && { ...a, done: true }),
    onStep: (
      _i: number,
      step: { question: LeafQuestion; role: 'main' | 'step' | 'followUp' },
      a: Answered,
    ) => {
      if (stepResults.current.turn !== enc.turn)
        stepResults.current = { turn: enc.turn, results: [] };
      stepResults.current.results.push(a.result);
      setActive((x) => x && { ...x, done: true });
      dispatch({
        type: 'answer',
        leaf: step.question,
        role: step.role,
        mode,
        result: a.result,
        answerText: a.response.kind === 'rubric' ? a.response.text : undefined,
      });
    },
    aidsFor: (leaf: LeafQuestion) => aidsFor(enc, leaf.id),
    intercept: (leaf: LeafQuestion, a: Answered) => {
      const live = useRun.getState().run?.encounter;
      if (!a.result.correct && live?.retry && inputKindFor(leaf, mode) !== 'rubric') {
        dispatch({ type: 'retryUsed', leaf });
        setActive((x) => x && { ...x, done: false });
        return true;
      }
      return false;
    },
    canAdvance: enc.outcome === 'fighting' && !enc.panel?.personaDone,
  };

  return {
    spells,
    leaf: cur && !cur.done && enc.outcome === 'fighting' ? cur.leaf : null,
    timer: timed && cur ? { remaining, limit, running } : null,
    cast,
    hooks,
  };
}

export function Clock({
  timer,
}: {
  timer: { remaining: number; limit: number; running: boolean };
}) {
  const over = timer.remaining <= 0;
  const low = !over && timer.remaining <= 10;
  return (
    <span
      className={`clock ${over ? 'clock--over' : low ? 'clock--low' : ''} ${timer.running ? '' : 'clock--paused'}`}
      title={
        over ? 'Over time: the interviewer got impatient. You can still answer.' : 'Soft timer'
      }
      data-testid="clock"
    >
      ⏱ {formatClock(timer.remaining)}
    </span>
  );
}

export function useAbandon() {
  const dispatch = useRun((s) => s.dispatch);
  const go = useUi((s) => s.go);
  const [confirming, setConfirming] = useState(false);
  const button = confirming ? (
    <span className="row">
      <span className="small warn">End the run here?</span>
      <button
        className="btn btn--danger btn--small"
        onClick={() => {
          dispatch({ type: 'abandon' });
          go('results');
        }}
      >
        Give up
      </button>
      <button className="btn btn--ghost btn--small" onClick={() => setConfirming(false)}>
        Keep going
      </button>
    </span>
  ) : (
    <button className="btn btn--ghost btn--small" onClick={() => setConfirming(true)}>
      ⚑ <span className="give-up__word">Give up</span>
    </button>
  );
  return button;
}

function MonsterBattle({ run, ctx }: { run: RunState; ctx: RunContext }) {
  const enc = run.encounter!;
  const dispatch = useRun((s) => s.dispatch);
  const go = useUi((s) => s.go);
  const mode = run.config.mode;
  const q = currentQuestion(run, ctx) as Question | null;
  const monster = monsterById(enc.foeId);
  const turn = useTurn(run, ctx, mode);
  const abandon = useAbandon();
  useBattleViewport(run);
  const topicName = ctx.topicName ?? ((id: string) => id);
  const node = NODE_INFO[enc.nodeType];
  const lastResult = run.results.at(-1);

  const finish = () => {
    const next = dispatch({ type: 'endEncounter' });
    if (next) go(screenForRun(next));
  };

  return (
    <div className="screen stack battle">
      <RunHud run={run}>{abandon}</RunHud>

      <header className="battle__head">
        <div className="battle__foe">
          <span className="badge" title={node.desc}>
            {node.icon} {node.name}
          </span>
          <strong className="battle__foe-name">{enc.name}</strong>
          <span className="battle__hp" data-testid="foe-hp">
            {enc.hp} / {enc.maxHp} HP
          </span>
          {enc.shield && <span className="badge badge--accent">🛡 shielded</span>}
          {enc.crit && <span className="badge badge--accent">✸ crit ready</span>}
          {enc.retry && <span className="badge badge--accent">↶ retry ready</span>}
        </div>
        {turn.timer && enc.outcome === 'fighting' && !enc.questionDone && (
          <Clock timer={turn.timer} />
        )}
      </header>
      {enc.asked.length <= 1 && monster && enc.outcome === 'fighting' && (
        <p className="battle__intro muted">{monster.intro}</p>
      )}

      <SpellBar run={run} spells={turn.spells} leaf={turn.leaf} mode={mode} onCast={turn.cast} />

      {q ? (
        <QuestionRunner
          key={enc.turn}
          question={q}
          mode={mode}
          seed={run.config.seed + enc.turn}
          topicName={topicName}
          onComplete={(result) => dispatch({ type: 'questionDone', questionId: q.id, result })}
          {...turn.hooks}
        />
      ) : (
        <div className="callout callout--warn">No question could be drawn for this encounter.</div>
      )}

      {enc.outcome === 'fighting' && enc.questionDone && (
        <div className="row q-next">
          {lastResult && (
            <span className={`badge badge--${verdictOf(lastResult).tone}`}>
              {verdictOf(lastResult).label}
            </span>
          )}
          <button
            className="btn btn--primary"
            autoFocus
            onClick={() => dispatch({ type: 'nextQuestion' })}
          >
            Next question →
          </button>
        </div>
      )}

      {enc.outcome !== 'fighting' && <Outcome enc={enc} onContinue={finish} />}

      <BattleLog lines={enc.log} />
    </div>
  );
}

function Outcome({ enc, onContinue }: { enc: Encounter; onContinue: () => void }) {
  if (enc.outcome === 'lost') {
    return (
      <section className="outcome outcome--lost" aria-label="Defeat">
        <h2 className="h2">Composure lost</h2>
        <p className="muted">
          {enc.name} got the better of you this time. Every question you missed is on your study
          list.
        </p>
        <button className="btn btn--primary" autoFocus onClick={onContinue}>
          See results
        </button>
      </section>
    );
  }
  const r = enc.rewards;
  return (
    <section className="outcome outcome--won" aria-label="Victory">
      <h2 className="h2">Victory: {enc.name} defeated</h2>
      {r && (
        <ul className="row outcome__rewards">
          <li className="badge badge--good">+{r.kudos} kudos</li>
          <li className="badge badge--good">+{r.xp} XP</li>
          {r.focus > 0 && <li className="badge badge--good">+{r.focus} Focus</li>}
          {r.heal > 0 && <li className="badge badge--good">+{r.heal} Composure 🍅</li>}
          {r.items.length > 0 && (
            <li className="badge badge--accent">
              Item drop: {r.items.map((i) => itemById(i)?.name).join(' or ')}
            </li>
          )}
        </ul>
      )}
      <button className="btn btn--primary" autoFocus onClick={onContinue}>
        Continue →
      </button>
    </section>
  );
}
