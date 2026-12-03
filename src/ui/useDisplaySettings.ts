import { useEffect, useState } from 'react';
import { reducedMotion, useSettings } from '@/store/settings';

/** Applies text size and reduced motion to the whole page. */
export function useDisplaySettings() {
  const textScale = useSettings((s) => s.textScale);
  const motion = useSettings((s) => s.motion);
  // Re-check when the system preference changes.
  const [systemTick, setSystemTick] = useState(0);
  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const on = () => setSystemTick((n) => n + 1);
    mq.addEventListener?.('change', on);
    return () => mq.removeEventListener?.('change', on);
  }, []);

  useEffect(() => {
    document.documentElement.style.fontSize = `${15 * textScale}px`;
  }, [textScale]);
  useEffect(() => {
    document.documentElement.dataset.motion = reducedMotion() ? 'reduce' : 'full';
  }, [motion, systemTick]);
}
