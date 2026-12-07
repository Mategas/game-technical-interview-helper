import { itemById } from '@/core/run/data/items';
import type { RunState } from '@/core/run/types';

/** Composure, Focus, kudos, XP and items: shown on the map and in battle. */
export function RunHud({ run, children }: { run: RunState; children?: React.ReactNode }) {
  const ratio = run.maxComposure ? run.composure / run.maxComposure : 0;
  return (
    <div className="run-hud" role="group" aria-label="Your status">
      <div className="run-hud__stat" title="Composure: your health. At 0 the interview is over.">
        <span className="run-hud__label">
          ♥ <span className="run-hud__word">Composure</span>
        </span>
        <div
          className={`meter meter--composure ${ratio <= 0.3 ? 'meter--low' : ''}`}
          role="meter"
          aria-label="Composure"
          aria-valuemin={0}
          aria-valuemax={run.maxComposure}
          aria-valuenow={run.composure}
        >
          <div className="meter__fill" style={{ width: `${ratio * 100}%` }} />
        </div>
        <span className="run-hud__value" data-testid="composure">
          {run.composure}/{run.maxComposure}
        </span>
      </div>
      <div className="run-hud__stat" title="Focus: spent on spells. +1 after each win.">
        <span className="run-hud__label">
          ✦ <span className="run-hud__word">Focus</span>
        </span>
        <span
          className="pips"
          role="img"
          aria-label={`Focus ${run.focus} of ${run.maxFocus}`}
          data-testid="focus"
        >
          {Array.from({ length: run.maxFocus }, (_, i) => (
            <span key={i} className={`pip ${i < run.focus ? 'pip--on' : ''}`} aria-hidden="true" />
          ))}
        </span>
      </div>
      <div className="run-hud__stat" title="Kudos: spend them in the Docs Library.">
        <span className="run-hud__label">
          ⬡ <span className="run-hud__word">Kudos</span>
        </span>
        <span className="run-hud__value" data-testid="kudos">
          {run.kudos}
        </span>
      </div>
      <div className="run-hud__stat" title="XP earned this run.">
        <span className="run-hud__label">XP</span>
        <span className="run-hud__value">{run.xp}</span>
      </div>
      {run.streak > 1 && (
        <div className="run-hud__stat" title="Correct answers in a row: each adds damage.">
          <span className="run-hud__label">
            🔥 <span className="run-hud__word">Streak</span>
          </span>
          <span className="run-hud__value">×{run.streak}</span>
        </div>
      )}
      {run.items.length > 0 && (
        <div className="run-hud__items" role="group" aria-label="Items">
          {run.items.map((id) => {
            const item = itemById(id);
            return (
              <span
                key={id}
                className={`item-chip ${item?.curse ? 'item-chip--curse' : ''}`}
                title={item ? `${item.name}: ${item.desc}` : id}
              >
                {item?.icon ?? '?'}
                <span className="sr-only">{item?.name}</span>
              </span>
            );
          })}
        </div>
      )}
      <div className="run-hud__spacer" />
      {children}
    </div>
  );
}
