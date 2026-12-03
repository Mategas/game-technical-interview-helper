import { create } from 'zustand';

const KEY = 'onsite.settings';

export type MotionPref = 'system' | 'reduce' | 'full';

export interface Settings {
  /** 0..1 */
  musicVolume: number;
  /** 0..1 */
  sfxVolume: number;
  motion: MotionPref;
  /** Multiplies the base text size. */
  textScale: number;
}

export const DEFAULT_SETTINGS: Settings = {
  musicVolume: 0.35,
  sfxVolume: 0.6,
  motion: 'system',
  textScale: 1,
};

export const TEXT_SCALES = [
  { value: 1, label: 'Normal' },
  { value: 1.15, label: 'Large' },
  { value: 1.3, label: 'Larger' },
] as const;

const vol = (v: unknown, d: number) => (typeof v === 'number' && v >= 0 && v <= 1 ? v : d);

export function parseSettings(raw: unknown): Settings {
  const v = (raw && typeof raw === 'object' ? raw : {}) as Partial<Settings>;
  return {
    musicVolume: vol(v.musicVolume, DEFAULT_SETTINGS.musicVolume),
    sfxVolume: vol(v.sfxVolume, DEFAULT_SETTINGS.sfxVolume),
    motion: v.motion === 'reduce' || v.motion === 'full' ? v.motion : 'system',
    textScale: TEXT_SCALES.some((s) => s.value === v.textScale)
      ? (v.textScale as number)
      : DEFAULT_SETTINGS.textScale,
  };
}

function load(): Settings {
  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(KEY) : null;
    return parseSettings(raw ? JSON.parse(raw) : {});
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

interface SettingsState extends Settings {
  set: (patch: Partial<Settings>) => void;
  reset: () => void;
}

/** Audio and accessibility settings, kept in the browser. */
export const useSettings = create<SettingsState>((set, get) => {
  const save = () => {
    try {
      const { musicVolume, sfxVolume, motion, textScale } = get();
      localStorage.setItem(KEY, JSON.stringify({ musicVolume, sfxVolume, motion, textScale }));
    } catch {
      // Storage unavailable: settings last for this visit only.
    }
  };
  return {
    ...load(),
    set: (patch) => {
      set(parseSettings({ ...get(), ...patch }));
      save();
    },
    reset: () => {
      set({ ...DEFAULT_SETTINGS });
      save();
    },
  };
});

/** True when animations should be toned down (the setting, or the system's preference). */
export function reducedMotion(): boolean {
  const { motion } = useSettings.getState();
  if (motion !== 'system') return motion === 'reduce';
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}
