import { audio, midiToFreq, noise, tone } from './engine';

export type Sfx =
  | 'hit'
  | 'crit'
  | 'hurt'
  | 'block'
  | 'spell'
  | 'victory'
  | 'defeat'
  | 'select'
  | 'correct'
  | 'wrong'
  | 'levelup'
  | 'coin';

/** Notes in sequence: [midi note, start offset in seconds, duration]. */
function melody(notes: [number, number, number][], type: OscillatorType, gain: number) {
  const c = audio();
  if (!c) return;
  const t = c.currentTime;
  for (const [n, off, dur] of notes) tone({ type, freq: midiToFreq(n), dur, gain, at: t + off });
}

const RECIPES: Record<Sfx, () => void> = {
  hit: () => {
    tone({ type: 'square', freq: 330, to: 110, dur: 0.1, gain: 0.18 });
    noise({ dur: 0.06, gain: 0.12, highpass: 2000 });
  },
  crit: () => {
    tone({ type: 'square', freq: 392, to: 98, dur: 0.14, gain: 0.2 });
    noise({ dur: 0.1, gain: 0.15, highpass: 1500 });
    melody(
      [
        [84, 0.05, 0.08],
        [88, 0.11, 0.08],
        [91, 0.17, 0.14],
      ],
      'triangle',
      0.12,
    );
  },
  hurt: () => {
    tone({ type: 'sawtooth', freq: 180, to: 55, dur: 0.25, gain: 0.16 });
    noise({ dur: 0.12, gain: 0.1, highpass: 600 });
  },
  block: () =>
    melody(
      [
        [86, 0, 0.05],
        [93, 0.05, 0.14],
      ],
      'square',
      0.1,
    ),
  spell: () =>
    melody(
      [
        [72, 0, 0.07],
        [76, 0.06, 0.07],
        [79, 0.12, 0.07],
        [84, 0.18, 0.16],
      ],
      'triangle',
      0.14,
    ),
  victory: () =>
    melody(
      [
        [72, 0, 0.12],
        [76, 0.12, 0.12],
        [79, 0.24, 0.12],
        [84, 0.36, 0.45],
      ],
      'square',
      0.12,
    ),
  defeat: () =>
    melody(
      [
        [67, 0, 0.22],
        [65, 0.22, 0.22],
        [63, 0.44, 0.22],
        [60, 0.66, 0.6],
      ],
      'triangle',
      0.16,
    ),
  select: () => tone({ type: 'square', freq: 880, dur: 0.05, gain: 0.07 }),
  correct: () =>
    melody(
      [
        [76, 0, 0.08],
        [83, 0.08, 0.16],
      ],
      'triangle',
      0.14,
    ),
  wrong: () =>
    melody(
      [
        [55, 0, 0.1],
        [54, 0.1, 0.2],
      ],
      'square',
      0.08,
    ),
  levelup: () =>
    melody(
      [
        [67, 0, 0.08],
        [71, 0.08, 0.08],
        [74, 0.16, 0.08],
        [79, 0.24, 0.08],
        [83, 0.32, 0.08],
        [86, 0.4, 0.35],
      ],
      'square',
      0.1,
    ),
  coin: () =>
    melody(
      [
        [83, 0, 0.06],
        [88, 0.06, 0.2],
      ],
      'square',
      0.08,
    ),
};

/** Plays a sound effect (silently does nothing before the first click, or without audio). */
export function playSfx(name: Sfx) {
  try {
    RECIPES[name]();
  } catch {
    // Audio is decoration: never let it break the game.
  }
}
