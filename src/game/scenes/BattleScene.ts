import Phaser from 'phaser';
import { EventBus, GameEvents } from '../EventBus';
import { latest, type BattleView } from '../bridge';

const FONT = '"Pixelify Sans", monospace';

const SPELL_COLOURS: Record<string, number> = {
  eliminate: 0xf4f4f4,
  hint: 0xffcd75,
  clarify: 0x73eff7,
  time: 0x41a6f6,
  heal: 0xa7f070,
  shield: 0x3b5dc9,
  focus: 0xb13e53,
  retry: 0x94b0c2,
  crit: 0xef7d57,
};

interface Bar {
  bg: Phaser.GameObjects.Rectangle;
  fill: Phaser.GameObjects.Rectangle;
  label: Phaser.GameObjects.Text;
  width: number;
}

/** The battle viewport: the hero on the left, the foe on the right, bars and hit effects. */
export class BattleScene extends Phaser.Scene {
  private hero!: Phaser.GameObjects.Image;
  private foe: Phaser.GameObjects.Image | null = null;
  private foeKey = '';
  private heroBar!: Bar;
  private foeBar!: Bar;
  private foeName!: Phaser.GameObjects.Text;
  private heroX = 0;
  private foeX = 0;
  private groundY = 0;

  constructor() {
    super('Battle');
  }

