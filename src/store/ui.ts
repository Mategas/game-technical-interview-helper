import { create } from 'zustand';
import type { AnswerMode } from '@/core/grading/grade';
import type { Question } from '@/core/schema/question';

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
  /** Questions to practise straight away in Study mode (e.g. the ones missed in a run). */
  studyQueue: { questions: Question[]; mode: AnswerMode } | null;
  studyQuestions: (questions: Question[], mode: AnswerMode) => void;
  clearStudyQueue: () => void;
  /** Library pack pre-selected in character creation ("Play as a run"). */
  runPackId: string | null;
  playPack: (id: string | null) => void;
}

export const useUi = create<UiState>((set) => ({
  screen: 'menu',
  go: (screen) => set({ screen }),
  studyPackId: null,
  setStudyPack: (studyPackId) => set({ studyPackId }),
  studyPack: (studyPackId) => set({ studyPackId, screen: 'study' }),
  studyQueue: null,
  studyQuestions: (questions, mode) => set({ studyQueue: { questions, mode }, screen: 'study' }),
  clearStudyQueue: () => set({ studyQueue: null }),
  runPackId: null,
  playPack: (runPackId) => set({ runPackId, screen: 'create' }),
}));
