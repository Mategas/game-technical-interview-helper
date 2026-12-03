import Phaser from 'phaser';

/**
 * The single channel between React (all text UI) and Phaser (map + battle viewport).
 * React emits commands ("play this animation"), Phaser emits notifications
 * ("the player clicked map node X", "scene ready").
 */
export const EventBus = new Phaser.Events.EventEmitter();

export const GameEvents = {
  SceneReady: 'scene-ready',
  ShowScene: 'show-scene',
  // battle
  BattleSetup: 'battle:setup',
  BattleHit: 'battle:hit',
  BattleHurt: 'battle:hurt',
  BattleSpell: 'battle:spell',
  BattleVictory: 'battle:victory',
  BattleDefeat: 'battle:defeat',
  // map
  MapSetup: 'map:setup',
  MapNodeSelected: 'map:node-selected',
} as const;
