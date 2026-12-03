import { create } from 'zustand';

const KEY = 'onsite.voice';

interface VoiceSettings {
  /** Read each new question aloud as it appears. */
  autoRead: boolean;
  rate: number;
}

function load(): VoiceSettings {
  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(KEY) : null;
    const v = raw ? (JSON.parse(raw) as Partial<VoiceSettings>) : {};
    return {
      autoRead: v.autoRead === true,
      rate: typeof v.rate === 'number' && v.rate >= 0.5 && v.rate <= 2 ? v.rate : 1,
    };
  } catch {
    return { autoRead: false, rate: 1 };
  }
}

interface VoiceState extends VoiceSettings {
  setAutoRead: (on: boolean) => void;
  setRate: (rate: number) => void;
}

/** The interviewer's voice (text-to-speech): kept in the browser between visits. */
export const useVoice = create<VoiceState>((set, get) => {
  const save = () => {
    try {
      const { autoRead, rate } = get();
      localStorage.setItem(KEY, JSON.stringify({ autoRead, rate }));
    } catch {
      // Private mode or storage full: the setting just won't stick.
    }
  };
  return {
    ...load(),
    setAutoRead: (autoRead) => {
      set({ autoRead });
      save();
    },
    setRate: (rate) => {
      set({ rate });
      save();
    },
  };
});
