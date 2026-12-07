import Phaser from 'phaser';
import { EventBus, GameEvents } from '../EventBus';
import { GUILD_HEROES } from '../art/pixelArt';
import { VIEW_HEIGHT, VIEW_WIDTH, ambient, fitCamera } from '../view';

/** Main-menu backdrop: the party walks the corridor while bugs drift by. */
export class Title extends Phaser.Scene {
  constructor() {
    super('Title');
  }

  create() {
    const width = VIEW_WIDTH;
    const height = VIEW_HEIGHT;
    fitCamera(this);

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
      ambient(this, {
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

    // The party: one hero from each guild.
    GUILD_HEROES.forEach((key, i) => {
      const hero = this.add.image(width * 0.1 + i * 34, height - 38, key).setScale(2);
      ambient(this, {
        targets: hero,
        y: hero.y - 3,
        duration: 400,
        yoyo: true,
        repeat: -1,
        delay: i * 100,
      });
    });

    // As many monsters as fit on the right (all five on a wide banner, fewer on a phone).
    const room = Math.floor((width - 20 - width * 0.55) / 34) + 1;
    const monsters = ['slime', 'ghost', 'bat', 'golem-teal', 'slime-red'].slice(0, room);
    monsters.forEach((key, i) => {
      const m = this.add.image(width * 0.55 + i * 34, height - 38, key).setScale(2);
      ambient(this, {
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
