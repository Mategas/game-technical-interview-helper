import { useEffect, useMemo, useState } from 'react';
import { z } from 'zod';
import { useAiLink, getAiProvider } from '@/store/aiLink';
import { useUi } from '@/store/ui';
import {
  PROVIDERS,
  providerInfo,
  type ProviderInfo,
  isAllowedBaseUrl,
  PROVIDER_HOSTS,
} from '@/core/ai/catalog';
import { createProvider, generateObject } from '@/core/ai';
import {
  AI_ERROR_HINTS,
  AiError,
  toAiError,
  type AiTask,
  type ModelInfo,
  type ProviderKind,
} from '@/core/ai/types';
import { estimateCost, formatUsd, modelPrice } from '@/core/ai/cost';
import {
  finishOpenRouterConnect,
  openRouterAuthUrl,
  pendingOpenRouterCode,
} from '@/core/ai/openrouterOAuth';

const REMEMBER_AFTER_OAUTH = 'onsite.openrouter.remember';

/** Completes "Connect with OpenRouter" when the player lands back on the page. Call once at startup. */
export function useOpenRouterCallback() {
  const go = useUi((s) => s.go);
  const connect = useAiLink((s) => s.connect);
  useEffect(() => {
    const code = pendingOpenRouterCode();
    if (!code) return;
    const remember = sessionStorage.getItem(REMEMBER_AFTER_OAUTH) === '1';
    sessionStorage.removeItem(REMEMBER_AFTER_OAUTH);
    void finishOpenRouterConnect(code)
      .then(async (apiKey) => {
        const info = providerInfo('openrouter');
        const config = { kind: 'openrouter' as const, apiKey, models: info.defaultModels };
        const models = await (await createProvider(config)).listModels?.().catch(() => []);
        await connect(
          { ...config, models: pickModels(info, models ?? []) },
          remember,
          models ?? [],
        );
        go('ai');
      })
      .catch((e: unknown) => {
        go('ai');
        alert(e instanceof Error ? e.message : String(e));
      });
  }, [connect, go]);
}

/** Keeps the provider's defaults when available, otherwise picks sensible models from the list. */
function pickModels(info: ProviderInfo, models: ModelInfo[]): Record<AiTask, string> {
  if (!models.length) return info.defaultModels;
  const has = (id: string) => models.some((m) => m.id === id);
  const fallback = models.find((m) => m.free)?.id ?? models[0]!.id;
  return {
    grading: has(info.defaultModels.grading) ? info.defaultModels.grading : fallback,
    generation: has(info.defaultModels.generation) ? info.defaultModels.generation : fallback,
  };
}

export function AiLink() {
  const config = useAiLink((s) => s.config);
  const lastKind = useAiLink((s) => s.lastKind);
  const hydrate = useAiLink((s) => s.hydrate);
  const [picked, setPicked] = useState<ProviderKind | null>(null);

  useEffect(() => {
    void hydrate();
  }, [hydrate]);

  const selected = picked ?? (config ? null : (lastKind ?? null));

  return (
    <div className="screen stack ai-link">
      <div>
        <h1 className="screen__title">AI Link</h1>
        <p className="muted">
          Connect your own AI to grade written and spoken answers like an interviewer, ask follow-up
          questions, and turn your take-home or a job description into a custom run. There is no
          account with this game and no server: requests go straight from this browser to the
          provider you choose, using your key.
        </p>
      </div>

      {config && <Connected onChange={() => setPicked(config.kind)} />}

      <section className="stack">
        <h2 className="h2">{config ? 'Switch provider' : 'Choose a provider'}</h2>
        <div className="provider-grid">
          {PROVIDERS.map((p) => (
            <button
              key={p.kind}
              className="provider-card"
              aria-pressed={selected === p.kind}
              onClick={() => setPicked(p.kind)}
            >
              <span className="provider-card__name">
                {p.name}
                {p.recommended && <span className="badge badge--accent">recommended</span>}
                {p.local && <span className="badge badge--good">private</span>}
              </span>
              <span className="small muted">{p.blurb}</span>
            </button>
          ))}
        </div>
      </section>

      {selected && (
        <ConnectForm key={selected} info={providerInfo(selected)} onDone={() => setPicked(null)} />
      )}

      <p className="small dim">
        No AI? Everything still works: written answers are self-graded with keyword hints, and
        custom runs can be made by copying a prompt into any AI chat you already use.
      </p>
    </div>
  );
}

// ---------------------------------------------------------------------------

