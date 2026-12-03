/**
 * Tiny procedural audio engine on the Web Audio API: chiptune sound effects and music made from
 * oscillators and noise, so the game ships no audio files. Everything is a no-op where there is
 * no AudioContext (tests, very old browsers), and nothing plays until the player has clicked or
 * pressed a key (browsers block audio before that).
 */

type Ctor = typeof AudioContext;

let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let sfxBus: GainNode | null = null;
let musicBus: GainNode | null = null;
let noiseBuffer: AudioBuffer | null = null;
let unlocked = false;
const volumes = { music: 0.35, sfx: 0.6 };
const unlockListeners = new Set<() => void>();

function audioCtor(): Ctor | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as { AudioContext?: Ctor; webkitAudioContext?: Ctor };
  return w.AudioContext ?? w.webkitAudioContext ?? null;
}

export function isAudioSupported(): boolean {
  return audioCtor() !== null;
}

/** The context, once the player has interacted with the page. */
export function audio(): AudioContext | null {
  if (!unlocked) return null;
  if (ctx) return ctx;
  const C = audioCtor();
  if (!C) return null;
  try {
    ctx = new C();
  } catch {
    return null;
  }
  master = ctx.createGain();
  master.gain.value = 0.5;
  master.connect(ctx.destination);
  sfxBus = ctx.createGain();
  musicBus = ctx.createGain();
  sfxBus.connect(master);
  musicBus.connect(master);
  applyVolumes();
  const len = ctx.sampleRate;
  noiseBuffer = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = noiseBuffer.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
  return ctx;
}

export function buses() {
  return { sfx: sfxBus, music: musicBus };
}

function applyVolumes() {
  if (!ctx || !sfxBus || !musicBus) return;
  // Perceived loudness is roughly logarithmic: square the slider.
  sfxBus.gain.setTargetAtTime(volumes.sfx ** 2, ctx.currentTime, 0.02);
  musicBus.gain.setTargetAtTime(volumes.music ** 2 * 0.6, ctx.currentTime, 0.05);
}

export function setVolumes(music: number, sfx: number) {
  volumes.music = music;
  volumes.sfx = sfx;
  applyVolumes();
}

export function getVolumes() {
  return { ...volumes };
}

/** Called once when audio becomes available (e.g. to start the music). */
export function onUnlock(cb: () => void): () => void {
  unlockListeners.add(cb);
  return () => unlockListeners.delete(cb);
}

/** Waits for the first click or key press, then lets audio play. Call once at start-up. */
export function installAudioUnlock(): () => void {
  if (typeof window === 'undefined' || !isAudioSupported()) return () => {};
  const unlock = () => {
    unlocked = true;
    const c = audio();
    if (c && c.state === 'suspended') void c.resume();
    for (const cb of unlockListeners) cb();
  };
  const onVisibility = () => {
    if (!ctx) return;
    // Timers are throttled in background tabs, which makes music stutter: pause instead.
    if (document.visibilityState === 'hidden') void ctx.suspend();
    else void ctx.resume();
  };
  window.addEventListener('pointerdown', unlock, { once: true });
  window.addEventListener('keydown', unlock, { once: true });
  document.addEventListener('visibilitychange', onVisibility);
  return () => {
    window.removeEventListener('pointerdown', unlock);
    window.removeEventListener('keydown', unlock);
    document.removeEventListener('visibilitychange', onVisibility);
  };
}

export interface ToneOpts {
  type?: OscillatorType;
  freq: number;
  /** Slide to this frequency by the end. */
  to?: number;
  /** Seconds from `at`. */
  dur: number;
  gain?: number;
  /** Absolute context time; default now. */
  at?: number;
  bus?: AudioNode | null;
  /** Attack time in seconds. */
  attack?: number;
}

export function tone(o: ToneOpts) {
  const c = audio();
  const out = o.bus ?? sfxBus;
  if (!c || !out) return;
  const t = o.at ?? c.currentTime;
  const osc = c.createOscillator();
  const g = c.createGain();
  osc.type = o.type ?? 'square';
  osc.frequency.setValueAtTime(o.freq, t);
  if (o.to) osc.frequency.exponentialRampToValueAtTime(Math.max(1, o.to), t + o.dur);
  const peak = o.gain ?? 0.2;
  const attack = o.attack ?? 0.005;
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(peak, t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + o.dur);
  osc.connect(g).connect(out);
  osc.start(t);
  osc.stop(t + o.dur + 0.02);
}

export function noise(o: {
  dur: number;
  gain?: number;
  at?: number;
  /** High-pass cutoff in Hz (hats are high, snares lower). */
  highpass?: number;
  bus?: AudioNode | null;
}) {
  const c = audio();
  const out = o.bus ?? sfxBus;
  if (!c || !out || !noiseBuffer) return;
  const t = o.at ?? c.currentTime;
  const src = c.createBufferSource();
  src.buffer = noiseBuffer;
  const filter = c.createBiquadFilter();
  filter.type = 'highpass';
  filter.frequency.value = o.highpass ?? 1000;
  const g = c.createGain();
  g.gain.setValueAtTime(o.gain ?? 0.15, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + o.dur);
  src.connect(filter).connect(g).connect(out);
  src.start(t, Math.random() * 0.5);
  src.stop(t + o.dur + 0.02);
}

export const midiToFreq = (m: number) => 440 * 2 ** ((m - 69) / 12);
