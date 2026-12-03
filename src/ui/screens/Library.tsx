import { useEffect, useState } from 'react';
import { downloadPack, useLibrary, type LibraryEntry } from '@/store/library';
import { useUi } from '@/store/ui';
import { PackImporter, PackPreview } from '../import/ImportReview';

/** Custom packs saved in this browser: study them, export them to share, or import new ones. */
export function Library() {
  const entries = useLibrary((s) => s.entries);
  const loaded = useLibrary((s) => s.loaded);
  const load = useLibrary((s) => s.load);
  const go = useUi((s) => s.go);
  const [importing, setImporting] = useState(false);
  const [justSaved, setJustSaved] = useState<string | null>(null);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <div className="screen stack library">
      <div>
        <h1 className="screen__title">Library</h1>
        <p className="muted">
          Your custom packs: take-home defenses, job-description prep and topic packs. They are
          stored in this browser only. Export a pack to back it up or share it.
        </p>
      </div>

      <div className="row">
        <button className="btn btn--primary" onClick={() => go('custom')}>
          ⚑ New custom pack
        </button>
        <button className="btn" aria-expanded={importing} onClick={() => setImporting((v) => !v)}>
          ⇩ Import a pack
        </button>
      </div>

      {importing && (
        <section className="card stack" aria-label="Import a pack">
          <h2 className="h2">Import a pack</h2>
          <p className="small muted">
            A pack someone shared with you (.json), or the answer an AI chat gave to the custom-run
            prompt. Imported packs are checked question by question; broken ones are left out.
          </p>
          <PackImporter
            onSaved={(p) => {
              setImporting(false);
              setJustSaved(p.meta.id);
            }}
          />
        </section>
      )}

      {!loaded ? (
        <p className="dim">Loading…</p>
      ) : entries.length === 0 ? (
        <div className="callout">
          No packs yet. Create one from your take-home project or a job description with{' '}
          <strong>New custom pack</strong>, or import one.
        </div>
      ) : (
        <ul className="library__list stack" aria-label="Saved packs">
          {entries.map((e) => (
            <LibraryItem key={e.pack.meta.id} entry={e} highlight={e.pack.meta.id === justSaved} />
          ))}
        </ul>
      )}
    </div>
  );
}

function LibraryItem({ entry, highlight }: { entry: LibraryEntry; highlight: boolean }) {
  const remove = useLibrary((s) => s.remove);
  const studyPack = useUi((s) => s.studyPack);
  const playPack = useUi((s) => s.playPack);
  const [confirming, setConfirming] = useState(false);
  const { pack, savedAt } = entry;
  const date = savedAt ? new Date(savedAt).toLocaleDateString() : '';

  return (
    <li className={`library__item ${highlight ? 'library__item--new' : ''}`}>
      <PackPreview pack={pack}>
        <span className="dim small">
          {pack.meta.source === 'ai' ? 'AI-generated' : 'Imported'}
          {date && ` · saved ${date}`}
        </span>
        <span className="library__spacer" />
        <button className="btn btn--primary btn--small" onClick={() => playPack(pack.meta.id)}>
          ▶ Play as a run
        </button>
        <button className="btn btn--small" onClick={() => studyPack(pack.meta.id)}>
          ✎ Study
        </button>
        <button className="btn btn--small" onClick={() => downloadPack(pack)}>
          Export .json
        </button>
        {confirming ? (
          <>
            <button
              className="btn btn--danger btn--small"
              onClick={() => void remove(pack.meta.id)}
            >
              Really delete
            </button>
            <button className="btn btn--ghost btn--small" onClick={() => setConfirming(false)}>
              Keep
            </button>
          </>
        ) : (
          <button className="btn btn--ghost btn--small" onClick={() => setConfirming(true)}>
            Delete
          </button>
        )}
      </PackPreview>
    </li>
  );
}
