import { useEffect, useMemo, useRef, useState } from 'react';
import type { Pack, Seniority } from '@/core/schema/pack';
import { SENIORITIES } from '@/core/schema/pack';
import { classTopicIds } from '@/core/content/stats';
import { providerInfo } from '@/core/ai/catalog';
import { estimateCost, estimateTokens, formatTokens, formatUsd, modelPrice } from '@/core/ai/cost';
import { AI_ERROR_HINTS, toAiError } from '@/core/ai/types';
import {
  buildCopyPrompt,
  buildGenerationPrompt,
  type PackSource,
  type PromptOptions,
} from '@/core/import/promptBuilder';
import { generatePack, TOKENS_PER_QUESTION, type GeneratedPack } from '@/core/import/generatePack';
import {
  includedTokens,
  packProject,
  renderProject,
  SKIP_LABELS,
  type PackedFile,
} from '@/core/import/projectPacker';
import { filesFromDrop, readFileList, readZip } from '@/core/import/projectFiles';
import { useContent } from '@/store/content';
import { getAiProvider, useAiLink } from '@/store/aiLink';
import { useUi } from '@/store/ui';
import { CopyButton } from '../common/CopyButton';
import { ImportReview, PackImporter, plural } from '../import/ImportReview';

type SourceKind = PackSource['kind'];

interface Form {
  kind: SourceKind;
  title: string;
  brief: string;
  notes: string;
  jobText: string;
  company: string;
  topic: string;
  details: string;
  role: string;
  seniority: Seniority;
  count: number;
}

const SOURCES: { kind: SourceKind; icon: string; name: string; desc: string }[] = [
  {
    kind: 'project',
    icon: '🧳',
    name: 'Defend my take-home',
    desc: 'Questions about YOUR solution: design choices, scaling, failure modes, bugs in your own code, and the business domain.',
  },
  {
    kind: 'job',
    icon: '📄',
    name: 'Prepare for a job ad',
    desc: 'Paste a job description and get the questions its interviewers are likely to ask.',
  },
  {
    kind: 'topic',
    icon: '📚',
    name: 'Learn a topic',
    desc: 'Any niche stack or concept, e.g. "Snowflake cost tuning" or "Rust async".',
  },
];

const SENIORITY_NAMES: Record<Seniority, string> = {
  junior: 'Junior',
  mid: 'Mid',
  senior: 'Senior',
  staff: 'Staff',
};
const COUNTS = [10, 20, 30];

/** Above this, files are better attached in the AI chat than pasted into the prompt. */
const INLINE_TOKEN_LIMIT = 25_000;
/** Without a known context size, warn above this. */
const DEFAULT_CONTEXT_WARN = 150_000;

