import Phaser from 'phaser';
import { Boot } from './scenes/Boot';
import { Title } from './scenes/Title';
import { BattleScene } from './scenes/BattleScene';
import { MapScene } from './scenes/MapScene';

/** Logical resolution of the viewport banner; scaled to fit its container. */
export const VIEW_WIDTH = 480;
export const VIEW_HEIGHT = 150;

export function startGame(parent: HTMLElement): Phaser.Game {
  return new Phaser.Game({
    type: Phaser.AUTO,
    parent,
    width: VIEW_WIDTH,
    height: VIEW_HEIGHT,
    pixelArt: true,
    backgroundColor: '#1a1c2c',
    scale: {
      mode: Phaser.Scale.FIT,
      autoCenter: Phaser.Scale.CENTER_BOTH,
    },
    audio: { noAudio: true },
    banner: false,
    scene: [Boot, Title, BattleScene, MapScene],
  });
}
