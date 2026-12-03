import { useMemo } from 'react';
import { SPRITES, drawToCanvas } from '@/game/art/pixelArt';

const cache = new Map<string, string>();

function spriteUrl(key: string): string {
  const hit = cache.get(key);
  if (hit !== undefined) return hit;
  const def = SPRITES[key];
  let url = '';
  try {
    url = def ? drawToCanvas(def, 1).toDataURL() : '';
  } catch {
    // No canvas (tests): show nothing.
  }
  cache.set(key, url);
  return url;
}

/** One of the game's pixel-art sprites in the page, scaled up without blurring. */
export function PixelSprite({
  sprite,
  scale = 3,
  className = '',
}: {
  sprite: string;
  scale?: number;
  className?: string;
}) {
  const url = useMemo(() => spriteUrl(sprite), [sprite]);
  const size = 16 * scale;
  if (!url)
    return <span className={`pixel-sprite ${className}`} style={{ width: size, height: size }} />;
  return (
    <img
      className={`pixel-sprite ${className}`}
      src={url}
      width={size}
      height={size}
      alt=""
      aria-hidden="true"
      draggable={false}
    />
  );
}
