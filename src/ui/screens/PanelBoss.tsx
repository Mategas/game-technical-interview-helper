import { useEffect, useState } from 'react';
import type { AnswerMode } from '@/core/grading/grade';
import type { LeafQuestion, Question } from '@/core/schema/question';
import { stepsOf } from '@/core/question/flow';
import { BALANCE } from '@/core/run/balance';
import { PERSONAS, personaById } from '@/core/run/data/panel';
import { currentQuestion } from '@/core/run/run';
import type { RunContext, RunState } from '@/core/run/types';
import { screenForRun, useRun } from '@/store/run';
import { useAiLink } from '@/store/aiLink';
import { useUi } from '@/store/ui';
import { providerInfo } from '@/core/ai/catalog';
import { LeafView, QuestionMeta, QuestionRunner, type Answered } from '../question/QuestionView';
import { verdictOf } from '../question/Feedback';
import { RunHud } from '../run/RunHud';
import { SpellBar } from '../run/SpellBar';
import { BattleLog } from '../run/BattleLog';
import { useBattleViewport } from '../run/useBattleViewport';
import { Clock, useAbandon, useTurn } from './Battle';

/** A seed for the live AI interview: a single question (a scenario's first step, in context). */
function seedLeaf(q: Question | LeafQuestion): LeafQuestion {
  if (q.type === 'scenario') {
    const first = q.steps[0]!;
    return { ...first, prompt: `${q.prompt.trim()}\n\n${first.prompt}` };
  }
  return stepsOf(q)[0]!.question;
}

/**
 * The final panel: three interviewers in turn. With an AI connected it can be a live interview
 * (seed question, then follow-ups on your actual answers); otherwise authored questions.
 */
