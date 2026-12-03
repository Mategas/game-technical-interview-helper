import { useEffect, useState } from 'react';
import { EventBus, GameEvents } from '@/game/EventBus';
import { bridge } from '@/game/bridge';
import { playSfx } from '@/core/audio/sfx';
import { heroSprite } from '@/game/art/pixelArt';
import { BALANCE, NODE_INFO } from '@/core/run/balance';
import { eventById } from '@/core/run/data/events';
import { itemById } from '@/core/run/data/items';
import { mapPosition, restHealFor } from '@/core/run/run';
import type { RunContext, RunState } from '@/core/run/types';
import type { GradeResult } from '@/core/grading/grade';
import type { Question } from '@/core/schema/question';
import { screenForRun, useRun } from '@/store/run';
import { useUi } from '@/store/ui';
import { QuestionRunner } from '../question/QuestionView';
import { verdictOf } from '../question/Feedback';
import { RunHud } from '../run/RunHud';
import { useAbandon, useRunScreen } from './Battle';

/** The on-site map, and the rooms that aren't fights: shop, coffee break, events, item drops. */
export function MapScreen() {
  const { run, ctx, blocker } = useRunScreen();
  const go = useUi((s) => s.go);
  useEffect(() => {
    if (run && (run.status === 'battle' || run.status === 'won' || run.status === 'lost')) {
      go(screenForRun(run));
    }
  }, [run, go]);
  if (blocker || !run || !ctx) return <div className="screen stack">{blocker}</div>;
  return <MapView run={run} ctx={ctx} />;
}

