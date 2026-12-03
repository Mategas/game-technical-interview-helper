import { useMemo, useRef, useState } from 'react';
import { ANSWER_MODES, type AnswerMode } from '@/core/grading/grade';
import type { Question } from '@/core/schema/question';
import { selectQuestions } from '@/core/content/selector';
import { createRng } from '@/core/rng';
import { isSpeechSupported } from '@/core/speech/webSpeech';
import { ACHIEVEMENTS } from '@/core/progress/achievements';
import { levelFor } from '@/core/progress/levels';
import {
  MASTERY_TARGET,
  RANKS,
  RANK_AT,
  rankName,
  type TopicProgress,
} from '@/core/progress/mastery';
import { currentStreak, exportProgress, parseProgress } from '@/core/progress/progress';
import { BOX_DAYS, CHOICE_MAX_BOX } from '@/core/progress/srs';
import type { RunSummary } from '@/core/progress/types';
import { SENIORITY_INFO } from '@/core/run/balance';
import { PERKS } from '@/core/run/data/perks';
import { EFFECT_INFO, effectDesc, packTopicSpell } from '@/core/run/spells';
import type { SpellDef } from '@/core/run/types';
import { useContent } from '@/store/content';
import { useLibrary } from '@/store/library';
import { reviewWeightNow, useProgress } from '@/store/progress';
import { useUi } from '@/store/ui';
import { useProgressData } from '../progress/hooks';
import { LevelBar, ReviewDue } from '../progress/ProfileStrip';

/** Your progress: level, spaced review, mastery per topic, achievements, perks and past runs. */
export function Grimoire() {
  const data = useProgressData();
  const { progress, hydrated, today } = data;
  const [mode, setMode] = useState<AnswerMode>('choice');
  const speech = useMemo(() => isSpeechSupported(), []);
  const level = levelFor(progress.xp);
  const streak = currentStreak(progress, today);
  const t = progress.totals;
  const offers = progress.runs.filter((r) => r.outcome === 'offer').length;

  if (!hydrated) {
    return (
      <div className="screen stack">
        <h1 className="screen__title">Grimoire</h1>
        <p className="dim">Loading…</p>
      </div>
    );
  }

  return (
    <div className="screen stack grimoire">
      <div>
        <h1 className="screen__title">Grimoire</h1>
        <p className="muted">
          Everything you have learned so far. Questions come back for review just before you would
          forget them, and the better you know a topic, the stronger its spell. Kept in this browser
          only.
        </p>
      </div>

      <section className="card stack grimoire__profile" aria-label="Profile">
        <div className="row">
          <strong className="grimoire__title">{level.title}</strong>
          <LevelBar level={level} />
        </div>
        <dl className="run-stats">
          <div>
            <dt>Answered</dt>
            <dd>{t.answered}</dd>
          </div>
          <div>
            <dt>Right</dt>
            <dd>{t.answered ? `${Math.round((t.correct / t.answered) * 100)}%` : '–'}</dd>
          </div>
          <div>
            <dt>Spaced reviews</dt>
            <dd>{t.reviews}</dd>
          </div>
          <div>
            <dt>Streak</dt>
            <dd title={`Best: ${progress.days.best} days`}>
              🔥 {streak} day{streak === 1 ? '' : 's'}
            </dd>
          </div>
          <div>
            <dt>Offers</dt>
            <dd>{offers}</dd>
          </div>
        </dl>
      </section>

      <section className="stack" aria-label="Review">
        <h2 className="h2">Review</h2>
        <div className="mode-cards mode-cards--compact" role="radiogroup" aria-label="Answer mode">
          {ANSWER_MODES.map((m) => {
            const disabled = m.id === 'spoken' && !speech;
            return (
              <button
                key={m.id}
                role="radio"
                aria-checked={mode === m.id}
                className="mode-card"
                disabled={disabled}
                onClick={() => setMode(m.id)}
              >
                <span className="mode-card__name">{m.name}</span>
                <span className="small muted">
                  {m.id === 'choice'
                    ? `Recognition: grows mastery up to ${rankName(2)}.`
                    : disabled
                      ? 'Needs a browser with speech recognition.'
                      : 'Recall: the only way to Expert and Master.'}
                </span>
              </button>
            );
          })}
        </div>
        <ReviewDue mode={mode} />
      </section>

      <Topics data={data} mode={mode} />

      <section className="stack" aria-label="Achievements">
        <h2 className="h2">
          Achievements{' '}
          <span className="dim small">
            {Object.keys(progress.achievements).length} of {ACHIEVEMENTS.length}
          </span>
        </h2>
        <ul className="achievement-grid">
          {ACHIEVEMENTS.map((a) => {
            const at = progress.achievements[a.id];
            return (
              <li
                key={a.id}
                className={`achievement ${at ? 'achievement--on' : 'achievement--off'}`}
                title={at ? `Unlocked ${new Date(at).toLocaleDateString()}` : 'Locked'}
              >
                <span className="achievement__icon" aria-hidden="true">
                  {at ? a.icon : '🔒'}
                </span>
                <span className="stack achievement__text">
                  <strong>{a.name}</strong>
                  <span className="small muted">{a.desc}</span>
                </span>
                <span className="sr-only">{at ? 'unlocked' : 'locked'}</span>
              </li>
            );
          })}
        </ul>
      </section>

      <section className="stack" aria-label="Résumé perks">
        <h2 className="h2">Résumé perks</h2>
        <p className="small muted">
          Each level adds a line to your résumé. Perks apply to every new run; you can turn them off
          when you start one.
        </p>
        <ul className="perk-table">
          {PERKS.map((p) => (
            <li key={p.id} className={p.level <= level.level ? 'perk--on' : 'perk--off'}>
              <span className="badge">Lv {p.level}</span>{' '}
              <span aria-hidden="true">{p.level <= level.level ? p.icon : '🔒'}</span>{' '}
              <strong>{p.name}</strong>: <span className="muted">{p.desc}</span>
            </li>
          ))}
        </ul>
      </section>

      <RunHistory runs={progress.runs} />
      <YourData />
    </div>
  );
}

