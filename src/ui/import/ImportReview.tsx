import { useMemo, useRef, useState } from 'react';
import type { Pack } from '@/core/schema/pack';
import { QUESTION_TYPE_LABELS, type QuestionType } from '@/core/schema/question';
import {
  fixUpPrompt,
  mergeFixes,
  parseAiOutput,
  rawQuestionsOf,
  type ImportResult,
} from '@/core/import/parseAiOutput';
import { finalisePack, useLibrary } from '@/store/library';
import { CopyButton } from '../common/CopyButton';

const MAX_UPLOAD_BYTES = 5_000_000;

export const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

/** First paragraph of a markdown prompt, as plain-ish text for lists. */
export function summaryLine(md: string, max = 110): string {
  const first = md
    .split(/\n\s*\n/)[0]!
    .replace(/[`*_#>]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  return first.length > max ? `${first.slice(0, max - 1)}…` : first;
}

/**
 * Paste or upload a pack (or an AI tool's raw answer), check it, and review it before saving.
 */
export function PackImporter({
  source = 'custom',
  onSaved,
  placeholder,
}: {
  source?: 'custom' | 'ai';
  onSaved: (pack: Pack) => void;
  placeholder?: string;
}) {
  const [text, setText] = useState('');
  const [checked, setChecked] = useState<{ text: string; result: ImportResult } | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const check = (t: string) => setChecked({ text: t, result: parseAiOutput(t) });

  const upload = async (file: File | undefined) => {
    setFileError(null);
    if (!file) return;
    if (file.size > MAX_UPLOAD_BYTES) {
      setFileError('That file is over 5 MB, which is too big for a question pack.');
      return;
    }
    const t = await file.text();
    setText(t);
    check(t);
  };

  return (
    <div className="stack importer">
      <textarea
        aria-label="Pack JSON or AI answer"
        className="importer__input"
        rows={8}
        spellCheck={false}
        placeholder={
          placeholder ?? 'Paste a pack (.json) or the whole answer from your AI tool here.'
        }
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          setChecked(null);
        }}
      />
      <div className="row">
        <button className="btn btn--primary" disabled={!text.trim()} onClick={() => check(text)}>
          Check
        </button>
        <span className="dim small">or</span>
        <button className="btn" onClick={() => fileRef.current?.click()}>
          Upload a .json file
        </button>
        <input
          ref={fileRef}
          type="file"
          accept=".json,application/json,.txt,text/plain"
          hidden
          aria-label="Pack file"
          onChange={(e) => {
            void upload(e.target.files?.[0]);
            e.target.value = '';
          }}
        />
        {fileError && <span className="bad small">{fileError}</span>}
      </div>
      {checked && (
        <ImportReview
          key={checked.text}
          result={checked.result}
          rawText={checked.text}
          source={source}
          onSaved={onSaved}
        />
      )}
    </div>
  );
}

/**
 * What came out of an import: problems, a fix-up loop for rejected questions, a preview of the
 * pack, and Save to library.
 */
export function ImportReview({
  result,
  rawText,
  source,
  onSaved,
  aiFix,
}: {
  result: ImportResult;
  rawText: string;
  source: 'custom' | 'ai';
  onSaved: (pack: Pack) => void;
  /** With an AI connected: send the fix-up prompt and return its answer. */
  aiFix?: (prompt: string) => Promise<string>;
}) {
  const [pack, setPack] = useState<Pack | null>(result.pack);
  const [current, setCurrent] = useState<ImportResult>(result);
  const [fixText, setFixText] = useState('');
  const [fixNote, setFixNote] = useState<string | null>(null);
  const [fixing, setFixing] = useState(false);
  const [saving, setSaving] = useState(false);
  const entries = useLibrary((s) => s.entries);
  const save = useLibrary((s) => s.save);

  // Re-send only the broken questions when we can find them; otherwise the whole answer.
  const prompt = useMemo(() => {
    const raw = rawQuestionsOf(rawText);
    const broken = current.rejected.filter((r) => r.index >= 0).map((r) => raw[r.index]);
    const original =
      broken.length && broken.every(Boolean) ? JSON.stringify(broken) : rawText.slice(0, 60_000);
    return fixUpPrompt(current, original);
  }, [current, rawText]);
  const hasProblems = current.fatal.length > 0 || current.rejected.length > 0;

  const applyFix = (answer: string) => {
    if (!pack) {
      // Nothing usable yet: treat the answer as a fresh attempt.
      const again = parseAiOutput(answer);
      setPack(again.pack);
      setCurrent(again);
      setFixNote(
        again.pack ? `Got ${again.pack.questions.length} valid questions.` : 'Still no valid pack.',
      );
      return;
    }
    const merged = mergeFixes(pack, answer);
    setPack(merged.pack);
    const fixedIds = new Set(merged.pack.questions.map((q) => q.id));
    setCurrent({
      ...current,
      fatal: [],
      rejected: current.rejected.filter((r) => r.index >= 0 && !(r.id && fixedIds.has(r.id))),
    });
    setFixNote(
      merged.added
        ? `Added ${merged.added} fixed question${merged.added === 1 ? '' : 's'}.`
        : `No new valid questions in that answer${merged.result.fatal[0] ? `: ${merged.result.fatal[0]}` : '.'}`,
    );
    setFixText('');
  };

  const runAiFix = async () => {
    if (!aiFix) return;
    setFixing(true);
    setFixNote(null);
    try {
      applyFix(await aiFix(prompt));
    } catch (e) {
      setFixNote(`The fix-up request failed: ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      setFixing(false);
    }
  };

  const saveToLibrary = async () => {
    if (!pack) return;
    setSaving(true);
    try {
      const final = finalisePack(pack, source, entries);
      await save(final);
      onSaved(final);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="stack import-review" role="region" aria-label="Import review">
      {current.repaired && pack && (
        <div className="callout callout--warn small">
          The JSON had to be repaired (it was cut off or had syntax errors). Check that the last
          questions look complete.
        </div>
      )}

      {hasProblems && (
        <div className={`callout ${pack ? 'callout--warn' : 'callout--bad'} stack`}>
          <div className="callout__title">
            {pack
              ? `${current.rejected.length} question${current.rejected.length === 1 ? '' : 's'} didn't pass the checks`
              : 'No usable pack found'}
          </div>
          {current.fatal.map((f) => (
            <div key={f} className="small">
              {f}
            </div>
          ))}
          {current.rejected.length > 0 && (
            <details>
              <summary className="small">Show the problems</summary>
              <ul className="small import-review__problems">
                {current.rejected.map((r, i) => (
                  <li key={i}>
                    {r.index >= 0 ? `questions[${r.index}]` : 'pack'}
                    {r.id ? ` (${r.id})` : ''}: {r.errors.slice(0, 4).join('; ')}
                    {r.errors.length > 4 ? ` (+${r.errors.length - 4} more)` : ''}
                  </li>
                ))}
              </ul>
            </details>
          )}
          <div className="row">
            {aiFix && (
              <button
                className="btn btn--primary btn--small"
                disabled={fixing}
                onClick={() => void runAiFix()}
              >
                {fixing ? 'Asking your AI…' : 'Ask your AI to fix them'}
              </button>
            )}
            <CopyButton text={prompt} label="Copy fix-up prompt" />
            <span className="dim small">
              {aiFix ? 'or paste' : 'Paste'} it into the same AI chat, then paste the answer below.
            </span>
          </div>
          <textarea
            aria-label="Fixed questions"
            rows={3}
            spellCheck={false}
            placeholder="Paste the AI's corrected questions here"
            value={fixText}
            onChange={(e) => setFixText(e.target.value)}
          />
          <div className="row">
            <button
              className="btn btn--small"
              disabled={!fixText.trim()}
              onClick={() => applyFix(fixText)}
            >
              Add fixes
            </button>
            {fixNote && <span className="small muted">{fixNote}</span>}
          </div>
        </div>
      )}
      {!hasProblems && fixNote && <div className="small muted">{fixNote}</div>}

      {pack && (
        <PackPreview pack={pack} onChange={setPack}>
          <button
            className="btn btn--primary"
            disabled={saving}
            onClick={() => void saveToLibrary()}
          >
            {saving ? 'Saving…' : `Save ${pack.questions.length} questions to the library`}
          </button>
        </PackPreview>
      )}
    </div>
  );
}

/** Title, stats, topics, glossary and the question list, with the title and description editable. */
export function PackPreview({
  pack,
  onChange,
  children,
}: {
  pack: Pack;
  onChange?: (p: Pack) => void;
  children?: React.ReactNode;
}) {
  const types = useMemo(() => {
    const m = new Map<QuestionType, number>();
    for (const q of pack.questions) m.set(q.type, (m.get(q.type) ?? 0) + 1);
    return [...m.entries()].sort((a, b) => b[1] - a[1]);
  }, [pack]);
  const setMeta = (patch: Partial<Pack['meta']>) =>
    onChange?.({ ...pack, meta: { ...pack.meta, ...patch } });

  return (
    <section className="card stack pack-preview" aria-label="Pack preview">
      {onChange ? (
        <div className="field">
          <label htmlFor="pack-title">Title</label>
          <input
            id="pack-title"
            type="text"
            value={pack.meta.title}
            onChange={(e) => setMeta({ title: e.target.value })}
          />
        </div>
      ) : (
        <h2 className="h2">{pack.meta.title}</h2>
      )}
      {pack.meta.description && <p className="muted small">{pack.meta.description}</p>}
      <div className="row small">
        <span className="badge badge--accent">{pack.questions.length} questions</span>
        {types.map(([t, n]) => (
          <span key={t} className="badge">
            {QUESTION_TYPE_LABELS[t]} ×{n}
          </span>
        ))}
      </div>
      <div className="row small">
        <span className="dim">Topics:</span>
        {pack.meta.topics.map((t) => (
          <span key={t.id} className="badge">
            {t.name}
          </span>
        ))}
      </div>
      {pack.meta.boss && (
        <div className="small">
          <span className="dim">Final boss:</span> <strong>{pack.meta.boss.name}</strong>{' '}
          <span className="muted">{pack.meta.boss.flavor}</span>
        </div>
      )}
      {pack.meta.glossary?.length ? (
        <details>
          <summary className="small">
            Domain primer: {plural(pack.meta.glossary.length, 'term')}
          </summary>
          <Glossary glossary={pack.meta.glossary} />
        </details>
      ) : null}
      <details>
        <summary className="small">All questions</summary>
        <ol className="pack-preview__list small">
          {pack.questions.map((q) => (
            <li key={q.id}>
              <span className="badge">{QUESTION_TYPE_LABELS[q.type]}</span>{' '}
              <span className="dim">{'★'.repeat(q.difficulty)}</span> {summaryLine(q.prompt)}
            </li>
          ))}
        </ol>
      </details>
      {children && <div className="row">{children}</div>}
    </section>
  );
}

export function Glossary({ glossary }: { glossary: { term: string; definition: string }[] }) {
  return (
    <dl className="glossary">
      {glossary.map((g) => (
        <div key={g.term} className="glossary__item">
          <dt>{g.term}</dt>
          <dd>{g.definition}</dd>
        </div>
      ))}
    </dl>
  );
}
