import { useAiLink } from '@/store/aiLink';
import { useUi } from '@/store/ui';

/**
 * Shown before starting a run, a study session or a mock interview when no AI is connected, so
 * the player knows their open answers will be self-graded rather than graded by an AI.
 */
export function NoAiNotice() {
  const config = useAiLink((s) => s.config);
  const hydrated = useAiLink((s) => s.hydrated);
  const go = useUi((s) => s.go);
  if (!hydrated || config) return null;
  return (
    <div className="callout callout--warn small row" role="note" aria-label="No AI connected">
      <span>
        <strong>No AI connected: your answers won&apos;t be graded by an AI.</strong> Choice
        questions are still checked automatically, but for written, spoken and open questions you
        mark your own answer against the model answer (the key points you mention are ticked for
        you), and there are no follow-up questions.
      </span>
      <button className="btn btn--small" onClick={() => go('ai')}>
        Connect an AI
      </button>
    </div>
  );
}
