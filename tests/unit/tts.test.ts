import { describe, expect, it } from 'vitest';
import { speakableText } from '@/core/speech/tts';

describe('speakableText', () => {
  it('reads markdown prompts the way a person would say them', () => {
    expect(speakableText('Why is `SELECT *` **slow** on _wide_ tables?')).toBe(
      'Why is SELECT * slow on wide tables?',
    );
    expect(speakableText('Fix this:\n```sql\nSELECT 1\n```\nThen what?')).toBe(
      'Fix this: (see the code) Then what?',
    );
    expect(speakableText('A [link](https://x.y) and a ____ blank, A → B')).toBe(
      'A link and a blank blank, A to B',
    );
  });
});