const download = (name: string, text: string) => {
  const url = URL.createObjectURL(new Blob([text], { type: 'text/plain' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};

/** Builds a custom pack from a take-home project, a job description or a topic. */
export function CustomRun() {
  const index = useContent((s) => s.index);
  const loadIndex = useContent((s) => s.loadIndex);
  const studyPack = useUi((s) => s.studyPack);
  const playPack = useUi((s) => s.playPack);
  const go = useUi((s) => s.go);
  const [form, setForm] = useState<Form>({
    kind: 'project',
    title: '',
    brief: '',
    notes: '',
    jobText: '',
    company: '',
    topic: '',
    details: '',
    role: 'data-engineer',
    seniority: 'mid',
    count: 20,
  });
  const [files, setFiles] = useState<PackedFile[] | null>(null);
  const [saved, setSaved] = useState<Pack | null>(null);

  useEffect(() => {
    void loadIndex();
  }, [loadIndex]);

  const set = (patch: Partial<Form>) => setForm((f) => ({ ...f, ...patch }));

  const options = useMemo<PromptOptions | null>(() => {
    if (!index) return null;
    const cls = index.classes.find((c) => c.id === form.role);
    const topicIds = cls ? classTopicIds(cls, index) : index.topics.map((t) => t.id);
    const knownTopics = topicIds.map((id) => ({
      id,
      name: index.topics.find((t) => t.id === id)?.name ?? id,
    }));
    let source: PackSource;
    switch (form.kind) {
      case 'project':
        source = {
          kind: 'project',
          title: form.title.trim() || 'my take-home project',
          brief: form.brief.trim() || undefined,
          notes: form.notes.trim() || undefined,
          files: files ?? [],
        };
        break;
      case 'job':
        source = {
          kind: 'job',
          text: form.jobText.trim(),
          company: form.company.trim() || undefined,
        };
        break;
      case 'topic':
        source = {
          kind: 'topic',
          topic: form.topic.trim(),
          details: form.details.trim() || undefined,
        };
        break;
    }
    return { source, role: cls?.name, seniority: form.seniority, count: form.count, knownTopics };
  }, [index, form, files]);

  const missing =
    form.kind === 'project'
      ? !form.title.trim()
        ? 'Give the project a name.'
        : null
      : form.kind === 'job'
        ? form.jobText.trim().length < 80
          ? 'Paste the job description.'
          : null
        : !form.topic.trim()
          ? 'Name a topic.'
          : null;

  if (saved) {
    return (
      <div className="screen stack custom-run">
        <h1 className="screen__title">Pack saved</h1>
        <div className="callout callout--good">
          <strong>{saved.meta.title}</strong> is in your library with {saved.questions.length}{' '}
          questions.
        </div>
        <div className="row">
          <button className="btn btn--primary" autoFocus onClick={() => playPack(saved.meta.id)}>
            ▶ Play as a run
          </button>
          <button className="btn" onClick={() => studyPack(saved.meta.id)}>
            ✎ Study it now
          </button>
          <button className="btn" onClick={() => go('library')}>
            Open the library
          </button>
          <button
            className="btn btn--ghost"
            onClick={() => {
              setSaved(null);
              setFiles(null);
            }}
          >
            Make another
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="screen stack custom-run">
      <div>
        <h1 className="screen__title">Custom pack</h1>
        <p className="muted">
          Turn your take-home, a job ad or any topic into practice questions. Your own AI writes
          them, or any AI chat you already use if you copy a prompt.
        </p>
      </div>

      <section className="stack" aria-labelledby="cr-what">
        <h2 className="h2" id="cr-what">
          1 · What do you want to practise?
        </h2>
        <div className="mode-cards" role="radiogroup" aria-label="Pack source">
          {SOURCES.map((s) => (
            <button
              key={s.kind}
              role="radio"
              aria-checked={form.kind === s.kind}
              className="mode-card"
              onClick={() => set({ kind: s.kind })}
            >
              <span className="mode-card__name">
                {s.icon} {s.name}
              </span>
              <span className="small muted">{s.desc}</span>
            </button>
          ))}
        </div>

        {form.kind === 'project' && (
          <ProjectFields form={form} set={set} files={files} setFiles={setFiles} />
        )}
        {form.kind === 'job' && (
          <>
            <div className="field">
              <label htmlFor="cr-job">Job description</label>
              <textarea
                id="cr-job"
                rows={8}
                value={form.jobText}
                onChange={(e) => set({ jobText: e.target.value })}
                placeholder="Paste the whole ad: responsibilities, requirements, tech stack…"
              />
            </div>
            <div className="field">
              <label htmlFor="cr-company">Company (optional)</label>
              <input
                id="cr-company"
                type="text"
                value={form.company}
                onChange={(e) => set({ company: e.target.value })}
              />
            </div>
          </>
        )}
        {form.kind === 'topic' && (
          <>
            <div className="field">
              <label htmlFor="cr-topic">Topic</label>
              <input
                id="cr-topic"
                type="text"
                value={form.topic}
                onChange={(e) => set({ topic: e.target.value })}
                placeholder="e.g. Snowflake cost tuning"
              />
            </div>
            <div className="field">
              <label htmlFor="cr-details">Focus (optional)</label>
              <textarea
                id="cr-details"
                rows={3}
                value={form.details}
                onChange={(e) => set({ details: e.target.value })}
                placeholder="What to concentrate on, what you already know…"
              />
            </div>
          </>
        )}
      </section>

      <section className="stack" aria-labelledby="cr-interview">
        <h2 className="h2" id="cr-interview">
          2 · The interview
        </h2>
        <div className="custom-run__row">
          <div className="field">
            <label htmlFor="cr-role">Role</label>
            <select
              id="cr-role"
              aria-describedby="cr-role-hint"
              value={form.role}
              onChange={(e) => set({ role: e.target.value })}
            >
              <option value="">Any role</option>
              {index?.guilds
                .filter((g) => g.id !== 'core')
                .map((g) => (
                  <optgroup key={g.id} label={g.name}>
                    {index.classes
                      .filter((c) => c.guild === g.id)
                      .map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                  </optgroup>
                ))}
            </select>
            <span id="cr-role-hint" className="small dim">
              Shapes the questions and tags them with the bank&apos;s topics, so they count toward
              your mastery.
            </span>
          </div>
          <fieldset className="field">
            <legend>Seniority</legend>
            <div className="chips">
              {SENIORITIES.map((s) => (
                <button
                  key={s}
                  className="chip"
                  aria-pressed={form.seniority === s}
                  onClick={() => set({ seniority: s })}
                >
                  {SENIORITY_NAMES[s]}
                </button>
              ))}
            </div>
          </fieldset>
          <fieldset className="field">
            <legend>Questions</legend>
            <div className="chips">
              {COUNTS.map((c) => (
                <button
                  key={c}
                  className="chip"
                  aria-pressed={form.count === c}
                  onClick={() => set({ count: c })}
                >
                  {c}
                </button>
              ))}
            </div>
          </fieldset>
        </div>
      </section>

      <section className="stack" aria-labelledby="cr-make">
        <h2 className="h2" id="cr-make">
          3 · Make the pack
        </h2>
        {missing || !options ? (
          <p className="dim">{missing ?? 'Loading…'}</p>
        ) : (
          <MakePack options={options} files={files} onSaved={setSaved} />
        )}
      </section>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Project upload and "what will be sent"
// ---------------------------------------------------------------------------

function ProjectFields({
  form,
  set,
  files,
  setFiles,
}: {
  form: Form;
  set: (p: Partial<Form>) => void;
  files: PackedFile[] | null;
  setFiles: (f: PackedFile[] | null) => void;
}) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const folderRef = useRef<HTMLInputElement>(null);
  const zipRef = useRef<HTMLInputElement>(null);

  const load = async (read: () => Promise<Parameters<typeof packProject>[0]>, name?: string) => {
    setLoading(true);
    setError(null);
    try {
      const raw = await read();
      if (!raw.length) throw new Error('No files found.');
      setFiles(packProject(raw));
      if (name && !form.title.trim()) set({ title: name });
    } catch (e) {
      setError(`Couldn't read the project: ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      setLoading(false);
    }
  };

  const onFolder = (list: FileList | null) => {
    if (!list?.length) return;
    const first = (list[0] as File & { webkitRelativePath?: string }).webkitRelativePath;
    void load(() => readFileList([...list]), first?.split('/')[0]);
  };
  const onZip = (file: File | undefined) => {
    if (file) void load(() => readZip(file), file.name.replace(/\.zip$/i, ''));
  };
  const onDrop = (dt: DataTransfer) => {
    const files = [...dt.files];
    if (files.length === 1 && /\.zip$/i.test(files[0]!.name)) {
      onZip(files[0]);
      return;
    }
    void load(async () => readFileList(await filesFromDrop(dt)));
  };

  return (
    <div className="stack">
      <div className="field">
        <label htmlFor="cr-title">Project name</label>
        <input
          id="cr-title"
          type="text"
          value={form.title}
          onChange={(e) => set({ title: e.target.value })}
          placeholder="e.g. Orders pipeline take-home"
        />
      </div>

      <div
        className={`dropzone ${dragging ? 'dropzone--over' : ''}`}
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          onDrop(e.dataTransfer);
        }}
      >
        <div>
          Drop your project folder or a .zip here, or{' '}
          <button className="btn btn--small" onClick={() => folderRef.current?.click()}>
            choose a folder
          </button>{' '}
          <button className="btn btn--small" onClick={() => zipRef.current?.click()}>
            choose a .zip
          </button>
        </div>
        <div className="small dim">
          Read in this browser: nothing is sent until you make the pack, and then only the files you
          select. Dependencies, build output, binaries, lockfiles and credential files are left out,
          and anything that looks like a password or key is redacted.
        </div>
        <input
          ref={folderRef}
          type="file"
          hidden
          aria-label="Project folder"
          multiple
          {...{ webkitdirectory: '' }}
          onChange={(e) => {
            onFolder(e.target.files);
            e.target.value = '';
          }}
        />
        <input
          ref={zipRef}
          type="file"
          hidden
          aria-label="Project zip"
          accept=".zip,application/zip"
          onChange={(e) => {
            onZip(e.target.files?.[0]);
            e.target.value = '';
          }}
        />
        {loading && <div className="small">Reading files…</div>}
        {error && <div className="bad small">{error}</div>}
      </div>

      {files && <FileReview files={files} onChange={setFiles} />}

      <div className="field">
        <label htmlFor="cr-brief">Assignment brief (optional, recommended)</label>
        <textarea
          id="cr-brief"
          rows={4}
          value={form.brief}
          onChange={(e) => set({ brief: e.target.value })}
          placeholder="Paste the task description you were given."
        />
      </div>
      <div className="field">
        <label htmlFor="cr-notes">Anything else? (optional)</label>
        <textarea
          id="cr-notes"
          rows={2}
          value={form.notes}
          onChange={(e) => set({ notes: e.target.value })}
          placeholder="The business domain, what the interviewers care about, parts you're unsure of…"
        />
      </div>
    </div>
  );
}

const HIDDEN_SKIPS = new Set(['dependency-or-build', 'os-junk']);
const MAX_ROWS = 400;

function FileReview({
  files,
  onChange,
}: {
  files: PackedFile[];
  onChange: (f: PackedFile[]) => void;
}) {
  const included = files.filter((f) => f.include);
  const hidden = files.filter((f) => !f.include && f.skip && HIDDEN_SKIPS.has(f.skip)).length;
  const excluded = files.filter((f) => !f.include && !(f.skip && HIDDEN_SKIPS.has(f.skip)));
  const redacted = included.filter((f) => f.secrets.length).length;
  const toggle = (path: string, include: boolean) =>
    onChange(files.map((f) => (f.path === path ? { ...f, include } : f)));

  const row = (f: PackedFile) => (
    <li key={f.path} className="file-row">
      <label className="row">
        <input
          type="checkbox"
          checked={f.include}
          disabled={!f.content}
          onChange={(e) => toggle(f.path, e.target.checked)}
        />
        <span className="file-row__path">{f.path}</span>
      </label>
      <span className="row file-row__notes">
        {f.skip && !f.include && <span className="badge">{SKIP_LABELS[f.skip]}</span>}
        {f.secrets.length > 0 && (
          <span className="badge badge--warn" title={f.secrets.join(', ')}>
            {f.secrets.length} secret{f.secrets.length === 1 ? '' : 's'} redacted
          </span>
        )}
        {f.sampled && <span className="badge">first lines only</span>}
        {f.notebook && <span className="badge">outputs removed</span>}
        <span className="dim small">{f.content ? `${formatTokens(f.tokens)} tok` : ''}</span>
      </span>
    </li>
  );

  return (
    <section className="card stack file-review" aria-label="What will be sent">
      <div className="row">
        <strong>What will be sent</strong>
        <span className="badge badge--accent">
          {included.length} of {files.length - hidden} files
        </span>
        <span className="badge">≈ {formatTokens(includedTokens(files))} tokens</span>
        {redacted > 0 && (
          <span className="badge badge--warn">secrets redacted in {plural(redacted, 'file')}</span>
        )}
        <span className="library__spacer" />
        <button
          className="btn btn--ghost btn--small"
          onClick={() => onChange(files.map((f) => ({ ...f, include: false })))}
        >
          Select none
        </button>
        <button
          className="btn btn--ghost btn--small"
          onClick={() => onChange(files.map((f) => ({ ...f, include: !f.skip })))}
        >
          Reset
        </button>
      </div>
      <p className="small dim">
        Untick anything you&apos;d rather not send, such as confidential data samples. Redacted
        values are replaced with [REDACTED] before anything leaves this page.
      </p>
      <ul className="file-list">{included.slice(0, MAX_ROWS).map(row)}</ul>
      {included.length > MAX_ROWS && (
        <p className="small dim">…and {included.length - MAX_ROWS} more selected files.</p>
      )}
      {excluded.length > 0 && (
        <details>
          <summary className="small">Not sent ({excluded.length})</summary>
          <ul className="file-list">{excluded.slice(0, MAX_ROWS).map(row)}</ul>
        </details>
      )}
      {hidden > 0 && (
        <p className="small dim">{hidden} dependency, build and system files ignored.</p>
      )}
    </section>
  );
}

// ---------------------------------------------------------------------------
// Generation: with the player's AI, or copy-paste into any AI chat
// ---------------------------------------------------------------------------

function MakePack({
  options,
  files,
  onSaved,
}: {
  options: PromptOptions;
  files: PackedFile[] | null;
  onSaved: (p: Pack) => void;
}) {
  const config = useAiLink((s) => s.config);
  const go = useUi((s) => s.go);
  const [tab, setTab] = useState<'ai' | 'copy'>(config ? 'ai' : 'copy');
  const [allowed, setAllowed] = useState(false);
  // A take-home goes to an outside service, unless it's the AI tab with a model on this computer.
  const local = Boolean(config && providerInfo(config.kind).local);
  const mustConfirm = options.source.kind === 'project' && !(tab === 'ai' && local);
  const blocked = mustConfirm && !allowed;

  return (
    <div className="stack">
      <div className="tabs-inline" role="tablist" aria-label="How to make the pack">
        <button
          role="tab"
          aria-selected={tab === 'ai'}
          className="tab-inline"
          onClick={() => setTab('ai')}
        >
          ◎ With your AI {config ? '' : '(not connected)'}
        </button>
        <button
          role="tab"
          aria-selected={tab === 'copy'}
          className="tab-inline"
          onClick={() => setTab('copy')}
        >
          ⎘ With any AI chat (copy a prompt)
        </button>
      </div>
      {mustConfirm && (
        <div className="callout callout--warn stack take-home-warning">
          <strong>Check you&apos;re allowed to share this take-home</strong>
          <span className="small">
            To write the questions, your brief, notes and the selected files are sent to a third
            party:{' '}
            {tab === 'ai'
              ? config?.kind === 'openrouter'
                ? 'OpenRouter and the company that runs the model you picked'
                : config
                  ? providerInfo(config.kind).name
                  : 'the AI provider you connect'
              : 'the AI chat you paste the prompt into'}
            . Depending on the service and your plan, it may keep what you send, staff may read it,
            and it may be used to train AI models. Take-homes are often confidential or covered by
            an NDA, so check the company&apos;s terms, or ask them, before you send it. A local
            model (Ollama or LM Studio, in AI Link) keeps everything on your computer.
          </span>
          <label className="row small">
            <input
              type="checkbox"
              checked={allowed}
              onChange={(e) => setAllowed(e.target.checked)}
            />
            I&apos;ve checked that I&apos;m allowed to share this take-home with an AI service
          </label>
        </div>
      )}
      {blocked ? (
        <p className="small dim">Confirm the box above to make the pack.</p>
      ) : tab === 'ai' ? (
        config ? (
          <GenerateWithAi options={options} onSaved={onSaved} />
        ) : (
          <div className="callout stack">
            <span>
              Connect your own AI (OpenRouter has free models, Gemini has a free key, or run one
              locally) to make packs in one click.
            </span>
            <div className="row">
              <button className="btn btn--primary btn--small" onClick={() => go('ai')}>
                Open AI Link
              </button>
              <button className="btn btn--ghost btn--small" onClick={() => setTab('copy')}>
                Use copy and paste instead
              </button>
            </div>
          </div>
        )
      ) : (
        <CopyPrompt
          key={files ? `${files.length}` : 'none'}
          options={options}
          files={files}
          onSaved={onSaved}
        />
      )}
    </div>
  );
}

interface Progress {
  chars: number;
  questions: number;
  seconds: number;
}

function GenerateWithAi({
  options,
  onSaved,
}: {
  options: PromptOptions;
  onSaved: (p: Pack) => void;
}) {
  const config = useAiLink((s) => s.config)!;
  const models = useAiLink((s) => s.models);
  const info = providerInfo(config.kind);
  const model = config.models.generation;
  const [state, setState] = useState<
    | { name: 'idle'; error?: string }
    | { name: 'running'; progress: Progress }
    | { name: 'done'; generated: GeneratedPack }
  >({ name: 'idle' });
  const controller = useRef<AbortController | null>(null);

  useEffect(() => () => controller.current?.abort(), []);

  const estimate = useMemo(() => {
    const { system, prompt } = buildGenerationPrompt(options);
    const input = estimateTokens(system) + estimateTokens(prompt);
    const output = options.count * TOKENS_PER_QUESTION;
    const price = info.local ? { free: true } : modelPrice(model, models);
    return { input, output, cost: estimateCost(input, output, price) };
  }, [options, info.local, model, models]);

  const context = models.find((m) => m.id === model)?.contextTokens;
  const tooBig = context ? estimate.input + estimate.output > context : false;
  const large = !context && estimate.input > DEFAULT_CONTEXT_WARN;
  const isProject = options.source.kind === 'project';

  const run = async () => {
    const ac = new AbortController();
    controller.current = ac;
    const started = Date.now();
    let text = '';
    let last = 0;
    setState({ name: 'running', progress: { chars: 0, questions: 0, seconds: 0 } });
    try {
      const provider = await getAiProvider()!;
      const generated = await generatePack(provider, model, options, {
        signal: ac.signal,
        onText: (delta) => {
          text += delta;
          const now = Date.now();
          if (now - last < 250) return;
          last = now;
          setState({
            name: 'running',
            progress: {
              chars: text.length,
              questions: text.match(/"modelAnswer"\s*:/g)?.length ?? 0,
              seconds: Math.round((now - started) / 1000),
            },
          });
        },
      });
      if (!ac.signal.aborted) setState({ name: 'done', generated });
    } catch (e) {
      const err = toAiError(e);
      setState({
        name: 'idle',
        error: err.code === 'aborted' ? undefined : `${err.message} ${AI_ERROR_HINTS[err.code]}`,
      });
    }
  };

  const aiFix = async (prompt: string) => {
    const provider = await getAiProvider()!;
    const { system } = buildGenerationPrompt(options);
    const r = await provider.complete(model, {
      system,
      prompt,
      maxTokens: 16_000,
      effort: 'medium',
    });
    return r.text;
  };

  if (state.name === 'done') {
    const g = state.generated;
    return (
      <div className="stack">
        <div className="small muted">
          {g.model ?? model} used {formatTokens(g.usage.inputTokens)} input and{' '}
          {formatTokens(g.usage.outputTokens)} output tokens
          {g.fixed
            ? `; ${plural(g.fixed, 'broken question')} ${g.fixed === 1 ? 'was' : 'were'} fixed automatically`
            : ''}
          .
          {g.truncated && ' The answer hit the length limit, so the last questions may be missing.'}
        </div>
        <ImportReview
          result={g.result}
          rawText={g.text}
          source="ai"
          onSaved={onSaved}
          aiFix={aiFix}
        />
        <button className="btn btn--ghost btn--small" onClick={() => setState({ name: 'idle' })}>
          Discard and generate again
        </button>
      </div>
    );
  }

  return (
    <div className="card stack">
      <div className="row">
        <span className="badge badge--good">● {info.name}</span>
        <span className="small">{model}</span>
      </div>
      <div className="small">
        Sends ≈ {formatTokens(estimate.input)} tokens and gets back ≈{' '}
        {formatTokens(estimate.output)}: <strong>{formatUsd(estimate.cost.usd)}</strong>
        {estimate.cost.usd === null && ' (check the model page for prices)'}. Models that think
        before answering use more.
      </div>
      {tooBig && (
        <div className="callout callout--bad small">
          This is more than the model can read at once ({formatTokens(context!)} tokens). Untick
          some files above, or pick a model with a bigger context in AI Link.
        </div>
      )}
      {large && (
        <div className="callout callout--warn small">
          That&apos;s a big request. If the model refuses it as too long, untick some files.
        </div>
      )}
      {isProject && info.warning && (
        <div className="callout callout--warn small">{info.warning}</div>
      )}
      <p className="small dim">{info.privacy}</p>
      {state.name === 'running' ? (
        <div className="row">
          <span className="spinner" aria-hidden="true" />
          <span className="small" aria-live="polite">
            {state.progress.chars
              ? `Writing… ≈ ${state.progress.questions} questions so far (${formatTokens(state.progress.chars)} characters, ${state.progress.seconds}s)`
              : 'Waiting for the model… big projects and thinking models can take a minute or two.'}
          </span>
          <button className="btn btn--ghost btn--small" onClick={() => controller.current?.abort()}>
            Cancel
          </button>
        </div>
      ) : (
        <div className="row">
          <button className="btn btn--primary" disabled={tooBig} onClick={() => void run()}>
            Generate {options.count} questions
          </button>
          {state.error && <span className="bad small">{state.error}</span>}
        </div>
      )}
    </div>
  );
}

function CopyPrompt({
  options,
  files,
  onSaved,
}: {
  options: PromptOptions;
  files: PackedFile[] | null;
  onSaved: (p: Pack) => void;
}) {
  const fileTokens = files ? includedTokens(files) : 0;
  const hasFiles = options.source.kind === 'project' && fileTokens > 0;
  const [inline, setInline] = useState(fileTokens <= INLINE_TOKEN_LIMIT);
  const prompt = useMemo(
    () => buildCopyPrompt(options, hasFiles && inline),
    [options, hasFiles, inline],
  );
  const slug = (options.source.kind === 'project' ? options.source.title : 'pack')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

  return (
    <div className="stack">
      <ol className="steps stack">
        <li>
          <div className="row">
            <CopyButton text={prompt} label="Copy the prompt" className="btn btn--primary" />
            <button
              className="btn btn--small"
              onClick={() => download(`${slug}-prompt.txt`, prompt)}
            >
              Download it as .txt
            </button>
            <span className="dim small">≈ {formatTokens(estimateTokens(prompt))} tokens</span>
          </div>
          {hasFiles && (
            <div className="stack small">
              <label className="row">
                <input
                  type="checkbox"
                  checked={inline}
                  onChange={(e) => setInline(e.target.checked)}
                />
                Put my selected files into the prompt
              </label>
              {!inline && (
                <div className="row">
                  <span className="muted">
                    Attach your project in the AI chat instead, for example as one file:
                  </span>
                  <button
                    className="btn btn--small"
                    onClick={() => download(`${slug}-project.txt`, renderProject(files!))}
                  >
                    Download the selected files as one .txt
                  </button>
                </div>
              )}
              {inline && fileTokens > INLINE_TOKEN_LIMIT && (
                <span className="warn">
                  That&apos;s a long prompt; some chat apps cut long pastes. Attaching the files is
                  safer.
                </span>
              )}
            </div>
          )}
          {options.source.kind === 'project' && !hasFiles && (
            <p className="small muted">
              Attach your solution (files or a zip) to the message in your AI chat.
            </p>
          )}
        </li>
        <li>
          Paste it into ChatGPT, Claude, Gemini or any AI chat. A model with a large context and
          good reasoning gives better questions.
        </li>
        <li>
          Paste the answer below, or upload the .json file it gave you.
          <PackImporter source="ai" onSaved={onSaved} placeholder="Paste the AI's answer here" />
        </li>
      </ol>
    </div>
  );
}
