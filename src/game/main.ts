import Phaser from 'phaser';
import { Boot } from './scenes/Boot';
import { Title } from './scenes/Title';
import { BattleScene } from './scenes/BattleScene';
import { MapScene } from './scenes/MapScene';
import type { SceneKey } from './bridge';

import { RENDER_ZOOM, VIEW_HEIGHT, VIEW_WIDTH, pickRenderZoom, pickViewWidth } from './view';

const SCENES: SceneKey[] = ['Title', 'Battle', 'Map'];

export function startGame(parent: HTMLElement): Phaser.Game {
  const width = pickViewWidth(parent);
  const zoom = pickRenderZoom(parent);
  return new Phaser.Game({
    type: Phaser.AUTO,
    parent,
    // Drawn large and scaled to fit: see RENDER_ZOOM.
    width: width * zoom,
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

/**
 * Called when the banner changes size (a phone turned sideways, a window resized): picks the
 * logical width and resolution again and, if either changed, resizes the canvas and restarts
 * the scene on show so it lays itself out again (scenes redraw from the bridge's latest views).
 */
export function fitGame(game: Phaser.Game, parent: HTMLElement) {
  if (!parent.clientWidth || !parent.clientHeight) return;
  const before = { width: VIEW_WIDTH, zoom: RENDER_ZOOM };
  const width = pickViewWidth(parent);
  const zoom = pickRenderZoom(parent);
  if (width === before.width && zoom === before.zoom) {
    game.scale.refresh();
    return;
  }
  game.scale.setGameSize(width * zoom, VIEW_HEIGHT * zoom);
  for (const key of SCENES) {
    if (game.scene.isActive(key) || game.scene.isPaused(key))
      game.scene.getScene(key)?.scene.restart();
  }
}
