import { create } from 'zustand';
import { del, get, set as idbSet } from 'idb-keyval';
import type { Question } from '@/core/schema/question';
import type { ContentIndex } from '@/core/schema/content';
import type { RunState } from '@/core/run/types';
import { runSummary } from '@/core/progress/fromRun';
import { topicRanks } from '@/core/progress/mastery';
import {
  dueCards,
  emptyProgress,
  parseProgress,
  recordAnswers,
  recordRun,
  type Gains,
} from '@/core/progress/progress';
import { dayOf, reviewWeight } from '@/core/progress/srs';
import type { AnswerInput, Progress } from '@/core/progress/types';
import { useContent } from './content';
import { useLibrary, type LibraryEntry } from './library';

const STORE_KEY = 'onsite.progress';

interface ProgressStore {
  progress: Progress;
  /** The saved progress was read from this browser. */
  hydrated: boolean;
  hydrate(): Promise<void>;
  /** Records answered questions (spaced repetition, mastery, streak, study XP). */
  recordAnswers(
    answers: readonly AnswerInput[],
    opts: { session?: string; earnXp: boolean },
  ): Promise<Gains>;
  /** Records a finished or abandoned run (once per run). */
  finishRun(run: RunState): Promise<Gains>;
  /** Replaces everything, e.g. with an imported file. */
  replace(p: Progress): Promise<void>;
  reset(): Promise<void>;
}

const NOTHING: Gains = { xp: 0, events: [] };

/**
 * How many questions each topic has: the built-in bank plus your library packs. Mastery is
 * measured against it. Undefined for a topic neither knows.
 */
export function availability(): (topic: string) => number | undefined {
  return availabilityFrom(useContent.getState().index, useLibrary.getState().entries);
}

export function availabilityFrom(
  index: ContentIndex | null,
  entries: readonly LibraryEntry[],
): (topic: string) => number | undefined {
  const counts = new Map<string, number>();
  for (const e of entries) {
    for (const q of e.pack.questions) {
      for (const t of q.topics) counts.set(t, (counts.get(t) ?? 0) + 1);
    }
  }
  return (t) => {
    const bank = index?.topicStats[t]?.count;
    const packs = counts.get(t);
    return bank === undefined && packs === undefined ? undefined : (bank ?? 0) + (packs ?? 0);
  };
}

/** Loads what `availability` needs. */
async function loadAvailability() {
  await Promise.all([useContent.getState().loadIndex(), useLibrary.getState().load()]);
  return availability();
}

/** Mastery ranks of these topics today, for a new run's spells. */
export async function spellRanksFor(topics: readonly string[]): Promise<Record<string, number>> {
  await useProgress.getState().hydrate();
  const available = await loadAvailability();
  return topicRanks(topics, useProgress.getState().progress.cards, available, dayOf(new Date()));
}

/** Spaced-repetition weight per question, for drawing questions. */
export function reviewWeightNow(): (q: Question) => number {
  const cards = useProgress.getState().progress.cards;
  const today = dayOf(new Date());
  return (q) => reviewWeight(cards[q.id], today);
}

/** The questions due for review, most overdue first (bank and library). */
export async function loadDueQuestions(limit = 20): Promise<Question[]> {
  await useProgress.getState().hydrate();
  const due = dueCards(useProgress.getState().progress, dayOf(new Date()));
  if (!due.length) return [];
  const topics = [...new Set(due.flatMap(([, c]) => c.topics))];
  const [bank] = await Promise.all([
    useContent.getState().questionsForTopics(topics),
    useLibrary.getState().load(),
  ]);
  const byId = new Map<string, Question>(bank.map((q) => [q.id, q]));
  for (const e of useLibrary.getState().entries) {
    for (const q of e.pack.questions) if (!byId.has(q.id)) byId.set(q.id, q);
  }
  return due.flatMap(([id]) => byId.get(id) ?? []).slice(0, limit);
}

function save(p: Progress | null) {
  void (p ? idbSet(STORE_KEY, p) : del(STORE_KEY)).catch(() => {
    // Private windows can refuse IndexedDB; progress then only lasts until the tab closes.
  });
}

let hydrating: Promise<void> | null = null;
/** Writes run one after another, so two quick answers can't overwrite each other. */
let queue: Promise<unknown> = Promise.resolve();
function enqueue<T>(task: () => Promise<T>): Promise<T> {
  const next = queue.then(task, task);
  queue = next.catch(() => undefined);
  return next;
}

export const useProgress = create<ProgressStore>((set, getState) => ({
  progress: emptyProgress(),
  hydrated: false,

  hydrate() {
    if (getState().hydrated) return Promise.resolve();
    hydrating ??= (async () => {
      try {
        const saved = parseProgress(await get<unknown>(STORE_KEY));
        if (saved) set({ progress: saved });
      } catch {
        // nothing saved, or storage unavailable
      }
      set({ hydrated: true });
    })();
    return hydrating;
  },

  recordAnswers(answers, opts) {
    if (!answers.length) return Promise.resolve(NOTHING);
    return enqueue(async () => {
      await getState().hydrate();
      const available = await loadAvailability();
      const { progress, gains } = recordAnswers(getState().progress, answers, {
        now: new Date(),
        available,
        session: opts.session,
        earnXp: opts.earnXp,
      });
      set({ progress });
      save(progress);
      return gains;
    });
  },

  finishRun(run) {
    return enqueue(async () => {
      await getState().hydrate();
      const available = await loadAvailability();
      const pack = run.config.packId ? useLibrary.getState().find(run.config.packId) : undefined;
      const { progress, gains } = recordRun(
        getState().progress,
        runSummary(run, pack?.pack.meta.title),
        { now: new Date(), available },
      );
      if (progress !== getState().progress) {
        set({ progress });
        save(progress);
      }
      return gains;
    });
  },

  replace(p) {
    return enqueue(async () => {
      set({ progress: p, hydrated: true });
      save(p);
    });
  },

  reset() {
    return enqueue(async () => {
      set({ progress: emptyProgress(), hydrated: true });
      save(null);
    });
  },
}));
