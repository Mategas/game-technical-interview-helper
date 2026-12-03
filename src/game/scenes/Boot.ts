import Phaser from 'phaser';
import { SPRITES, drawToCanvas } from '../art/pixelArt';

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
    this.scene.start('Title');
  }
}
