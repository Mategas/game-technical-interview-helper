import Phaser from 'phaser';
import { SPRITES, drawToCanvas } from '../art/pixelArt';
import { EventBus, GameEvents } from '../EventBus';
import { latest, type SceneKey } from '../bridge';
import { VIEW_FONT } from '../view';

const SCENES: SceneKey[] = ['Title', 'Battle', 'Map'];

/** Stops whatever runs and starts `key` (restarting it if it already runs, to reset it). */
function switchTo(game: Phaser.Game, key: SceneKey) {
  for (const k of SCENES) if (k !== key && game.scene.isActive(k)) game.scene.stop(k);
  if (game.scene.isActive(key)) return;
  game.scene.start(key);
}

/** Generates all placeholder textures, then hands over to the title scene. */
export class Boot extends Phaser.Scene {
  constructor() {
    super('Boot');
  }

  create() {
    for (const [key, def] of Object.entries(SPRITES)) {
      if (!this.textures.exists(key)) this.textures.addCanvas(key, drawToCanvas(def, 1));
    }
    // 1x1 white pixel for particles / bars
    if (!this.textures.exists('pixel')) {
      const c = document.createElement('canvas');
      c.width = c.height = 2;
      const ctx = c.getContext('2d');
      if (ctx) {
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, 2, 2);
      }
      this.textures.addCanvas('pixel', c);
    }
    const game = this.game;
    let alive = true;
    game.events.once(Phaser.Core.Events.DESTROY, () => (alive = false));
    // Canvas text is drawn once: wait for the web font so it isn't drawn in the fallback.
    // Scene changes asked for meanwhile are kept in `latest`, so nothing is lost.
    const fonts = typeof document !== 'undefined' ? document.fonts : undefined;
    const ready = fonts
      ? Promise.race([
          fonts.load(`bold 10px ${VIEW_FONT}`),
          new Promise((resolve) => setTimeout(resolve, 1500)),
        ]).catch(() => undefined)
      : Promise.resolve();
    void ready.then(() => {
      if (!alive) return;
      const onShow = (key: SceneKey) => switchTo(game, key);
      EventBus.on(GameEvents.ShowScene, onShow);
      game.events.once(Phaser.Core.Events.DESTROY, () =>
        EventBus.off(GameEvents.ShowScene, onShow),
      );
      switchTo(game, latest.scene);
    });
  }
}
