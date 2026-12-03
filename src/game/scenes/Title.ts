import Phaser from 'phaser';
import { EventBus, GameEvents } from '../EventBus';

/** Main-menu backdrop: the hero walks the corridor while bugs drift by. */
export class Title extends Phaser.Scene {
  constructor() {
    super('Title');
  }

  create() {
    const { width, height } = this.scale;
    this.cameras.main.setBackgroundColor('#1a1c2c');

    // Starfield of "log lines"
    for (let i = 0; i < 40; i++) {
      const line = this.add
        .rectangle(
          Phaser.Math.Between(0, width),
          Phaser.Math.Between(0, height - 40),
          Phaser.Math.Between(6, 30),
          1,
          0x333c57,
        )
        .setOrigin(0, 0.5);
      this.tweens.add({
        targets: line,
        x: -40,
        duration: Phaser.Math.Between(6000, 14000),
        repeat: -1,
        onRepeat: () => {
          line.x = width + 10;
          line.y = Phaser.Math.Between(0, height - 40);
        },
      });
    }

    // Floor
    this.add.rectangle(0, height - 22, width, 22, 0x29366f).setOrigin(0, 0);
    this.add.rectangle(0, height - 22, width, 2, 0x3b5dc9).setOrigin(0, 0);

    const hero = this.add.image(width * 0.3, height - 38, 'hero').setScale(2);
    this.tweens.add({ targets: hero, y: hero.y - 3, duration: 400, yoyo: true, repeat: -1 });

    const monsters = ['slime', 'ghost', 'bat', 'golem-teal', 'slime-red'];
    monsters.forEach((key, i) => {
      const m = this.add.image(width * 0.55 + i * 34, height - 38, key).setScale(2);
      this.tweens.add({
        targets: m,
        y: m.y - (key.startsWith('bat') || key === 'ghost' ? 10 : 2),
        duration: 500 + i * 90,
        yoyo: true,
        repeat: -1,
        ease: 'Sine.easeInOut',
      });
    });

    EventBus.emit(GameEvents.SceneReady, this);
  }
}