function MapView({ run, ctx }: { run: RunState; ctx: RunContext }) {
  const dispatch = useRun((s) => s.dispatch);
  const go = useUi((s) => s.go);
  const abandon = useAbandon();
  const pos = mapPosition(run);

  const choose = (nodeId: string) => {
    playSfx('select');
    const next = useRun.getState().dispatch({ type: 'chooseNode', nodeId });
    if (next?.status === 'battle') go('battle');
  };

  // Phaser: draw the map and listen for clicks on it.
  const reachableIds = pos.next.map((n) => n.id).join(',');
  useEffect(() => {
    bridge.showScene('Map');
    bridge.showMap({
      floors: run.map.floors.map((row) =>
        row.map((n) => ({ id: n.id, type: n.type, floor: n.floor, col: n.col, next: n.next })),
      ),
      current: run.nodeId,
      visited: run.visited,
      reachable: run.status === 'map' ? reachableIds.split(',').filter(Boolean) : [],
      heroSprite: heroSprite(run.config.classId),
    });
  }, [run.map, run.nodeId, run.visited, run.status, reachableIds, run.config.classId]);
  useEffect(() => {
    const onPick = (id: string) => {
      if (useRun.getState().run?.status === 'map') choose(id);
    };
    EventBus.on(GameEvents.MapNodeSelected, onPick);
    return () => {
      EventBus.off(GameEvents.MapNodeSelected, onPick);
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="screen stack map-screen">
      <RunHud run={run}>{abandon}</RunHud>
      <p className="map-screen__where">
        <strong>{pos.stage}</strong>{' '}
        <span className="dim">
          · floor {Math.max(1, pos.floor)} of {pos.totalFloors}
        </span>
      </p>

      {run.status === 'map' && (
        <section className="stack" aria-label="Where next">
          <h2 className="h2">Where next?</h2>
          <div className="node-choices">
            {pos.next.map((n, i) => {
              const info = NODE_INFO[n.type];
              return (
                <button
                  key={n.id}
                  className={`node-choice node-choice--${n.type}`}
                  autoFocus={i === 0}
                  onClick={() => choose(n.id)}
                >
                  <span className="node-choice__icon" aria-hidden="true">
                    {info.icon}
                  </span>
                  <span className="node-choice__name">{info.name}</span>
                  <span className="small muted">{info.desc}</span>
                </button>
              );
            })}
          </div>
          <p className="small dim">You can also click a glowing room on the map above.</p>
        </section>
      )}
      {run.status === 'shop' && <Shop run={run} />}
      {run.status === 'rest' && <CoffeeBreak run={run} ctx={ctx} />}
      {run.status === 'event' && <EventRoom run={run} ctx={ctx} />}
      {run.status === 'reward' && <ItemReward run={run} />}
      {run.status === 'map' && run.missed.length > 0 && (
        <p className="small dim">
          {run.missed.length} missed question{run.missed.length === 1 ? '' : 's'} so far: review
          them at a ☕ Coffee Break.
        </p>
      )}
      <LeaveButton run={run} onLeave={() => dispatch({ type: 'leaveNode' })} />
    </div>
  );
}

function LeaveButton({ run, onLeave }: { run: RunState; onLeave: () => void }) {
  const can =
    run.status === 'shop' ||
    (run.status === 'rest' && Boolean(run.rest?.done)) ||
    (run.status === 'event' && run.event?.outcome !== null);
  if (!can) return null;
  return (
    <div className="row">
      <button className="btn btn--primary" autoFocus={run.status !== 'shop'} onClick={onLeave}>
        Back to the map →
      </button>
    </div>
  );
}

function Shop({ run }: { run: RunState }) {
  const dispatch = useRun((s) => s.dispatch);
  const shop = run.shop!;
  const heal = BALANCE.shop.heal;
  return (
    <section className="stack room" aria-label="Docs Library">
      <h2 className="h2">📚 Docs Library</h2>
      <p className="muted small">
        Spend kudos on things that help. You have <strong>{run.kudos}</strong> kudos.
      </p>
      <ul className="shop">
        {shop.items.map((offer) => {
          const item = itemById(offer.id)!;
          const sold = shop.sold.includes(offer.id);
          return (
            <li key={offer.id} className="shop__item">
              <span className="shop__icon" aria-hidden="true">
                {item.icon}
              </span>
              <span className="stack shop__text">
                <strong>{item.name}</strong>
                <span className="small muted">{item.desc}</span>
              </span>
              <button
                className="btn btn--small"
                disabled={sold || run.kudos < offer.price}
                onClick={() => {
                  playSfx('coin');
                  dispatch({ type: 'buy', itemId: offer.id });
                }}
              >
                {sold ? 'Bought' : `Buy · ${offer.price} kudos`}
              </button>
            </li>
          );
        })}
        <li className="shop__item">
          <span className="shop__icon" aria-hidden="true">
            🥪
          </span>
          <span className="stack shop__text">
            <strong>Coffee and a snack</strong>
            <span className="small muted">+{Math.round(heal.amount * 100)}% Composure.</span>
          </span>
          <button
            className="btn btn--small"
            disabled={shop.healBought || run.kudos < heal.cost || run.composure >= run.maxComposure}
            onClick={() => {
              playSfx('coin');
              dispatch({ type: 'buyHeal' });
            }}
          >
            {shop.healBought ? 'Eaten' : `Buy · ${heal.cost} kudos`}
          </button>
        </li>
      </ul>
    </section>
  );
}

function CoffeeBreak({ run, ctx }: { run: RunState; ctx: RunContext }) {
  const dispatch = useRun((s) => s.dispatch);
  const rest = run.rest!;
  const [result, setResult] = useState<GradeResult | null>(null);
  const review = rest.reviewId ? ctx.pool.find((q) => q.id === rest.reviewId) : null;
  const canReview = run.missed.some((m) => ctx.pool.some((q) => q.id === m));
  const healPct = Math.round(restHealFor(run) * 100);

  if (review) {
    return (
      <section className="stack room" aria-label="Coffee Break">
        <h2 className="h2">☕ Review a question you missed</h2>
        <QuestionRunner
          question={review}
          mode={run.config.mode}
          seed={run.config.seed + 7}
          topicName={ctx.topicName ?? ((id) => id)}
          assists
          onComplete={(r) => {
            setResult(r);
            dispatch({ type: 'reviewDone', correct: r.correct });
          }}
        />
        {result && (
          <p className={result.correct ? 'good' : 'muted'}>
            {result.correct
              ? `${verdictOf(result).label}: +${BALANCE.rewards.reviewXp} XP, and it's off your list.`
              : 'Still tricky. It stays on your study list.'}
          </p>
        )}
      </section>
    );
  }

  return (
    <section className="stack room" aria-label="Coffee Break">
      <h2 className="h2">☕ Coffee Break</h2>
      {rest.done === 'rest' ? (
        <p className="good">You feel rested. Composure and Focus restored.</p>
      ) : (
        <div className="mode-cards">
          <button className="mode-card" onClick={() => dispatch({ type: 'rest' })}>
            <span className="mode-card__name">Rest</span>
            <span className="small muted">+{healPct}% Composure and full Focus.</span>
          </button>
          <button
            className="mode-card"
            disabled={!canReview}
            onClick={() => dispatch({ type: 'startReview' })}
          >
            <span className="mode-card__name">Review a missed question</span>
            <span className="small muted">
              {canReview
                ? `Answer one you got wrong again: +${BALANCE.rewards.reviewXp} XP if you get it right now.`
                : 'Nothing missed yet.'}
            </span>
          </button>
        </div>
      )}
    </section>
  );
}

function EventRoom({ run, ctx }: { run: RunState; ctx: RunContext }) {
  const dispatch = useRun((s) => s.dispatch);
  const event = eventById(run.event!.id);
  const [asking, setAsking] = useState<number | null>(null);
  if (!event) return null;
  const bonus: Question | undefined = run.event!.bonusId
    ? ctx.pool.find((q) => q.id === run.event!.bonusId)
    : undefined;

  return (
    <section className="stack room" aria-label="Event">
      <h2 className="h2">❓ {event.title}</h2>
      <p>{event.text}</p>
      {run.event!.outcome !== null ? (
        <div className="callout">{run.event!.outcome}</div>
      ) : asking !== null && bonus ? (
        <QuestionRunner
          question={bonus}
          mode={run.config.mode}
          seed={run.config.seed + 3}
          topicName={ctx.topicName ?? ((id) => id)}
          aiFollowUps={false}
          onComplete={(r) =>
            dispatch({ type: 'eventChoice', choice: asking, bonusCorrect: r.correct })
          }
        />
      ) : (
        <div className="stack event-choices">
          {event.choices.map((c, i) => {
            const unavailable = c.bonusQuestion && !bonus;
            return (
              <button
                key={c.label}
                className="btn event-choice"
                disabled={unavailable}
                title={unavailable ? 'No quick question available in this run.' : undefined}
                onClick={() =>
                  c.bonusQuestion ? setAsking(i) : dispatch({ type: 'eventChoice', choice: i })
                }
              >
                {c.label}
                {c.bonusQuestion && <span className="dim small"> (answer a quick question)</span>}
              </button>
            );
          })}
        </div>
      )}
    </section>
  );
}

function ItemReward({ run }: { run: RunState }) {
  const dispatch = useRun((s) => s.dispatch);
  return (
    <section className="stack room" aria-label="Item drop">
      <h2 className="h2">💀 The elite dropped something</h2>
      <p className="muted small">Take one.</p>
      <div className="mode-cards">
        {run.reward!.items.map((id) => {
          const item = itemById(id)!;
          return (
            <button
              key={id}
              className="mode-card"
              onClick={() => dispatch({ type: 'pickItem', itemId: id })}
            >
              <span className="mode-card__name">
                {item.icon} {item.name}
              </span>
              <span className="small muted">{item.desc}</span>
            </button>
          );
        })}
      </div>
      <div className="row">
        <button
          className="btn btn--ghost btn--small"
          onClick={() => dispatch({ type: 'pickItem', itemId: null })}
        >
          Leave them
        </button>
      </div>
    </section>
  );
}
