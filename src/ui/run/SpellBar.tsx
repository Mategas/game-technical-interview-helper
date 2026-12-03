import { useEffect, useEffectEvent } from 'react';
import type { AnswerMode } from '@/core/grading/grade';
import type { LeafQuestion } from '@/core/schema/question';
import { EFFECT_INFO, castCheck, effectDesc, spellRank } from '@/core/run/spells';
import { RANKS, rankName } from '@/core/progress/mastery';
import type { RunState, SpellDef } from '@/core/run/types';

/**
 * Equipped spells and soft skills. Alt+1…9 casts (plain number keys already pick options).
 */
export function SpellBar({
  run,
  spells,
  leaf,
  mode,
  onCast,
}: {
  run: RunState;
  spells: SpellDef[];
  /** The question the spells would act on; null when nothing can be cast. */
  leaf: LeafQuestion | null;
  mode: AnswerMode;
  onCast: (spell: SpellDef) => void;
}) {
  const checks = spells.map((s) =>
    leaf
      ? castCheck(run, s, leaf, mode)
      : ({ ok: false, reason: 'Only during a question.' } as const),
  );
  const onKey = useEffectEvent((e: KeyboardEvent) => {
    if (!e.altKey || e.ctrlKey || e.metaKey) return;
    const m = /^Digit([1-9])$/.exec(e.code);
    if (!m) return;
    const i = Number(m[1]) - 1;
    const spell = spells[i];
    if (!spell) return;
    e.preventDefault();
    if (checks[i]?.ok) onCast(spell);
  });
  useEffect(() => {
    const handler = (e: KeyboardEvent) => onKey(e);
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, []);

  return (
    <div className="spell-bar" role="toolbar" aria-label="Spells">
      {spells.map((s, i) => {
        const c = checks[i]!;
        const info = EFFECT_INFO[s.effect];
        const rank = spellRank(run, s);
        const desc = effectDesc(s.effect, rank);
        const free = c.ok && c.cost === 0;
        const level = s.soft ? ' Soft skill.' : ` ${rankName(rank)} (topic mastery).`;
        const title = `${s.name} (Alt+${i + 1}): ${desc}${level}\n${s.flavor}${c.ok ? '' : `\n${c.reason}`}`;
        return (
          <button
            key={s.id}
            className={`spell ${s.soft ? 'spell--soft' : ''} ${free ? 'spell--free' : ''}`}
            disabled={!c.ok}
            title={title}
            aria-keyshortcuts={i < 9 ? `Alt+${i + 1}` : undefined}
            onClick={() => onCast(s)}
          >
            <span className="spell__icon" aria-hidden="true">
              {info.icon}
            </span>
            <span className="spell__name">{s.name}</span>
            <span className="sr-only">: {desc}</span>
            {rank > 0 && (
              <span className="spell__rank" aria-hidden="true" title={rankName(rank)}>
                {RANKS[rank]!.icon}
              </span>
            )}
            <span className="spell__cost" aria-hidden="true">
              {free ? 'free' : c.ok ? `${c.cost}✦` : ''}
            </span>
            {i < 9 && (
              <kbd className="spell__key" aria-hidden="true">
                {i + 1}
              </kbd>
            )}
          </button>
        );
      })}
    </div>
  );
}