  create() {
    const { width, height } = this.scale;
    this.cameras.main.setBackgroundColor('#1a1c2c');
    this.groundY = height - 26;
    this.heroX = width * 0.24;
    this.foeX = width * 0.74;
    this.foe = null;
    this.foeKey = '';

    // Office backdrop: windows below the bars (so their labels stay readable), then the floor.
    for (let i = 0; i < 6; i++) {
      this.add.rectangle(20 + i * 80, 48, 56, 40, 0x222b4a).setOrigin(0, 0);
      this.add.rectangle(20 + i * 80 + 27, 48, 2, 40, 0x1a1c2c).setOrigin(0, 0);
    }
    this.add.rectangle(0, this.groundY, width, height - this.groundY, 0x333c57).setOrigin(0, 0);
    this.add.rectangle(0, this.groundY, width, 2, 0x566c86).setOrigin(0, 0);

    this.hero = this.add.image(this.heroX, this.groundY - 24, 'hero').setScale(3);
    this.tweens.add({
      targets: this.hero,
      y: this.hero.y - 2,
      duration: 600,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.easeInOut',
    });

    this.heroBar = this.makeBar(this.heroX - 50, 8, 100, 0xa7f070, 'Composure');
    this.foeBar = this.makeBar(this.foeX - 50, 8, 100, 0xb13e53, '');
    this.foeName = this.add
      .text(this.foeX, 28, '', {
        fontFamily: FONT,
        fontSize: '10px',
        color: '#f4f4f4',
        stroke: '#1a1c2c',
        strokeThickness: 3,
      })
      .setOrigin(0.5, 0)
      .setResolution(2);

    const onSetup = (v: BattleView) => this.setup(v);
    const onHit = (e: { damage: number; crit: boolean }) => this.hit(e.damage, e.crit);
    const onHurt = (e: { damage: number; blocked: boolean }) => this.hurt(e.damage, e.blocked);
    const onSpell = (e: { effect: string }) => this.spell(e.effect);
    const onVictory = () => this.victory();
    const onDefeat = () => this.defeat();
    EventBus.on(GameEvents.BattleSetup, onSetup);
    EventBus.on(GameEvents.BattleHit, onHit);
    EventBus.on(GameEvents.BattleHurt, onHurt);
    EventBus.on(GameEvents.BattleSpell, onSpell);
    EventBus.on(GameEvents.BattleVictory, onVictory);
    EventBus.on(GameEvents.BattleDefeat, onDefeat);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      EventBus.off(GameEvents.BattleSetup, onSetup);
      EventBus.off(GameEvents.BattleHit, onHit);
      EventBus.off(GameEvents.BattleHurt, onHurt);
      EventBus.off(GameEvents.BattleSpell, onSpell);
      EventBus.off(GameEvents.BattleVictory, onVictory);
      EventBus.off(GameEvents.BattleDefeat, onDefeat);
    });

    if (latest.battle) this.setup(latest.battle);
    EventBus.emit(GameEvents.SceneReady, this);
  }

  private makeBar(x: number, y: number, width: number, colour: number, label: string): Bar {
    const bg = this.add
      .rectangle(x, y, width, 7, 0x1a1c2c)
      .setOrigin(0, 0)
      .setStrokeStyle(1, 0x566c86);
    const fill = this.add.rectangle(x + 1, y + 1, width - 2, 5, colour).setOrigin(0, 0);
    const text = this.add
      .text(x + width / 2, y + 9, label, {
        fontFamily: FONT,
        fontSize: '8px',
        color: '#94b0c2',
        stroke: '#1a1c2c',
        strokeThickness: 2,
      })
      .setOrigin(0.5, 0)
      .setResolution(2);
    return { bg, fill, label: text, width };
  }

  private setBar(bar: Bar, value: number, max: number, label: string) {
    const ratio = max > 0 ? Phaser.Math.Clamp(value / max, 0, 1) : 0;
    this.tweens.add({ targets: bar.fill, width: (bar.width - 2) * ratio, duration: 250 });
    bar.label.setText(label);
  }

  private setup(v: BattleView) {
    if (v.key !== this.foeKey) {
      this.foeKey = v.key;
      this.foe?.destroy();
      const scale = v.foe.elite ? 4 : 3;
      this.foe = this.add
        .image(this.scale.width + 40, this.groundY - 8 * scale, v.foe.sprite)
        .setScale(scale)
        .setFlipX(false);
      this.tweens.add({ targets: this.foe, x: this.foeX, duration: 450, ease: 'Back.easeOut' });
      this.tweens.add({
        targets: this.foe,
        y: this.foe.y - 3,
        duration: 700,
        yoyo: true,
        repeat: -1,
        ease: 'Sine.easeInOut',
        delay: 450,
      });
      this.hero.setAngle(0).setAlpha(1);
      this.foeName.setText(v.foe.name);
    }
    this.setBar(this.foeBar, v.foe.hp, v.foe.maxHp, `${v.foe.hp} / ${v.foe.maxHp}`);
    this.setBar(
      this.heroBar,
      v.hero.composure,
      v.hero.maxComposure,
      `Composure ${v.hero.composure} / ${v.hero.maxComposure}`,
    );
  }

  private float(x: number, y: number, text: string, colour: string, big = false) {
    const t = this.add
      .text(x, y, text, {
        fontFamily: FONT,
        fontSize: big ? '16px' : '12px',
        color: colour,
        stroke: '#1a1c2c',
        strokeThickness: 3,
      })
      .setOrigin(0.5)
      .setResolution(2);
    this.tweens.add({
      targets: t,
      y: y - 26,
      alpha: 0,
      duration: 900,
      ease: 'Cubic.easeOut',
      onComplete: () => t.destroy(),
    });
  }

  private flash(target: Phaser.GameObjects.Image, colour: number) {
    target.setTint(colour).setTintMode(Phaser.TintModes.FILL);
    this.time.delayedCall(90, () => {
      if (target.active) target.clearTint().setTintMode(Phaser.TintModes.MULTIPLY);
    });
  }

  private hit(damage: number, crit: boolean) {
    const foe = this.foe;
    this.tweens.add({ targets: this.hero, x: this.heroX + 36, duration: 110, yoyo: true });
    this.time.delayedCall(110, () => {
      if (!foe?.active) return;
      this.flash(foe, crit ? 0xffcd75 : 0xffffff);
      this.tweens.add({ targets: foe, x: this.foeX + 6, duration: 50, yoyo: true, repeat: 2 });
      this.float(
        foe.x,
        foe.y - 30,
        crit ? `CRIT −${damage}` : `−${damage}`,
        crit ? '#ffcd75' : '#f4f4f4',
        crit,
      );
      if (crit) this.cameras.main.shake(120, 0.008);
    });
  }

  private hurt(damage: number, blocked: boolean) {
    if (this.foe?.active) {
      this.tweens.add({ targets: this.foe, x: this.foeX - 30, duration: 110, yoyo: true });
    }
    this.time.delayedCall(110, () => {
      if (blocked) {
        this.float(this.hero.x, this.hero.y - 34, 'BLOCKED', '#73eff7');
        this.flash(this.hero, 0x41a6f6);
        return;
      }
      this.flash(this.hero, 0xb13e53);
      this.cameras.main.shake(150, 0.01);
      this.float(this.hero.x, this.hero.y - 34, `−${damage}`, '#ef7d57');
    });
  }

  private spell(effect: string) {
    const colour = SPELL_COLOURS[effect] ?? 0xf4f4f4;
    for (let i = 0; i < 10; i++) {
      const angle = (i / 10) * Math.PI * 2;
      const p = this.add.rectangle(this.hero.x, this.hero.y, 3, 3, colour);
      this.tweens.add({
        targets: p,
        x: this.hero.x + Math.cos(angle) * 34,
        y: this.hero.y + Math.sin(angle) * 26,
        alpha: 0,
        duration: 520,
        ease: 'Cubic.easeOut',
        onComplete: () => p.destroy(),
      });
    }
    const css = `#${colour.toString(16).padStart(6, '0')}`;
    this.float(this.hero.x, this.hero.y - 40, effect.toUpperCase(), css);
  }

  private victory() {
    const foe = this.foe;
    if (foe?.active) {
      this.tweens.killTweensOf(foe);
      this.tweens.add({ targets: foe, alpha: 0, y: foe.y + 10, angle: 20, duration: 600 });
    }
    this.tweens.add({
      targets: this.hero,
      y: this.hero.y - 12,
      duration: 160,
      yoyo: true,
      repeat: 1,
    });
    this.float(this.scale.width / 2, 60, 'VICTORY', '#a7f070', true);
  }

  private defeat() {
    this.tweens.killTweensOf(this.hero);
    this.tweens.add({
      targets: this.hero,
      angle: -90,
      alpha: 0.5,
      y: this.groundY - 10,
      duration: 700,
    });
    this.float(this.scale.width / 2, 60, 'COMPOSURE LOST', '#ef7d57', true);
  }
}