export function PanelBoss({ run, ctx }: { run: RunState; ctx: RunContext }) {
  const enc = run.encounter!;
  const panel = enc.panel!;
  const dispatch = useRun((s) => s.dispatch);
  const go = useUi((s) => s.go);
  const aiConfig = useAiLink((s) => s.config);
  useBattleViewport(run);
  const abandon = useAbandon();
  const live = panel.ai;
  // Live interviews are answered in your own words (spoken in a Spoken run).
  const mode: AnswerMode = live
    ? run.config.mode === 'spoken'
      ? 'spoken'
      : 'written'
    : run.config.mode;
  const turn = useTurn(run, ctx, mode);
  const persona = personaById(enc.foeId);
  const topicName = ctx.topicName ?? ((id: string) => id);
  const lastResult = run.results.at(-1);
  const [answered, setAnswered] = useState<{ turn: number; a: Answered } | null>(null);

  if (!panel.started) {
    return (
      <div className="screen stack panel-intro">
        <RunHud run={run}>{abandon}</RunHud>
        <h1 className="screen__title">👑 The final panel</h1>
        <p className="muted">
          Three interviewers, one after the other. Convince each one (bring their doubt to zero)
          within {BALANCE.panelist.maxExchanges} answers, or they move on unconvinced and it costs
          you composure.
        </p>
        <ol className="persona-list">
          {PERSONAS.map((p) => {
            const boss = p.id === 'bar-raiser' ? ctx.packBoss : undefined;
            return (
              <li key={p.id} className="persona-card">
                <strong>{boss?.name ?? p.name}</strong>
                <span className="small muted">{boss?.flavor ?? p.intro}</span>
              </li>
            );
          })}
        </ol>
        {run.panelIntel.length > 0 && (
          <p className="small">
            <span className="dim">Your tip from the team:</span> they like{' '}
            {run.panelIntel.map(topicName).join(' and ')}.
          </p>
        )}
        {aiConfig ? (
          <div className="mode-cards" role="group" aria-label="How to run the panel">
            <button className="mode-card" onClick={() => dispatch({ type: 'panelAi', ai: true })}>
              <span className="mode-card__name">◎ Live AI interview</span>
              <span className="small muted">
                Answer in your own words. Each interviewer grades you in their own style with{' '}
                {providerInfo(aiConfig.kind).name} and asks up to {BALANCE.panelist.maxFollowUps}{' '}
                follow-ups on what you actually said. About 6–9 requests.
              </span>
            </button>
            <button className="mode-card" onClick={() => dispatch({ type: 'panelAi', ai: false })}>
              <span className="mode-card__name">Authored questions</span>
              <span className="small muted">
                Questions from the bank or your pack, with their written follow-ups.
              </span>
            </button>
          </div>
        ) : (
          <div className="row">
            <button
              className="btn btn--primary"
              autoFocus
              onClick={() => dispatch({ type: 'panelAi', ai: false })}
            >
              Enter the room
            </button>
            <button className="btn btn--ghost btn--small" onClick={() => go('ai')}>
              Connect an AI for a live interview
            </button>
          </div>
        )}
      </div>
    );
  }

  const q = currentQuestion(run, ctx);
  const isFollowUp = Boolean(enc.adhoc);
  const leaf = q && live ? seedLeaf(q) : null;
  const done = answered?.turn === enc.turn ? answered.a : null;
  const doubt = enc.maxHp ? Math.round((enc.hp / enc.maxHp) * 100) : 0;

  const onLiveAnswer = (a: Answered) => {
    if (!leaf) return;
    setAnswered({ turn: enc.turn, a });
    turn.hooks.onStep(0, { question: leaf, role: isFollowUp ? 'followUp' : 'main' }, a);
    if (a.followUp) dispatch({ type: 'panelFollowUp', question: a.followUp });
    dispatch({ type: 'questionDone', questionId: leaf.id, result: a.result });
  };

  const finish = () => {
    const next = dispatch({ type: 'endEncounter' });
    if (next) go(screenForRun(next));
  };

  return (
    <div className="screen stack battle panel">
      <RunHud run={run}>{abandon}</RunHud>
      <header className="battle__head">
        <div className="battle__foe">
          <span className="badge">
            👑 Panel {Math.min(panel.persona + 1, panel.personas.length)} of {panel.personas.length}
          </span>
          <strong className="battle__foe-name">{enc.name}</strong>
          <span
            className="battle__hp"
            data-testid="foe-hp"
            title="Doubt: bring it to zero to convince them"
          >
            doubt {doubt}%
          </span>
          <span className="small dim">
            answer{' '}
            {Math.min(panel.exchanges + (enc.questionDone ? 0 : 1), BALANCE.panelist.maxExchanges)}{' '}
            of {BALANCE.panelist.maxExchanges}
          </span>
          {live && <span className="badge badge--accent">◎ live</span>}
        </div>
        {turn.timer && enc.outcome === 'fighting' && !enc.questionDone && !panel.personaDone && (
          <Clock timer={turn.timer} />
        )}
      </header>

      {panel.verdicts.length > 0 && (
        <ul className="verdicts">
          {panel.verdicts.map((v, i) => (
            <li key={i} className={v.convinced ? 'good' : 'bad'}>
              {v.convinced ? '✓' : '✗'} <strong>{v.persona}</strong>: {v.line}
            </li>
          ))}
        </ul>
      )}
      {panel.aiError && (
        <div className="callout callout--warn small">
          The live interview stopped ({panel.aiError}). The rest of the panel uses written questions
          and you grade yourself.
        </div>
      )}
      {persona && enc.asked.length <= 1 && !isFollowUp && !panel.personaDone && (
        <p className="battle__intro muted">{persona.intro}</p>
      )}

      <SpellBar run={run} spells={turn.spells} leaf={turn.leaf} mode={mode} onCast={turn.cast} />

      {q ? (
        live && leaf ? (
          <div className="runner stack" key={enc.turn}>
            <QuestionMeta question={leaf} topicName={topicName} kind="rubric" />
            {isFollowUp && <div className="question__label">{enc.name} follows up</div>}
            <LiveLeaf
              key={enc.turn}
              leaf={leaf}
              mode={mode}
              seed={run.config.seed + enc.turn}
              answered={done}
              onAnswer={onLiveAnswer}
              turn={turn}
              interviewer={{
                persona: {
                  name: enc.name,
                  role: persona?.role ?? 'Interviewer',
                  style:
                    persona?.id === 'bar-raiser' && ctx.packBoss
                      ? `${persona.style} ${ctx.packBoss.flavor}`
                      : (persona?.style ?? ''),
                },
                history: panel.history,
              }}
              allowFollowUp={
                panel.followUps < BALANCE.panelist.maxFollowUps &&
                panel.exchanges < BALANCE.panelist.maxExchanges - 1
              }
              onAiError={(message) => dispatch({ type: 'panelAiFailed', message })}
            />
          </div>
        ) : (
          q && (
            <QuestionRunner
              key={enc.turn}
              question={q as Question}
              mode={mode}
              seed={run.config.seed + enc.turn}
              topicName={topicName}
              useAi={!panel.aiError}
              aiFollowUps={!panel.aiError}
              onComplete={(result) => dispatch({ type: 'questionDone', questionId: q.id, result })}
              {...turn.hooks}
            />
          )
        )
      ) : null}

      {enc.outcome === 'fighting' && panel.personaDone && (
        <section
          className={`outcome ${panel.personaDone === 'convinced' ? 'outcome--won' : 'outcome--lost'}`}
        >
          <p>
            <strong>{enc.name}</strong>: {panel.verdicts.at(-1)?.line}
          </p>
          <button
            className="btn btn--primary"
            autoFocus
            onClick={() => dispatch({ type: 'nextQuestion' })}
          >
            {panel.persona + 1 < panel.personas.length
              ? 'Next interviewer →'
              : 'Finish the panel →'}
          </button>
        </section>
      )}

      {enc.outcome === 'fighting' && !panel.personaDone && enc.questionDone && (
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
            {panel.pendingFollowUp ? `${enc.name} has a follow-up →` : 'Next question →'}
          </button>
        </div>
      )}

      {enc.outcome === 'won' && (
        <section className="outcome outcome--won" aria-label="Victory">
          <h2 className="h2">The panel is over</h2>
          <p>
            {panel.verdicts.filter((v) => v.convinced).length} of {panel.personas.length}{' '}
            interviewers convinced, and you kept your composure.
          </p>
          <button className="btn btn--primary" autoFocus onClick={finish}>
            Open the envelope →
          </button>
        </section>
      )}
      {enc.outcome === 'lost' && (
        <section className="outcome outcome--lost" aria-label="Defeat">
          <h2 className="h2">Composure lost</h2>
          <p className="muted">The panel thanks you for your time.</p>
          <button className="btn btn--primary" autoFocus onClick={finish}>
            See results
          </button>
        </section>
      )}

      <BattleLog lines={enc.log} />
    </div>
  );
}

/** One live exchange: the leaf, graded by the AI as the current interviewer. */
function LiveLeaf({
  leaf,
  mode,
  seed,
  answered,
  onAnswer,
  turn,
  interviewer,
  allowFollowUp,
  onAiError,
}: {
  leaf: LeafQuestion;
  mode: AnswerMode;
  seed: number;
  answered: Answered | null;
  onAnswer: (a: Answered) => void;
  turn: ReturnType<typeof useTurn>;
  interviewer: React.ComponentProps<typeof LeafView>['interviewer'];
  allowFollowUp: boolean;
  onAiError: (message: string) => void;
}) {
  const { onActive, onCommit, aidsFor } = turn.hooks;
  // Tell the turn which leaf is on screen (starts the clock).
  useEffect(() => {
    onActive(leaf, 0);
  }, [leaf.id]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <LeafView
      question={leaf}
      mode={mode}
      seed={seed}
      answered={answered}
      onAnswer={onAnswer}
      aids={aidsFor(leaf)}
      onCommit={onCommit}
      interviewer={interviewer}
      allowFollowUp={allowFollowUp}
      onAiError={onAiError}
    />
  );
}
