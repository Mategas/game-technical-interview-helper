import { describe, expect, it } from 'vitest';
import { normaliseRows, SPRITES } from '@/game/art/pixelArt';

describe('pixel art', () => {
  it('pads ragged rows to the widest row', () => {
    expect(normaliseRows(['ab', 'abcd'])).toEqual(['ab..', 'abcd']);
  });

  it('defines every sprite with at most 16 columns', () => {
    for (const [key, def] of Object.entries(SPRITES)) {
      for (const row of def.rows) expect(row.length, key).toBeLessThanOrEqual(16);
    }
  });
});