function Connected({ onChange }: { onChange: () => void }) {
  const config = useAiLink((s) => s.config)!;
  const models = useAiLink((s) => s.models);
  const remember = useAiLink((s) => s.remember);
  const setModel = useAiLink((s) => s.setModel);
  const setRemember = useAiLink((s) => s.setRemember);
  const disconnect = useAiLink((s) => s.disconnect);
  const info = providerInfo(config.kind);
  const [test, setTest] = useState<{
    state: 'idle' | 'running' | 'ok' | 'error';
    message?: string;
  }>({
    state: 'idle',
  });

  const runTest = async () => {
    setTest({ state: 'running' });
    try {
      const provider = await getAiProvider()!;
      const { result } = await generateObject(
        provider,
        config.models.grading,
        z.object({ ok: z.boolean() }),
        {
          system: 'You are a connection test.',
          prompt: 'Reply with the JSON object {"ok": true} and nothing else.',
          jsonSchema: {
            name: 'test',
            schema: {
              type: 'object',
              additionalProperties: false,
              required: ['ok'],
              properties: { ok: { type: 'boolean' } },
            },
          },
          maxTokens: 2000,
          effort: 'low',
        },
      );
      setTest({ state: 'ok', message: `${result.model ?? config.models.grading} answered.` });
    } catch (e) {
      const err = toAiError(e);
      setTest({ state: 'error', message: `${err.message} ${AI_ERROR_HINTS[err.code]}` });
    }
  };

  return (
    <section className="card stack connected">
      <div className="row">
        <span className="badge badge--good">● connected</span>
        <strong>{info.name}</strong>
        {config.baseURL && <span className="dim small">{config.baseURL}</span>}
      </div>
      <div className="model-pickers">
        <ModelPicker
          key={`g-${config.models.grading}`}
          task="grading"
          label="Grading & follow-ups"
          value={config.models.grading}
          models={models}
          onChange={(m) => setModel('grading', m)}
        />
        <ModelPicker
          key={`p-${config.models.generation}`}
          task="generation"
          label="Generating custom runs"
          value={config.models.generation}
          models={models}
          onChange={(m) => setModel('generation', m)}
        />
      </div>
      <CostExamples
        kind={config.kind}
        models={models}
        grading={config.models.grading}
        generation={config.models.generation}
      />
      <label className="row small">
        <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} />
        Remember this connection on this device (the key is stored in this browser; anyone using
        this browser profile could use it)
      </label>
      <div className="row">
        <button className="btn" onClick={() => void runTest()} disabled={test.state === 'running'}>
          {test.state === 'running' ? 'Testing…' : 'Test connection'}
        </button>
        <button className="btn btn--ghost" onClick={onChange}>
          Change key or settings
        </button>
        <button className="btn btn--danger" onClick={() => void disconnect()}>
          Disconnect
        </button>
        {test.state === 'ok' && <span className="good small">✓ {test.message}</span>}
        {test.state === 'error' && <span className="bad small">✗ {test.message}</span>}
      </div>
      <p className="small dim">{info.privacy}</p>
    </section>
  );
}

const priceOf = modelPrice;

function priceLabel(m: ModelInfo | undefined): string {
  if (!m) return '';
  if (m.free) return 'free';
  if (!m.price) return '';
  const fmt = (n: number) => (n < 1 ? n.toFixed(2) : n.toFixed(n % 1 ? 2 : 0));
  return `$${fmt(m.price.input)} / $${fmt(m.price.output)} per M tokens`;
}

function ModelPicker({
  task,
  label,
  value,
  models,
  onChange,
}: {
  task: AiTask;
  label: string;
  value: string;
  models: ModelInfo[];
  onChange: (m: string) => void;
}) {
  const [text, setText] = useState(value);
  const listId = `models-${task}`;
  const info = priceOf(value, models);
  const unknown = models.length > 0 && !models.some((m) => m.id === value);
  return (
    <div className="field">
      <label htmlFor={`model-${task}`}>{label}</label>
      <input
        id={`model-${task}`}
        type="text"
        list={listId}
        value={text}
        spellCheck={false}
        onChange={(e) => setText(e.target.value)}
        onBlur={() => text.trim() && text !== value && onChange(text.trim())}
        onKeyDown={(e) => e.key === 'Enter' && text.trim() && onChange(text.trim())}
      />
      <datalist id={listId}>
        {models.map((m) => (
          <option key={m.id} value={m.id}>
            {[m.name, priceLabel(m)].filter(Boolean).join(' · ')}
          </option>
        ))}
      </datalist>
      <span className="small dim">
        {priceLabel(info) ||
          (models.length ? `${models.length} models available` : 'type a model id')}
        {unknown && <span className="warn"> · not in this key&apos;s model list</span>}
      </span>
    </div>
  );
}

function CostExamples({
  kind,
  models,
  grading,
  generation,
}: {
  kind: ProviderKind;
  models: ModelInfo[];
  grading: string;
  generation: string;
}) {
  const local = providerInfo(kind).local;
  const g = estimateCost(1500, 2500, local ? { free: true } : priceOf(grading, models));
  const p = estimateCost(60_000, 30_000, local ? { free: true } : priceOf(generation, models));
  if (g.usd === null && p.usd === null) {
    return (
      <p className="small muted">
        This provider doesn&apos;t publish prices to the game, so check its pricing page. As a
        guide, grading one answer uses about 4k tokens and a 30-question pack from a medium
        take-home about 90k.
      </p>
    );
  }
  return (
    <p className="small muted">
      Rough cost: grading one answer {formatUsd(g.usd)} · generating a 30-question pack from a
      medium take-home (~60k tokens) {formatUsd(p.usd)}. The game shows an estimate before every
      send.
    </p>
  );
}

