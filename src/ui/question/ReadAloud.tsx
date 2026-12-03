import { useEffect, useMemo, useState } from 'react';
import { isTtsSupported, speak, stopSpeaking } from '@/core/speech/tts';
import { useVoice } from '@/store/voice';

/**
 * 🔊 button that reads a question out loud. With "Read questions aloud" on, it also reads the
 * question as soon as it appears (`autoKey` changes per question).
 */
export function ReadAloud({
  text,
  speaker,
  autoKey,
}: {
  text: string;
  speaker?: string;
  /** Changes when a new question appears; null = never auto-read (e.g. already answered). */
  autoKey: string | null;
}) {
  const supported = useMemo(() => isTtsSupported(), []);
  const autoRead = useVoice((s) => s.autoRead);
  const rate = useVoice((s) => s.rate);
  const [speaking, setSpeaking] = useState(false);

  const say = () => {
    if (speak(text, { speaker, rate, onEnd: () => setSpeaking(false) })) setSpeaking(true);
  };

  useEffect(() => {
    if (!supported || !autoRead || autoKey === null) return;
    // A short delay lets the page settle (and skips questions that flash past).
    const t = setTimeout(() => {
      if (speak(text, { speaker, rate, onEnd: () => setSpeaking(false) })) setSpeaking(true);
    }, 250);
    return () => clearTimeout(t);
    // Only a new question re-triggers it, not edits to settings mid-question.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoKey, supported]);

  // Stop talking once the question is answered, or goes away.
  const answered = autoKey === null;
  useEffect(() => {
    if (answered) stopSpeaking();
  }, [answered]);
  useEffect(() => () => stopSpeaking(), []);

  if (!supported) return null;
  return (
    <button
      type="button"
      className="btn btn--ghost btn--small read-aloud"
      aria-label={speaking ? 'Stop reading' : 'Read the question aloud'}
      title={speaking ? 'Stop reading' : 'Read the question aloud'}
      aria-pressed={speaking}
      onClick={() => {
        if (speaking) {
          stopSpeaking();
          setSpeaking(false);
        } else say();
      }}
    >
      {speaking ? '■' : '🔊'}
    </button>
  );
}

/** Status-bar toggle: read every question aloud. */
export function VoiceToggle() {
  const supported = useMemo(() => isTtsSupported(), []);
  const autoRead = useVoice((s) => s.autoRead);
  const setAutoRead = useVoice((s) => s.setAutoRead);
  if (!supported) return null;
  return (
    <button
      className="statusbar__item statusbar__btn"
      aria-pressed={autoRead}
      title={
        autoRead
          ? 'The interviewer reads each question aloud. Click to turn off.'
          : "Have the interviewer read each question aloud (your browser's built-in voice)"
      }
      onClick={() => {
        if (autoRead) stopSpeaking();
        setAutoRead(!autoRead);
      }}
    >
      {autoRead ? '🔊 Voice on' : '🔈 Voice off'}
    </button>
  );
}
