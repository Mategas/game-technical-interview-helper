import { create } from 'zustand';
import { del, get, set as idbSet } from 'idb-keyval';
import { createProvider } from '@/core/ai';
import { providerInfo } from '@/core/ai/catalog';
import type { AiConfig, AiProvider, AiTask, ModelInfo, ProviderKind } from '@/core/ai/types';

const STORE_KEY = 'onsite.ai-link';

interface Persisted {
  kind: ProviderKind;
  baseURL?: string;
  models: Record<AiTask, string>;
  remember: boolean;
  /** Only stored when the player ticked "remember on this device". */
  apiKey?: string;
}

interface AiLinkState {
  /** The active connection. The key lives in memory unless `remember` is on. */
  config: AiConfig | null;
  remember: boolean;
  /** Provider chosen last time, shown pre-selected even when the key was not remembered. */
  lastKind: ProviderKind | null;
  models: ModelInfo[];
  /** Whether the live model list for the active connection is loading or failed. */
  modelsStatus: 'idle' | 'loading' | 'error';
  hydrated: boolean;
  hydrate(): Promise<void>;
  connect(config: AiConfig, remember: boolean, models?: ModelInfo[]): Promise<void>;
  disconnect(): Promise<void>;
  setModel(task: AiTask, model: string): void;
  setRemember(remember: boolean): void;
  /** Fetches the provider's model list (names, prices, context) for the active connection. */
  loadModels(): Promise<void>;
}

let providerCache: { key: string; provider: Promise<AiProvider> } | null = null;

function cacheKey(c: AiConfig) {
  return `${c.kind}|${c.baseURL ?? ''}|${c.apiKey ?? ''}`;
}

async function persist(s: Pick<AiLinkState, 'config' | 'remember'>) {
  if (!s.config) return;
  const value: Persisted = {
    kind: s.config.kind,
    baseURL: s.config.baseURL,
    models: s.config.models,
    remember: s.remember,
    apiKey: s.remember ? s.config.apiKey : undefined,
  };
  try {
    await idbSet(STORE_KEY, value);
  } catch {
    // Private browsing can refuse IndexedDB; the connection still works for this session.
  }
}

export const useAiLink = create<AiLinkState>((set, getState) => ({
  config: null,
  remember: false,
  lastKind: null,
  models: [],
  modelsStatus: 'idle',
  hydrated: false,

  async hydrate() {
    if (getState().hydrated) return;
    try {
      const saved = await get<Persisted>(STORE_KEY);
      if (saved) {
        const info = providerInfo(saved.kind);
        const needsKey = info.auth === 'key' || info.auth === 'oauth';
        const usable = !needsKey || Boolean(saved.apiKey);
        // A connection made while we were reading (e.g. the OpenRouter callback) wins.
        if (!getState().config)
          set({
            lastKind: saved.kind,
            remember: saved.remember,
            config: usable
              ? {
                  kind: saved.kind,
                  baseURL: saved.baseURL,
                  models: saved.models,
                  apiKey: saved.apiKey,
                }
              : null,
          });
      }
    } catch {
      // ignore
    }
    set({ hydrated: true });
    // The model list isn't stored, so fetch it again for a remembered connection.
    if (getState().config && !getState().models.length) void getState().loadModels();
  },

  async connect(config, remember, models = []) {
    providerCache = null;
    set({ config, remember, models, modelsStatus: 'idle', lastKind: config.kind });
    await persist({ config, remember });
  },

  async disconnect() {
    providerCache = null;
    set({ config: null, models: [], modelsStatus: 'idle' });
    try {
      await del(STORE_KEY);
    } catch {
      // ignore
    }
  },

  setModel(task, model) {
    const config = getState().config;
    if (!config) return;
    const next = { ...config, models: { ...config.models, [task]: model } };
    set({ config: next });
    void persist({ config: next, remember: getState().remember });
  },

  setRemember(remember) {
    set({ remember });
    void persist({ config: getState().config, remember });
  },

  async loadModels() {
    const config = getState().config;
    const provider = getAiProvider();
    if (!config || !provider) return;
    set({ modelsStatus: 'loading' });
    try {
      const models = (await (await provider).listModels?.()) ?? [];
      // Ignore the answer if the player switched provider meanwhile.
      if (getState().config !== null && cacheKey(getState().config!) === cacheKey(config))
        set({ models, modelsStatus: 'idle' });
    } catch {
      if (getState().config === config) set({ modelsStatus: 'error' });
    }
  },
}));

/** The connected provider, or null when no AI is linked. */
export function getAiProvider(): Promise<AiProvider> | null {
  const config = useAiLink.getState().config;
  if (!config) return null;
  const key = cacheKey(config);
  if (providerCache?.key !== key) providerCache = { key, provider: createProvider(config) };
  return providerCache.provider;
}

/** Model info for a model id from the last loaded list (prices, free flag). */
export function modelInfo(id: string): ModelInfo | undefined {
  return useAiLink.getState().models.find((m) => m.id === id);
}
