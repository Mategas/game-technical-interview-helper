import { create } from 'zustand';

export type Screen =
  | 'menu'
  | 'create'
  | 'map'
  | 'battle'
  | 'results'
  | 'study'
  | 'custom'
  | 'library'
  | 'grimoire'
  | 'ai'
  | 'mock'
  | 'settings';

/** Screens that show the Phaser viewport banner. */
export const SCREENS_WITH_VIEWPORT: ReadonlySet<Screen> = new Set(['menu', 'map', 'battle']);

interface UiState {
  screen: Screen;
  go: (screen: Screen) => void;
  /** Library pack chosen as the Study mode source; null = the built-in question bank. */
  studyPackId: string | null;
  setStudyPack: (id: string | null) => void;
  /** Open Study mode on a library pack. */
  studyPack: (id: string) => void;
}

export const useUi = create<UiState>((set) => ({
  screen: 'menu',
  go: (screen) => set({ screen }),
  studyPackId: null,
  setStudyPack: (studyPackId) => set({ studyPackId }),
  studyPack: (studyPackId) => set({ studyPackId, screen: 'study' }),
}));
