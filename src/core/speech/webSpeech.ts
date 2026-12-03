/**
 * Thin wrapper over the browser's Web Speech API (speech-to-text) for Spoken mode.
 * Chrome and Edge send audio to their vendor's servers to transcribe it; Safari uses Apple's.
 */

interface SpeechRecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  start(): void;
  stop(): void;
  onresult:
    | ((e: {
        resultIndex: number;
        results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }>;
      }) => void)
    | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
}

type Ctor = new () => SpeechRecognitionLike;

function getCtor(): Ctor | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as { SpeechRecognition?: Ctor; webkitSpeechRecognition?: Ctor };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

export function isSpeechSupported(): boolean {
  return getCtor() !== null;
}

export interface Dictation {
  stop(): void;
}

/**
 * Starts dictation. `onText` receives the full transcript so far (final + interim).
 */
export function startDictation(opts: {
  lang?: string;
  onText: (text: string) => void;
  onError?: (error: string) => void;
  onEnd?: () => void;
}): Dictation | null {
  const C = getCtor();
  if (!C) return null;
  const rec = new C();
  rec.lang = opts.lang ?? navigator.language ?? 'en-US';
  rec.continuous = true;
  rec.interimResults = true;
  let finalText = '';
  rec.onresult = (e) => {
    let interim = '';
    for (let i = e.resultIndex; i < e.results.length; i++) {
      const res = e.results[i]!;
      const t = res[0]?.transcript ?? '';
      if (res.isFinal) finalText += `${t} `;
      else interim += t;
    }
    opts.onText(`${finalText}${interim}`.trim());
  };
  rec.onerror = (e) => opts.onError?.(e.error);
  rec.onend = () => opts.onEnd?.();
  rec.start();
  return { stop: () => rec.stop() };
}
