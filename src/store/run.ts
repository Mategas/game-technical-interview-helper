import { create } from 'zustand';
import { del, get, set as idbSet } from 'idb-keyval';
import type { ContentIndex } from '@/core/schema/content';
import type { Pack } from '@/core/schema/pack';
import { RUN_VERSION, runReducer, startRun } from '@/core/run/run';
import { bankTopics, buildRunContext, runTopicWeights } from '@/core/run/setup';
import type { RunAction, RunConfig, RunContext, RunState } from '@/core/run/types';
import { answersFromAction } from '@/core/progress/fromRun';
import { useContent } from './content';
import { useLibrary } from './library';
import { reviewWeightNow, spellRanksFor, useProgress } from './progress';
import type { Screen } from './ui';

const STORE_KEY = 'onsite.run';

interface RunStore {
  run: RunState | null;
  /** The question pool and lookups for `run` (rebuilt after a reload). */
  ctx: RunContext | null;
  /** The saved run was read from this browser. */
  hydrated: boolean;
  loading: boolean;
  error: string | null;
  hydrate(): Promise<void>;
  /** Starts a new run (replacing any saved one). */
  start(config: RunConfig): Promise<RunState | null>;
  /** Loads the pool for the saved run, so it can continue. */
  prepare(): Promise<RunContext | null>;
  dispatch(action: RunAction): RunState | null;
  /** Forgets the run. */
  clear(): Promise<void>;
}

/** Screen that shows a run in this status. */
export function screenForRun(run: RunState): Screen {
  if (run.status === 'battle') return 'battle';
  if (run.status === 'won' || run.status === 'lost') return 'results';
  return 'map';
}

export const isRunOver = (run: RunState | null) =>
  !run || run.status === 'won' || run.status === 'lost';

async function contextFor(
  config: RunConfig,
): Promise<{ ctx: RunContext; index: ContentIndex; pack: Pack | null }> {
  const index = await useContent.getState().loadIndex();
  if (!index) throw new Error(useContent.getState().error ?? 'The question bank did not load.');
  const cls = index.classes.find((c) => c.id === config.classId);
  if (!cls) throw new Error(`Unknown class "${config.classId}".`);
  const secondary = config.secondaryClassId
    ? index.classes.find((c) => c.id === config.secondaryClassId)
    : undefined;
  let pack: Pack | null = null;
  if (config.packId) {
    await useLibrary.getState().load();
    pack = useLibrary.getState().find(config.packId)?.pack ?? null;
    if (!pack) throw new Error('The pack for this run is no longer in your library.');
  }
  const bank =
    !pack || config.mixBank
      ? await useContent.getState().questionsForTopics(bankTopics(index, cls, secondary))
      : [];
  await useProgress.getState().hydrate();
  const ctx = buildRunContext({
    registry: index,
    cls,
    pack,
    bankQuestions: bank,
    mixBank: config.mixBank,
    reviewWeight: reviewWeightNow(),
  });
  return { ctx, index, pack };
}

/** Answered questions and the end of the run go to the progress tracker. */
function track(prev: RunState, next: RunState, action: RunAction, ctx: RunContext) {
  const progress = useProgress.getState();
  const answers = answersFromAction(prev, next, action, ctx);
  if (answers.length)
    void progress.recordAnswers(answers, { session: prev.startedAt, earnXp: false });
  if (!isRunOver(prev) && isRunOver(next)) void progress.finishRun(next);
}

function save(run: RunState | null) {
  void (run ? idbSet(STORE_KEY, run) : del(STORE_KEY)).catch(() => {
    // Private windows can refuse IndexedDB; the run still works, it just won't survive a reload.
  });
}

export const useRun = create<RunStore>((set, getState) => ({
  run: null,
  ctx: null,
  hydrated: false,
  loading: false,
  error: null,

  async hydrate() {
    if (getState().hydrated) return;
    try {
      const saved = await get<RunState>(STORE_KEY);
      // Don't clobber a run started while we were reading.
      if (saved?.version === RUN_VERSION && !getState().run) set({ run: saved });
    } catch {
      // ignore: no saved run
    }
    set({ hydrated: true });
  },

  async start(requested) {
    set({ loading: true, error: null });
    try {
      // Spells are as strong as their topic's mastery today.
      const config: RunConfig = {
        ...requested,
        spellRanks: requested.spellRanks ?? (await spellRanksFor(requested.spells)),
      };
      const { ctx, index, pack } = await contextFor(config);
      if (!ctx.pool.length) throw new Error('There are no questions for this class yet.');
      const cls = index.classes.find((c) => c.id === config.classId)!;
      const secondary = index.classes.find((c) => c.id === config.secondaryClassId);
      const weights = runTopicWeights(config, index, cls, secondary, pack);
      const run = startRun(config, ctx, weights);
      // A run still in progress is replaced: it goes in the history as withdrawn.
      const replaced = getState().run;
      if (replaced && !isRunOver(replaced)) {
        void useProgress.getState().finishRun({
          ...replaced,
          status: 'lost',
          endedAt: new Date().toISOString(),
        });
      }
      set({ run, ctx, loading: false, hydrated: true });
      save(run);
      return run;
    } catch (e) {
      set({ loading: false, error: e instanceof Error ? e.message : String(e) });
      return null;
    }
  },

  async prepare() {
    const { run, ctx } = getState();
    if (!run) return null;
    if (ctx) return ctx;
    set({ loading: true, error: null });
    try {
      const built = (await contextFor(run.config)).ctx;
      // The run may have been replaced while loading.
      if (getState().run?.startedAt !== run.startedAt) return null;
      set({ ctx: built, loading: false });
      return built;
    } catch (e) {
      set({ loading: false, error: e instanceof Error ? e.message : String(e) });
      return null;
    }
  },

  dispatch(action) {
    const { run, ctx } = getState();
    if (!run || !ctx) return run;
    const next = runReducer(run, action, ctx);
    if (next !== run) {
      set({ run: next });
      save(next);
      track(run, next, action, ctx);
    }
    return next;
  },

  async clear() {
    set({ run: null, ctx: null, error: null });
    save(null);
  },
}));
