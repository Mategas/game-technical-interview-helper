import { useEffect, useRef } from 'react';
import type { LogLine } from '@/core/run/types';

/** The battle log, styled as a terminal panel. */
export function BattleLog({ lines }: { lines: LogLine[] }) {
  const ref = useRef<HTMLOListElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [lines.length]);
  return (
    <section className="battle-log" aria-label="Battle log">
      <div className="battle-log__head">
        <span>TERMINAL</span>
        <span className="dim">battle.log</span>
      </div>
      <div role="log" aria-live="polite">
        <ol ref={ref} className="battle-log__lines">
          {lines.slice(-30).map((l, i) => (
            <li key={i} className={`battle-log__line battle-log__line--${l.tone}`}>
              <span className="dim" aria-hidden="true">
                ${' '}
              </span>
              {l.text}
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