// ---------------------------------------------------------------------------
// Topics
// ---------------------------------------------------------------------------

interface TopicRow {
  id: string;
  name: string;
  group: string;
  available: number;
  progress?: TopicProgress;
  spell?: SpellDef;
}

function Topics({ data, mode }: { data: ReturnType<typeof useProgressData>; mode: AnswerMode }) {
  const { index, entries, topics, available } = data;
  const [all, setAll] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const studyQuestions = useUi((s) => s.studyQuestions);

  const rows = useMemo((): TopicRow[] => {
    const out = new Map<string, TopicRow>();
    for (const tp of index?.topics ?? []) {
      out.set(tp.id, {
        id: tp.id,
        name: tp.name,
        group: index?.guilds.find((g) => g.id === tp.guild)?.name ?? '',
        available: available(tp.id) ?? 0,
        spell: { id: tp.id, ...tp.spell, topic: tp.id },
      });
    }
    for (const e of entries) {
      for (const pt of e.pack.meta.topics) {
        if (out.has(pt.id)) continue;
        out.set(pt.id, {
          id: pt.id,
          name: pt.name,
          group: 'Your packs',
          available: available(pt.id) ?? 0,
          spell: packTopicSpell(pt),
        });
      }
    }
    // Topics answered in packs that were deleted since.
    for (const id of topics.keys()) {
      if (!out.has(id)) out.set(id, { id, name: id, group: 'Other', available: 0 });
    }
    for (const row of out.values()) row.progress = topics.get(row.id);
    return [...out.values()];
  }, [index, entries, topics, available]);

  const studied = rows
    .filter((r) => r.progress)
    .sort((a, b) => b.progress!.mastery - a.progress!.mastery || a.name.localeCompare(b.name));
  const shown = all ? rows.filter((r) => r.available > 0 || r.progress) : studied;

  const practise = async (topic: string) => {
    setBusy(topic);
    const [bank] = await Promise.all([
      useContent.getState().questionsForTopics([topic]),
      useLibrary.getState().load(),
    ]);
    const byId = new Map<string, Question>(bank.map((q) => [q.id, q]));
    for (const e of useLibrary.getState().entries) {
      for (const q of e.pack.questions) {
        if (q.topics.includes(topic) && !byId.has(q.id)) byId.set(q.id, q);
      }
    }
    const questions = selectQuestions([...byId.values()], createRng(), {
      topicWeights: { [topic]: 1 },
      count: 10,
      weight: reviewWeightNow(),
    });
    setBusy(null);
    if (questions.length) studyQuestions(questions, mode);
  };

  return (
    <section className="stack" aria-label="Topics">
      <div className="row">
        <h2 className="h2">Topics</h2>
        <div className="chips" role="group" aria-label="Show">
          <button className="chip" aria-pressed={!all} onClick={() => setAll(false)}>
            Studied ({studied.length})
          </button>
          <button className="chip" aria-pressed={all} onClick={() => setAll(true)}>
            All with questions
          </button>
        </div>
      </div>
      {shown.length === 0 ? (
        <p className="muted">
          No topics yet. Answer questions in Study mode or in a run and they show up here.
        </p>
      ) : (
        <div className="data-table">
          <table className="topic-table">
            <caption className="sr-only">Mastery per topic</caption>
            <thead>
              <tr>
                <th>Topic</th>
                <th>Mastery</th>
                <th title="Questions answered, of those available">Seen</th>
                <th>Right</th>
                <th>Due</th>
                <th>Spell</th>
                <th>
                  <span className="sr-only">Practise</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {shown.map((r) => {
                const p = r.progress;
                const rank = p?.rank ?? 0;
                const pct = Math.round((p?.mastery ?? 0) * 100);
                return (
                  <tr key={r.id} data-topic={r.id}>
                    <td>
                      {r.name}
                      {all && <div className="small dim">{r.group}</div>}
                    </td>
                    <td>
                      <span className={`rank rank--${rank}`}>
                        {RANKS[rank]!.icon} {rankName(rank)}
                      </span>
                      <span
                        className="meter meter--mastery"
                        role="meter"
                        aria-label={`${r.name} mastery`}
                        aria-valuemin={0}
                        aria-valuemax={100}
                        aria-valuenow={pct}
                      >
                        <span className="meter__fill" style={{ width: `${pct}%` }} />
                      </span>
                      <span className="small dim"> {pct}%</span>
                    </td>
                    <td>
                      {p?.seen ?? 0} / {Math.max(r.available, p?.seen ?? 0)}
                    </td>
                    <td>{p?.answered ? `${Math.round((p.correct / p.answered) * 100)}%` : '–'}</td>
                    <td className={p?.due ? 'warn' : 'dim'}>{p?.due ?? 0}</td>
                    <td className="small">
                      {r.spell ? (
                        <span title={r.spell.flavor}>
                          <span aria-hidden="true">{EFFECT_INFO[r.spell.effect].icon}</span>{' '}
                          <strong>{r.spell.name}</strong>
                          <div className="dim">{effectDesc(r.spell.effect, rank)}</div>
                        </span>
                      ) : (
                        '–'
                      )}
                    </td>
                    <td>
                      <button
                        className="btn btn--small"
                        disabled={busy !== null || r.available === 0}
                        aria-label={`Practise ${r.name}`}
                        onClick={() => void practise(r.id)}
                      >
                        {busy === r.id ? '…' : 'Practise'}
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      <details className="callout small">
        <summary>How mastery works</summary>
        <div className="stack">
          <p>
            Every question you answer gets a review date. Answer it right and it moves up a box and
            comes back later: after {BOX_DAYS.slice(1).join(', ')} days. Answer it wrong and it
            drops two boxes and is due again today. Answering early, before it is due, doesn&apos;t
            move it: the spacing is what makes it stick.
          </p>
          <p>
            Picking the right option proves you recognise the answer, so in Choice mode a question
            goes up to box {CHOICE_MAX_BOX} at most. Explaining it in your own words (Written or
            Spoken) takes it all the way.
          </p>
          <p>
            A topic&apos;s mastery is how well you know its best {MASTERY_TARGET} questions (or all
            of them, if it has fewer):{' '}
            {RANKS.map((r, i) => `${r.name} ${Math.round(RANK_AT[i]! * 100)}%`).join(', ')}. From{' '}
            {rankName(3)} on, the topic&apos;s spell gets an extra effect; heal, time and crit
            spells grow at every rank. A run uses the ranks you had when it started.
          </p>
        </div>
      </details>
    </section>
  );
}

// ---------------------------------------------------------------------------
// History and data
// ---------------------------------------------------------------------------

const OUTCOME: Record<RunSummary['outcome'], { label: string; tone: string }> = {
  offer: { label: '📜 Offer', tone: 'good' },
  cleared: { label: 'Cleared', tone: 'good' },
  rejected: { label: 'Résumé on file', tone: 'bad' },
  withdrew: { label: 'Withdrew', tone: 'dim' },
};

function RunHistory({ runs }: { runs: RunSummary[] }) {
  const index = useContent((s) => s.index);
  if (!runs.length) return null;
  return (
    <section className="stack" aria-label="Recent runs">
      <h2 className="h2">Recent runs</h2>
      <div className="data-table">
        <table>
          <caption className="sr-only">Recent runs</caption>
          <thead>
            <tr>
              <th>When</th>
              <th>Hero</th>
              <th>Result</th>
              <th>Right</th>
              <th>XP</th>
              <th>Seed</th>
            </tr>
          </thead>
          <tbody>
            {runs.slice(0, 15).map((r) => (
              <tr key={r.id}>
                <td className="small">{new Date(r.endedAt).toLocaleDateString()}</td>
                <td>
                  {index?.classes.find((c) => c.id === r.classId)?.name ?? r.classId}{' '}
                  <span className="small dim">({SENIORITY_INFO[r.seniority].name})</span>
                  {r.packTitle && <div className="small dim">{r.packTitle}</div>}
                </td>
                <td className={OUTCOME[r.outcome].tone}>{OUTCOME[r.outcome].label}</td>
                <td>
                  {r.correct} / {r.answered}
                </td>
                <td>{r.xp}</td>
                <td className="small dim">{r.seed}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function YourData() {
  const progress = useProgress((s) => s.progress);
  const replace = useProgress((s) => s.replace);
  const reset = useProgress((s) => s.reset);
  const file = useRef<HTMLInputElement>(null);
  const [confirm, setConfirm] = useState(false);
  const [message, setMessage] = useState<{ tone: 'good' | 'bad'; text: string } | null>(null);

  const download = () => {
    const blob = new Blob([exportProgress(progress, new Date())], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `the-on-site-progress-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const load = async (f: File) => {
    try {
      const parsed = parseProgress(JSON.parse(await f.text()));
      if (!parsed) throw new Error('not a progress file');
      await replace(parsed);
      setMessage({
        tone: 'good',
        text: `Progress imported: level ${levelFor(parsed.xp).level}, ${Object.keys(parsed.cards).length} questions.`,
      });
    } catch (e) {
      setMessage({
        tone: 'bad',
        text: `That file could not be imported (${e instanceof Error ? e.message : String(e)}).`,
      });
    }
  };

  return (
    <section className="stack" aria-label="Your data">
      <h2 className="h2">Your data</h2>
      <p className="small muted">
        Progress lives in this browser. Export it to back it up or move it to another browser.
        Importing replaces what is here.
      </p>
      <div className="row">
        <button className="btn" onClick={download}>
          ⇧ Export progress
        </button>
        <button className="btn" onClick={() => file.current?.click()}>
          ⇩ Import progress
        </button>
        <input
          ref={file}
          type="file"
          accept="application/json,.json"
          hidden
          aria-label="Progress file"
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = '';
            if (f) void load(f);
          }}
        />
        {confirm ? (
          <span className="row">
            <span className="small warn">Forget your level, mastery and history?</span>
            <button
              className="btn btn--danger btn--small"
              onClick={() => {
                void reset();
                setConfirm(false);
                setMessage({ tone: 'good', text: 'Progress reset.' });
              }}
            >
              Reset everything
            </button>
            <button className="btn btn--ghost btn--small" onClick={() => setConfirm(false)}>
              Keep it
            </button>
          </span>
        ) : (
          <button className="btn btn--ghost" onClick={() => setConfirm(true)}>
            Reset progress
          </button>
        )}
      </div>
      {message && (
        <p className={`small ${message.tone}`} role="status">
          {message.text}
        </p>
      )}
    </section>
  );
}
