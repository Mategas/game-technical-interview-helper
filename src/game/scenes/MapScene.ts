import Phaser from 'phaser';
import { EventBus, GameEvents } from '../EventBus';
import { VIEW_HEIGHT, VIEW_WIDTH, ambient, fitCamera } from '../view';
import { latest, type MapView } from '../bridge';

/** The on-site map, left to right: nodes as icons, paths between them, the way ahead pulsing. */
export class MapScene extends Phaser.Scene {
  private layer: Phaser.GameObjects.Container | null = null;

  constructor() {
    super('Map');
  }

  create() {
    fitCamera(this);
    const onSetup = (v: MapView) => this.draw(v);
    EventBus.on(GameEvents.MapSetup, onSetup);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      EventBus.off(GameEvents.MapSetup, onSetup);
      this.layer = null;
    });
    if (latest.map) this.draw(latest.map);
    EventBus.emit(GameEvents.SceneReady, this);
  }

  private draw(v: MapView) {
    this.layer?.destroy();
    this.tweens.killAll();
    const layer = this.add.container(0, 0);
    this.layer = layer;
    const width = VIEW_WIDTH;
    const height = VIEW_HEIGHT;
    const cols = v.floors.length;
    const marginX = 22;
    const stepX = cols > 1 ? (width - marginX * 2) / (cols - 1) : 0;
    const pos = new Map<string, { x: number; y: number }>();
    v.floors.forEach((row, f) => {
      const stepY = height / (row.length + 1);
      row.forEach((n, i) => pos.set(n.id, { x: marginX + f * stepX, y: stepY * (i + 1) }));
    });

    const visited = new Set(v.visited);
    const reachable = new Set(v.reachable);
    const g = this.add.graphics();
    layer.add(g);
    for (const row of v.floors) {
      for (const n of row) {
        const a = pos.get(n.id)!;
        for (const id of n.next) {
          const b = pos.get(id)!;
          const travelled = visited.has(n.id) && visited.has(id);
          const ahead = n.id === v.current && reachable.has(id);
          g.lineStyle(travelled ? 2 : 1, travelled ? 0xffcd75 : ahead ? 0x73eff7 : 0x333c57, 1);
          g.lineBetween(a.x, a.y, b.x, b.y);
        }
      }
    }

    for (const row of v.floors) {
      for (const n of row) {
        const p = pos.get(n.id)!;
        const isNext = reachable.has(n.id);
        const isHere = n.id === v.current;
        const done = visited.has(n.id) && !isHere;
        const ring = this.add.circle(p.x, p.y, 9, isHere ? 0xffcd75 : 0x29366f);
        ring.setStrokeStyle(1, isNext ? 0x73eff7 : 0x566c86);
        const icon = this.add
          .image(p.x, p.y, `node-${n.type}`)
          .setScale(n.type === 'panel' ? 2 : 1.5);
        icon.setAlpha(done ? 0.35 : isNext || isHere ? 1 : 0.7);
        ring.setAlpha(done ? 0.5 : 1);
        layer.add([ring, icon]);
        if (isNext) {
          // A hit circle larger than the ring, for fingers.
          ring.setInteractive({
            hitArea: new Phaser.Geom.Circle(ring.radius, ring.radius, ring.radius + 6),
            hitAreaCallback: Phaser.Geom.Circle.Contains,
            useHandCursor: true,
          });
          ring.on('pointerdown', () => EventBus.emit(GameEvents.MapNodeSelected, n.id));
          ambient(this, {
            targets: [ring, icon],
            scale: { from: ring.scale, to: ring.scale * 1.15 },
            duration: 500,
            yoyo: true,
            repeat: -1,
          });
        }
      }
    }

    if (v.current) {
      const here = pos.get(v.current)!;
      const hero = this.add.image(here.x, here.y - 16, v.heroSprite).setScale(1);
      layer.add(hero);
      ambient(this, { targets: hero, y: hero.y - 2, duration: 400, yoyo: true, repeat: -1 });
    }
  }
}
