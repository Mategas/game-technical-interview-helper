import { useEffect, useEffectEvent, useRef, useState } from 'react';

/**
 * A soft countdown: returns the seconds left (negative once over time) and calls `onTimeout`
 * once per `key` when it reaches zero. Pausing keeps the time already used.
 */
export function useSoftTimer(
  key: string,
  limit: number,
  running: boolean,
  onTimeout: () => void,
): number {
  const [tick, setTick] = useState({ key, elapsed: 0 });
  const elapsed = tick.key === key ? tick.elapsed : 0;
  const fireTimeout = useEffectEvent(onTimeout);
  const fired = useRef<string | null>(null);

  useEffect(() => {
    if (!running) return;
    let last = performance.now();
    const id = setInterval(() => {
      const now = performance.now();
      const dt = (now - last) / 1000;
      last = now;
      setTick((t) => (t.key === key ? { key, elapsed: t.elapsed + dt } : { key, elapsed: dt }));
    }, 250);
    return () => clearInterval(id);
  }, [key, running]);

  const remaining = limit - elapsed;
  useEffect(() => {
    if (running && remaining <= 0 && fired.current !== key) {
      fired.current = key;
      fireTimeout();
    }
  }, [remaining, key, running]);
  return remaining;
}

export function formatClock(seconds: number): string {
  const s = Math.abs(Math.round(seconds));
  const text = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  return seconds < 0 ? `+${text}` : text;
}
