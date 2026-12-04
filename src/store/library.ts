import { create } from 'zustand';
import { get, set as idbSet } from 'idb-keyval';
import { Pack, validatePackLenient } from '@/core/schema/pack';

const STORE_KEY = 'onsite.library';

export interface LibraryEntry {
  pack: Pack;
  savedAt: string;
}

interface LibraryState {
  entries: LibraryEntry[];
  loaded: boolean;
  load(): Promise<void>;
  save(pack: Pack): Promise<void>;
  remove(id: string): Promise<void>;
  find(id: string): LibraryEntry | undefined;
}

async function write(entries: LibraryEntry[]) {
  await idbSet(STORE_KEY, entries);
}

/** Custom packs, kept in this browser's IndexedDB. Nothing is uploaded. */
export const useLibrary = create<LibraryState>((set, getState) => ({
  entries: [],
  loaded: false,

  async load() {
    if (getState().loaded) return;
    try {
      const raw = (await get<unknown[]>(STORE_KEY)) ?? [];
      // Re-validate: stored data may come from an older version of the game.
      const entries = raw.flatMap((e) => {
        const entry = e as { pack?: unknown; savedAt?: unknown };
        const parsed = Pack.safeParse(entry.pack);
        // If a newer rule rejects some of its questions, keep the pack without them.
        const pack = parsed.success ? parsed.data : validatePackLenient(entry.pack).pack;
        return pack
          ? [{ pack, savedAt: typeof entry.savedAt === 'string' ? entry.savedAt : '' }]
          : [];
      });
      set({ entries, loaded: true });
    } catch {
      set({ loaded: true });
    }
  },

  async save(pack) {
    await getState().load();
    const entry: LibraryEntry = { pack, savedAt: new Date().toISOString() };
    const entries = [entry, ...getState().entries.filter((e) => e.pack.meta.id !== pack.meta.id)];
    set({ entries });
    await write(entries);
  },

  async remove(id) {
    const entries = getState().entries.filter((e) => e.pack.meta.id !== id);
    set({ entries });
    await write(entries);
  },

  find(id) {
    return getState().entries.find((e) => e.pack.meta.id === id);
  },
}));

/** A pack id that doesn't clash with one already in the library. */
export function uniquePackId(base: string, entries: readonly LibraryEntry[]): string {
  const taken = new Set(entries.map((e) => e.pack.meta.id));
  if (!taken.has(base)) return base;
  let i = 2;
  while (taken.has(`${base}-${i}`)) i++;
  return `${base}-${i}`;
}

/**
 * Prepares an imported or generated pack for the library: never "builtin", stamped with a date,
 * and with an id that doesn't overwrite a different pack by accident.
 */
export function finalisePack(
  pack: Pack,
  source: 'custom' | 'ai',
  entries: readonly LibraryEntry[],
): Pack {
  const meta = pack.meta;
  return {
    ...pack,
    meta: {
      ...meta,
      source: meta.source === 'ai' ? 'ai' : source,
      createdAt: meta.createdAt ?? new Date().toISOString(),
      id: uniquePackId(meta.id, entries),
    },
  };
}

/** Downloads a pack as a .json file. */
export function downloadPack(pack: Pack) {
  const blob = new Blob([JSON.stringify(pack, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${pack.meta.id}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
