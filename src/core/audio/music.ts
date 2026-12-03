import { audio, buses, midiToFreq, noise, onUnlock, tone } from './engine';

export type TrackId = 'title' | 'map' | 'battle' | 'panel';

interface Chord {
  /** MIDI root, around the bass octave. */
  root: number;
  minor: boolean;
}

interface TrackDef {
  bpm: number;
  /** One chord per bar (16 sixteenth-note steps). */
  chords: Chord[];
  /** Per step: chord-tone index for the bass (0 root, 1 third, 2 fifth), or null for a rest. */
  bass: (number | null)[];
  /** Per step: chord-tone index for the arpeggio (3+ wraps an octave up), or null. */
  arp: (number | null)[];
  /** Per step: k = kick, s = snare, h = hat, . = nothing. */
  drums: string;
  bassType: OscillatorType;
  arpType: OscillatorType;
  arpGain: number;
  /** Optional lead line over the whole loop: one entry per 8th note (MIDI or null). */
  lead?: (number | null)[];
}

const m = (root: number): Chord => ({ root, minor: true });
const M = (root: number): Chord => ({ root, minor: false });
const _ = null;

export const TRACKS: Record<TrackId, TrackDef> = {
  // Calm, a little wistful: the hallway before the interview.
  title: {
    bpm: 92,
    chords: [m(45), M(41), M(48), M(43)],
    bass: [0, _, _, _, _, _, _, _, 2, _, _, _, _, _, _, _],
    arp: [0, _, 1, _, 2, _, 3, _, 2, _, 1, _, 2, _, 3, _],
    drums: '....h.......h...',
    bassType: 'triangle',
    arpType: 'triangle',
    arpGain: 0.05,
    lead: [
      [76, _, 74, _, 72, _, 69, _],
      [72, _, _, _, 69, _, 65, _],
      [67, _, 72, _, 76, _, 79, _],
      [_, _, 74, _, 71, _, _, _],
    ].flat(),
  },
  // Walking the floors: light and curious.
  map: {
    bpm: 104,
    chords: [m(50), M(46), M(41), M(48)],
    bass: [0, _, _, _, 2, _, _, _, 0, _, _, _, 2, _, 1, _],
    arp: [0, 1, 2, 3, 2, 1, 0, 1, 2, 3, 4, 3, 2, 1, 2, 3],
    drums: 'h...h...h...h.h.',
    bassType: 'triangle',
    arpType: 'square',
    arpGain: 0.025,
  },
  // A fight: driving bass and a beat.
  battle: {
    bpm: 140,
    chords: [m(40), M(36), M(43), M(38)],
    bass: [0, _, 0, _, 0, _, 2, _, 0, _, 0, _, 1, _, 2, _],
    arp: [3, _, 2, _, 4, _, 2, _, 3, _, 2, _, 4, _, 5, _],
    drums: 'k.h.s.h.k.h.s.hh',
    bassType: 'square',
    arpType: 'square',
    arpGain: 0.03,
  },
  // The final panel: darker, faster, more urgent.
  panel: {
    bpm: 152,
    chords: [m(36), M(44), M(39), M(43)],
    bass: [0, 0, _, 0, _, 0, 2, _, 0, 0, _, 0, 1, _, 2, 2],
    arp: [3, 4, 5, 4, 3, 4, 5, 6, 3, 4, 5, 4, 2, 3, 4, 5],
    drums: 'k.hsk.hsk.hsk.ss',
    bassType: 'sawtooth',
    arpType: 'square',
    arpGain: 0.025,
  },
};

function chordTone(c: Chord, i: number): number {
  const tones = [0, c.minor ? 3 : 4, 7];
  const octave = Math.floor(i / 3);
  return c.root + tones[i % 3]! + 12 * octave;
}

// Notes are scheduled this far ahead on the audio clock, by a timer that runs every 100 ms.
const LOOKAHEAD = 0.3;

let current: TrackId | null = null;
let wanted: TrackId | null = null;
let timer: ReturnType<typeof setInterval> | null = null;
let trackGain: GainNode | null = null;

function stop() {
  if (timer) clearInterval(timer);
  timer = null;
  const c = audio();
  if (c && trackGain) {
    const g = trackGain;
    g.gain.setTargetAtTime(0.0001, c.currentTime, 0.15);
    setTimeout(() => g.disconnect(), 800);
  }
  trackGain = null;
  current = null;
}

function start(id: TrackId) {
  const c = audio();
  const { music } = buses();
  if (!c || !music) return;
  const def = TRACKS[id];
  const g = c.createGain();
  g.gain.setValueAtTime(0.0001, c.currentTime);
  g.gain.setTargetAtTime(1, c.currentTime, 0.3);
  g.connect(music);
  trackGain = g;
  current = id;

  const stepDur = 60 / def.bpm / 4;
  let step = 0;
  let next = c.currentTime + 0.1;
  const loopSteps = def.chords.length * 16;

  const schedule = () => {
    if (!trackGain || current !== id) return;
    while (next < c.currentTime + LOOKAHEAD) {
      const s = step % loopSteps;
      const chord = def.chords[Math.floor(s / 16)]!;
      const i = s % 16;
      const bass = def.bass[i];
      if (bass != null)
        tone({
          type: def.bassType,
          freq: midiToFreq(chordTone(chord, bass)),
          dur: stepDur * 1.8,
          gain: def.bassType === 'sawtooth' ? 0.06 : 0.12,
          at: next,
          bus: g,
        });
      const arp = def.arp[i];
      if (arp != null)
        tone({
          type: def.arpType,
          freq: midiToFreq(chordTone(chord, arp) + 12),
          dur: stepDur * 0.9,
          gain: def.arpGain,
          at: next,
          bus: g,
        });
      if (def.lead && s % 2 === 0) {
        const note = def.lead[(s / 2) % def.lead.length];
        if (note != null)
          tone({
            type: 'square',
            freq: midiToFreq(note),
            dur: stepDur * 3.5,
            gain: 0.035,
            attack: 0.02,
            at: next,
            bus: g,
          });
      }
      const d = def.drums[i];
      if (d === 'k')
        tone({ type: 'sine', freq: 140, to: 40, dur: 0.14, gain: 0.25, at: next, bus: g });
      else if (d === 's') noise({ dur: 0.1, gain: 0.07, highpass: 1800, at: next, bus: g });
      else if (d === 'h') noise({ dur: 0.03, gain: 0.03, highpass: 7000, at: next, bus: g });
      next += stepDur;
      step++;
    }
  };
  schedule();
  timer = setInterval(schedule, 100);
}

/** Switches the background music (null = silence). Waits for the first click if needed. */
export function playMusic(id: TrackId | null) {
  wanted = id;
  if (id === current) return;
  try {
    stop();
    if (id) start(id);
  } catch {
    // Decoration only.
  }
}

onUnlock(() => {
  if (wanted && wanted !== current) playMusic(wanted);
});

export function currentTrack(): TrackId | null {
  return current;
}
