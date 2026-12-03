import { useEffect, useRef } from 'react';
import { bridge } from '@/game/bridge';
import { monsterById } from '@/core/run/data/monsters';
import { personaById } from '@/core/run/data/panel';
import type { RunState } from '@/core/run/types';
import { heroSprite } from '@/game/art/pixelArt';

/** Keeps the Phaser battle viewport in sync with the run, and plays each effect once. */
export function useBattleViewport(run: RunState) {
  const enc = run.encounter;
  const encKey = enc ? `${run.startedAt}:${enc.nodeId ?? 'practice'}` : '';
  const foeKey = enc ? `${encKey}:${enc.foeId}` : '';
  const sprite = enc
    ? enc.kind === 'panel'
      ? (personaById(enc.foeId)?.sprite ?? 'interviewer')
      : (monsterById(enc.foeId)?.sprite ?? 'slime')
    : '';

  useEffect(() => {
    bridge.showScene('Battle');
  }, []);

  const name = enc?.name ?? '';
  const hp = enc?.hp ?? 0;
  const maxHp = enc?.maxHp ?? 0;
  const elite = enc?.nodeType === 'elite';
  const { composure, maxComposure } = run;
  const hero = heroSprite(run.config.classId);
  useEffect(() => {
    if (!foeKey) return;
    bridge.showBattle({
      key: foeKey,
      foe: { name, sprite, hp, maxHp, elite },
      hero: { sprite: hero, composure, maxComposure },
    });
  }, [foeKey, name, sprite, hp, maxHp, elite, hero, composure, maxComposure]);

  // Effects already in the state when the screen opens (e.g. after a reload) are not replayed.
  const seen = useRef<{ key: string; seq: number } | null>(null);
  const fx = enc?.fx;
  useEffect(() => {
    if (!fx) return;
    const last = fx.at(-1)?.seq ?? 0;
    if (!seen.current || seen.current.key !== encKey) {
      // A brand-new encounter has no effects yet; a resumed one keeps its history silent.
      seen.current = { key: encKey, seq: seen.current ? 0 : last };
    }
    for (const e of fx) {
      if (e.seq <= seen.current.seq) continue;
      switch (e.kind) {
        case 'hit':
          bridge.battleHit(e.amount ?? 0, Boolean(e.crit));
          break;
        case 'hurt':
          bridge.battleHurt(e.amount ?? 0, false);
          break;
        case 'blocked':
          bridge.battleHurt(0, true);
          break;
        case 'spell':
          bridge.battleSpell(e.effect ?? '');
          break;
        case 'victory':
          bridge.victory();
          break;
        case 'defeat':
          bridge.defeat();
          break;
      }
    }
    seen.current = { key: encKey, seq: last };
  }, [fx, encKey]);
}
