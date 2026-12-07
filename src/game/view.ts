import type Phaser from 'phaser';
import { reducedMotion } from '@/store/settings';

/**
 * Logical resolution of the viewport banner: scenes lay things out in these units. The height is
 * fixed; the width follows the banner's shape on screen, from a wide desktop strip (480) to a
 * phone held upright (320), so the scene fills the box and sprites stay big on small screens.
 * Picked by `pickViewWidth`; scenes read it when they are created.
 */
export const VIEW_HEIGHT = 150;
export const VIEW_WIDTH_MIN = 320;
export const VIEW_WIDTH_MAX = 480;
export let VIEW_WIDTH = VIEW_WIDTH_MAX;

/** The logical width that fills `parent` at VIEW_HEIGHT, kept between the min and max. */
export function pickViewWidth(parent: HTMLElement): number {
  const { clientWidth: w, clientHeight: h } = parent;
  // Hidden (display: none) or not laid out yet: keep what we have.
  if (!w || !h) return VIEW_WIDTH;
  const fit = Math.round((VIEW_HEIGHT * w) / h);
  VIEW_WIDTH = Math.min(VIEW_WIDTH_MAX, Math.max(VIEW_WIDTH_MIN, fit));
  return VIEW_WIDTH;
}

/**
 * The canvas is drawn this many times larger than the logical size, and every camera zooms in
 * by the same factor. Pixel art stays sharp (nearest-neighbour), and text is rasterised at about
 * the size it is shown, so the browser never blows 10px text up. Picked when the game starts,
 * and again when the banner is resized, from how big it is on screen (see `pickRenderZoom`).
 */
export let RENDER_ZOOM = 2;

/** Enough canvas pixels for the viewport's size on screen, from 2× to 4×. */
export function pickRenderZoom(parent: HTMLElement): number {
  const dpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
  // The canvas is scaled to FIT, so the tighter of the two sides sets its size on screen.
  const shown = Math.min(
    (parent.clientWidth * dpr) / VIEW_WIDTH,
    (parent.clientHeight * dpr) / VIEW_HEIGHT,
  );
  RENDER_ZOOM = Math.min(4, Math.max(2, Math.ceil(shown || 2)));
  return RENDER_ZOOM;
}

/** Text: one font for everything in the viewport, rasterised at the canvas resolution. */
export const VIEW_FONT = '"JetBrains Mono", ui-monospace, monospace';

export function fitCamera(scene: Phaser.Scene) {
  scene.cameras.main.setZoom(RENDER_ZOOM).setOrigin(0, 0).setBackgroundColor('#1a1c2c');
}

/** Text style defaults for the viewport (crisp at any zoom). */
export function textStyle(
  size: number,
  color: string,
  extra: Phaser.Types.GameObjects.Text.TextStyle = {},
): Phaser.Types.GameObjects.Text.TextStyle {
  return {
    fontFamily: VIEW_FONT,
    fontStyle: 'bold',
    fontSize: `${size}px`,
    color,
    stroke: '#1a1c2c',
    strokeThickness: Math.max(2, Math.round(size / 4)),
    resolution: RENDER_ZOOM,
    ...extra,
  };
}

/** True when the player asked for less motion: scenes skip shakes, flashes and idle bobbing. */
export const calm = () => reducedMotion();

/** A looping decorative tween (bobbing, pulsing, drifting), skipped with reduced motion. */
export function ambient(scene: Phaser.Scene, config: Phaser.Types.Tweens.TweenBuilderConfig) {
  if (!calm()) scene.tweens.add(config);
}