// ---------------------------------------------------------------------------

function ConnectForm({ info, onDone }: { info: ProviderInfo; onDone: () => void }) {
  const connect = useAiLink((s) => s.connect);
  const current = useAiLink((s) => s.config);
  const [apiKey, setApiKey] = useState('');
  const [baseURL, setBaseURL] = useState(
    current?.kind === info.kind && current.baseURL ? current.baseURL : (info.defaultBaseURL ?? ''),
  );
  const [remember, setRemember] = useState(false);
  const [state, setState] = useState<{ busy: boolean; error?: string }>({ busy: false });
  const origin = useMemo(() => (typeof location !== 'undefined' ? location.origin : ''), []);

  const submit = async () => {
    setState({ busy: true });
    const config = {
      kind: info.kind,
      apiKey: apiKey.trim() || undefined,
      baseURL: info.editableBaseURL ? baseURL.trim() : undefined,
      models: info.defaultModels,
    };
    try {
      const provider = await createProvider(config);
      // Listing models checks the key without spending anything.
      let models: ModelInfo[] = [];
      try {
        models = (await provider.listModels?.()) ?? [];
      } catch (e) {
        const err = toAiError(e);
        if (err.code === 'auth' || err.code === 'network') throw err;
      }
      await connect({ ...config, models: pickModels(info, models) }, remember, models);
      setState({ busy: false });
      onDone();
    } catch (e) {
      const err = e instanceof AiError ? e : toAiError(e);
      setState({ busy: false, error: `${err.message} ${AI_ERROR_HINTS[err.code]}` });
    }
  };

  const oauth = async () => {
    sessionStorage.setItem(REMEMBER_AFTER_OAUTH, remember ? '1' : '0');
    location.href = await openRouterAuthUrl();
  };

  const needsKey = info.auth === 'key' || info.auth === 'oauth';

  return (
    <section className="card stack connect-form" aria-label={`Connect ${info.name}`}>
      <h2 className="h2">{info.name}</h2>
      <p className="small muted">{info.cost}</p>
      {info.warning && <div className="callout callout--warn small">⚠ {info.warning}</div>}

      {info.auth === 'oauth' && (
        <div className="stack">
          <button className="btn btn--primary" onClick={() => void oauth()}>
            Connect with OpenRouter
          </button>
          <p className="small dim">
            You approve on openrouter.ai and come back here with a key that belongs to you. You can
            set a spending limit there. Or paste an existing key below.
          </p>
        </div>
      )}

      {info.auth !== 'none' && (
        <div className="field">
          <label htmlFor="ai-key">
            API key{info.auth === 'optional-key' ? ' (if the service needs one)' : ''}{' '}
            {info.keyUrl && (
              <a href={info.keyUrl} target="_blank" rel="noopener noreferrer">
                get a key ↗
              </a>
            )}
          </label>
          <input
            id="ai-key"
            type="password"
            autoComplete="off"
            spellCheck={false}
            placeholder={info.keyPlaceholder}
            value={apiKey}
            onChange={(e) => setApiKey(e.target.value)}
          />
        </div>
      )}

      {info.editableBaseURL && (
        <div className="field">
          <label htmlFor="ai-base">Base URL</label>
          <input
            id="ai-base"
            type="url"
            spellCheck={false}
            value={baseURL}
            onChange={(e) => setBaseURL(e.target.value)}
          />
        </div>
      )}

      {info.editableBaseURL && baseURL.trim() && !isAllowedBaseUrl(baseURL.trim()) && (
        <div className="callout callout--warn small">
          This game can only connect to{' '}
          {PROVIDER_HOSTS.map((h) => h.replace('https://', '')).join(', ')} or a server on this
          computer. It&apos;s a browser security rule that keeps your key from being sent anywhere
          else. To use another service, run the game locally or use OpenRouter.
        </div>
      )}

      {info.local && (
        <div className="callout small">
          The local server must allow requests from this page (CORS).{' '}
          {info.kind === 'ollama' ? (
            <>
              Start Ollama with{' '}
              <code className="inline-code">OLLAMA_ORIGINS={origin} ollama serve</code>.
            </>
          ) : (
            <>
              In LM Studio, open the Developer tab and turn on &quot;Enable CORS&quot; for the local
              server.
            </>
          )}{' '}
          Your browser may also ask for permission to reach devices on your local network.
        </div>
      )}

      <label className="row small">
        <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} />
        Remember on this device
      </label>

      <div className="row">
        <button
          className="btn btn--primary"
          disabled={state.busy || (needsKey && !apiKey.trim())}
          onClick={() => void submit()}
        >
          {state.busy ? 'Connecting…' : info.auth === 'oauth' ? 'Use this key' : 'Connect'}
        </button>
        {state.error && <span className="bad small">✗ {state.error}</span>}
      </div>
      <p className="small dim">{info.privacy} Your key is sent only to this provider.</p>
    </section>
  );
}
