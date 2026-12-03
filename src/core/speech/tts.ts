/**
 * Text-to-speech with the browser's own voices (Web Speech API, `speechSynthesis`). Free and
 * keyless; the voices are whatever the OS and browser ship, so quality varies. We prefer the
 * "natural" / online voices where the browser has them.
 */

export function isTtsSupported(): boolean {
  return typeof window !== 'undefined' && 'speechSynthesis' in window;
}

/** Turns a markdown prompt into something that sounds right read aloud. */
export function speakableText(markdown: string): string {
  return (
    markdown
      // Code blocks and tables are for reading, not listening.
      .replace(/```[\s\S]*?```/g, ' (see the code) ')
      .replace(/^\s*\|.*\|\s*$/gm, ' ')
      // [text](url) → text
      .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
      // Inline code, emphasis, headings, quotes, list bullets.
      .replace(/`([^`]+)`/g, '$1')
      .replace(/(\*\*|__|\*|_|~~)(?=\S)([^*_~]+?)\1/g, '$2')
      .replace(/^\s{0,3}(#{1,6}|>|[-*+]|\d+\.)\s+/gm, '')
      // Blanks in fill-the-blank prompts.
      .replace(/_{3,}/g, ' blank ')
      // Symbols that voices read badly.
      .replace(/→/g, ' to ')
      .replace(/≥/g, ' at least ')
      .replace(/≤/g, ' at most ')
      .replace(/\s+/g, ' ')
      .trim()
  );
}

/** Rough ranking: natural/neural voices first, then the page's language, then any English. */
function voiceScore(v: SpeechSynthesisVoice, lang: string): number {
  let score = 0;
  const name = v.name.toLowerCase();
  if (/natural|neural|online|premium|enhanced/.test(name)) score += 4;
  if (/google/.test(name)) score += 2;
  if (v.lang.toLowerCase() === lang.toLowerCase()) score += 3;
  else if (v.lang.toLowerCase().startsWith(lang.slice(0, 2).toLowerCase())) score += 2;
  if (!v.lang.toLowerCase().startsWith('en')) score -= 10;
  return score;
}

export function englishVoices(): SpeechSynthesisVoice[] {
  if (!isTtsSupported()) return [];
  const lang = (typeof navigator !== 'undefined' && navigator.language) || 'en-US';
  const lang2 = lang.toLowerCase().startsWith('en') ? lang : 'en-US';
  return window.speechSynthesis
    .getVoices()
    .filter((v) => v.lang.toLowerCase().startsWith('en'))
    .sort((a, b) => voiceScore(b, lang2) - voiceScore(a, lang2));
}

function hash(s: string): number {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
  return Math.abs(h);
}

export interface SpeakOptions {
  /** Who is speaking: each name gets its own voice and pitch, so panelists sound different. */
  speaker?: string;
  /** 0.5 .. 2, 1 = normal. */
  rate?: number;
  onEnd?: () => void;
}

/** Speaks `text` (markdown is cleaned up), cutting off anything already being said. */
export function speak(text: string, opts: SpeakOptions = {}): boolean {
  if (!isTtsSupported()) return false;
  const clean = speakableText(text);
  if (!clean) return false;
  const synth = window.speechSynthesis;
  synth.cancel();
  const u = new SpeechSynthesisUtterance(clean);
  const voices = englishVoices();
  const good = voices.slice(0, Math.min(voices.length, 4));
  if (good.length) {
    u.voice = opts.speaker ? good[hash(opts.speaker) % good.length]! : good[0]!;
    u.lang = u.voice.lang;
  }
  u.pitch = opts.speaker ? 0.85 + (hash(`${opts.speaker}!`) % 30) / 100 : 1;
  u.rate = opts.rate ?? 1;
  u.onend = () => opts.onEnd?.();
  u.onerror = () => opts.onEnd?.();
  synth.speak(u);
  return true;
}

export function stopSpeaking() {
  if (isTtsSupported()) window.speechSynthesis.cancel();
}

/** Voices load asynchronously in Chrome; call back once they are there. */
export function onVoicesReady(cb: () => void): () => void {
  if (!isTtsSupported()) return () => {};
  const synth = window.speechSynthesis;
  if (synth.getVoices().length) cb();
  synth.addEventListener?.('voiceschanged', cb);
  return () => synth.removeEventListener?.('voiceschanged', cb);
}
