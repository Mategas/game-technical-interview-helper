import { create } from 'zustand';
import type { ContentIndex } from '@/core/schema/content';
import type { Pack } from '@/core/schema/pack';
import type { Question } from '@/core/schema/question';
import { fetchContentIndex, fetchTopicPack, questionsFor, sourcesFor } from '@/core/content/loader';

interface ContentState {
  index: ContentIndex | null;
  status: 'idle' | 'loading' | 'ready' | 'error';
  error: string | null;
  /** Built-in topic packs loaded so far, by topic file id. */
  packs: Record<string, Pack>;
  loadIndex(): Promise<ContentIndex | null>;
  /** Loads whatever is needed and returns every built-in question tagged with one of `topics`. */
  questionsForTopics(topics: readonly string[]): Promise<Question[]>;
}

let indexPromise: Promise<ContentIndex | null> | null = null;

export const useContent = create<ContentState>((set, get) => ({
  index: null,
  status: 'idle',
  error: null,
  packs: {},

  loadIndex() {
    if (!indexPromise) {
      set({ status: 'loading', error: null });
      indexPromise = fetchContentIndex()
        .then((index) => {
          set({ index, status: 'ready' });
          return index;
        })
        .catch((e: unknown) => {
          indexPromise = null;
          set({ status: 'error', error: e instanceof Error ? e.message : String(e) });
          return null;
        });
    }
    return indexPromise;
  },

  async questionsForTopics(topics) {
    const index = await get().loadIndex();
    if (!index) return [];
    const files = sourcesFor(index, topics);
    const missing = files.filter((f) => !get().packs[f]);
    const loaded = await Promise.all(
      missing.map((f) => fetchTopicPack(f).then((p) => [f, p] as const)),
    );
    if (loaded.length) set((s) => ({ packs: { ...s.packs, ...Object.fromEntries(loaded) } }));
    const packs = files.map((f) => get().packs[f]!).filter(Boolean);
    return questionsFor(packs, topics);
  },
}));
