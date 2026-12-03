import { EventBus, GameEvents } from './EventBus';
import type { NodeType } from '@/core/run/types';
import { playSfx } from '@/core/audio/sfx';

/** What the battle viewport shows. */
export interface BattleView {
  /** Changes when a new foe appears (new encounter or the next panelist). */
  key: string;
  foe: { name: string; sprite: string; hp: number; maxHp: number; elite: boolean };
  hero: { sprite: string; composure: number; maxComposure: number };
}

export interface MapView {
  floors: { id: string; type: NodeType; floor: number; col: number; next: string[] }[][];
  current: string | null;
  visited: string[];
  reachable: string[];
  /** The player's class hero. */
  heroSprite: string;
}

export type SceneKey = 'Title' | 'Battle' | 'Map';

/**
 * React → Phaser commands. The latest scene and views are kept here, so a scene that starts
 * after React sent its view (or a game that boots late) still shows the right thing.
 */
export const latest: { scene: SceneKey; battle: BattleView | null; map: MapView | null } = {
  scene: 'Title',
  battle: null,
  map: null,
};

export const bridge = {
  showScene(scene: SceneKey) {
    if (latest.scene === scene) return;
    latest.scene = scene;
    EventBus.emit(GameEvents.ShowScene, scene);
  },
  showBattle(view: BattleView) {
    latest.battle = view;
    EventBus.emit(GameEvents.BattleSetup, view);
  },
  battleHit(damage: number, crit: boolean) {
    playSfx(crit ? 'crit' : 'hit');
    EventBus.emit(GameEvents.BattleHit, { damage, crit });
  },
  battleHurt(damage: number, blocked: boolean) {
    playSfx(blocked ? 'block' : 'hurt');
    EventBus.emit(GameEvents.BattleHurt, { damage, blocked });
  },
  battleSpell(effect: string) {
    playSfx('spell');
    EventBus.emit(GameEvents.BattleSpell, { effect });
  },
  victory() {
    playSfx('victory');
    EventBus.emit(GameEvents.BattleVictory);
  },
  defeat() {
    playSfx('defeat');
    EventBus.emit(GameEvents.BattleDefeat);
  },
  showMap(view: MapView) {
    latest.map = view;
    EventBus.emit(GameEvents.MapSetup, view);
  },
};
