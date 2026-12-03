import Phaser from 'phaser';
import { Boot } from './scenes/Boot';
import { Title } from './scenes/Title';
import { BattleScene } from './scenes/BattleScene';
import { MapScene } from './scenes/MapScene';

import { VIEW_HEIGHT, VIEW_WIDTH, pickRenderZoom } from './view';

export function startGame(parent: HTMLElement): Phaser.Game {
  const zoom = pickRenderZoom(parent);
  return new Phaser.Game({
    type: Phaser.AUTO,
    parent,
    // Drawn large and scaled to fit: see RENDER_ZOOM.
    width: VIEW_WIDTH * zoom,
    height: VIEW_HEIGHT * zoom,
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
