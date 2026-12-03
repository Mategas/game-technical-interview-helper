import { useEffect, useMemo, useState } from 'react';
import { useContent } from '@/store/content';
import { useLibrary } from '@/store/library';
import { isRunOver, screenForRun, useRun } from '@/store/run';
import { useUi } from '@/store/ui';
import { hashString } from '@/core/rng';
import { ANSWER_MODES, type AnswerMode } from '@/core/grading/grade';
import { classTopicIds } from '@/core/content/stats';
import { SENIORITIES, type Pack, type Seniority } from '@/core/schema/pack';
import type { ContentIndex } from '@/core/schema/content';
import { isSpeechSupported } from '@/core/speech/webSpeech';
import { RUN_LENGTHS, SENIORITY_INFO } from '@/core/run/balance';
import { QUESTIONS_NEEDED } from '@/core/run/questions';
import { EFFECT_INFO, effectDesc, packTopicSpell } from '@/core/run/spells';
import { PERKS, perksForLevel } from '@/core/run/data/perks';
import { levelFor } from '@/core/progress/levels';
import { RANKS, rankName } from '@/core/progress/mastery';
import { useProgressData } from '../progress/hooks';
import type { Pacing, RunConfig, RunLength } from '@/core/run/types';
import { Glossary } from '../import/ImportReview';

/** Run lengths offered in character creation. */
export const AVAILABLE_LENGTHS: readonly RunLength[] = ['short', 'standard', 'practice'];

const MIN_SPELLS = 4;
const MAX_SPELLS = 6;

interface Form {
  classId: string;
  secondaryId: string;
  seniority: Seniority;
  spells: string[];
  mode: AnswerMode;
  pacing: Pacing;
  length: RunLength;
  packId: string;
  mixBank: boolean;
  seed: string;
  /** Apply the résumé perks unlocked by the profile level. */
  perks: boolean;
}

interface SpellOption {
  id: string;
  topic: string;
  name: string;
  effect: keyof typeof EFFECT_INFO;
  flavor: string;
  count: number;
}

/** Pick a class, seniority and spell loadout, then start the on-site. */
export function CharacterCreate() {
  const index = useContent((s) => s.index);
  const status = useContent((s) => s.status);
  const loadIndex = useContent((s) => s.loadIndex);
  const loadLibrary = useLibrary((s) => s.load);
  const libraryLoaded = useLibrary((s) => s.loaded);

  useEffect(() => {
    void loadIndex();
    void loadLibrary();
  }, [loadIndex, loadLibrary]);

  if (!index || !libraryLoaded) {
    return (
      <div className="screen stack">
        <h1 className="screen__title">New run</h1>
        <p className="dim">{status === 'error' ? 'The question bank did not load.' : 'Loading…'}</p>
      </div>
    );
  }
  return <CreateForm index={index} />;
}

function CreateForm({ index }: { index: ContentIndex }) {
  const go = useUi((s) => s.go);
  const { progress, topics } = useProgressData();
  const level = levelFor(progress.xp).level;
  const unlocked = perksForLevel(level);
  const nextPerk = PERKS.find((p) => p.level > level);
  const rankOf = (topic: string) => topics.get(topic)?.rank ?? 0;
  const runPackId = useUi((s) => s.runPackId);
  const entries = useLibrary((s) => s.entries);
  const existing = useRun((s) => s.run);
  const start = useRun((s) => s.start);
  const loading = useRun((s) => s.loading);
  const error = useRun((s) => s.error);
  const speech = useMemo(() => isSpeechSupported(), []);
  const playPack = useUi((s) => s.playPack);
  // "Play as a run" pre-selects a pack once.
  useEffect(() => {
    if (runPackId) playPack(null);
  }, [runPackId, playPack]);

  const [f, setF] = useState<Form>(() => {
    const cls = index.classes.find((c) => c.id === 'data-engineer') ?? index.classes[0]!;
    const pack = entries.find((e) => e.pack.meta.id === runPackId)?.pack;
    return {
      classId: cls.id,
      secondaryId: '',
      seniority: 'mid',
      spells: defaultSpells(index, cls.id, pack),
      mode: 'choice',
      pacing: 'interview',
      length: AVAILABLE_LENGTHS[0]!,
      packId: pack?.meta.id ?? '',
      mixBank: false,
      seed: '',
      perks: true,
    };
  });
  const set = (patch: Partial<Form>) => setF((p) => ({ ...p, ...patch }));

  const pack: Pack | null = entries.find((e) => e.pack.meta.id === f.packId)?.pack ?? null;
  const cls = index.classes.find((c) => c.id === f.classId)!;
  const secondary = index.classes.find((c) => c.id === f.secondaryId);
  const guilds = index.guilds.filter((g) => g.id !== 'core');

  const spellOptions = useMemo((): SpellOption[] => {
    const fromBank = (id: string): SpellOption | null => {
      const t = index.topics.find((x) => x.id === id);
      if (!t) return null;
      return {
        id,
        topic: t.name,
        ...t.spell,
        count:
          (pack && !f.mixBank ? 0 : (index.topicStats[id]?.count ?? 0)) +
          (pack?.questions.filter((q) => q.topics.includes(id)).length ?? 0),
      };
    };
    const ids = [
      ...(pack?.meta.topics.map((t) => t.id) ?? []),
      ...classTopicIds(cls, index),
      ...(secondary ? Object.keys(secondary.topics) : []),
    ];
    const out: SpellOption[] = [];
    for (const id of new Set(ids)) {
      const bank = fromBank(id);
      if (bank) out.push(bank);
      else {
        const pt = pack?.meta.topics.find((t) => t.id === id);
        if (!pt) continue;
        const s = packTopicSpell(pt);
        out.push({
          id,
          topic: pt.name,
          name: s.name,
          effect: s.effect,
          flavor: s.flavor,
          count: pack!.questions.filter((q) => q.topics.includes(id)).length,
        });
      }
    }
    return out;
  }, [index, cls, secondary, pack, f.mixBank]);

  const poolSize = useMemo(() => {
    const bankTopics = new Set([
      ...classTopicIds(cls, index),
      ...(secondary ? Object.keys(secondary.topics) : []),
    ]);
    const bank = [...bankTopics].reduce((n, t) => n + (index.topicStats[t]?.count ?? 0), 0);
    if (!pack) return bank;
    return pack.questions.length + (f.mixBank ? bank : 0);
  }, [index, cls, secondary, pack, f.mixBank]);

  const pickClass = (classId: string) =>
    set({ classId, spells: defaultSpells(index, classId, pack) });
  const pickPack = (packId: string) => {
    const p = entries.find((e) => e.pack.meta.id === packId)?.pack ?? null;
    set({ packId, spells: defaultSpells(index, f.classId, p) });
  };
  const toggleSpell = (id: string) =>
    setF((p) =>
      p.spells.includes(id)
        ? { ...p, spells: p.spells.filter((s) => s !== id) }
        : p.spells.length < MAX_SPELLS
          ? { ...p, spells: [...p.spells, id] }
          : p,
    );

  const minSpells = Math.min(MIN_SPELLS, spellOptions.length);
  const spellsOk = f.spells.length >= minSpells && f.spells.length <= MAX_SPELLS;
  const needed = QUESTIONS_NEEDED[f.length];
  const inProgress = existing && !isRunOver(existing);

  const begin = async () => {
    const config: RunConfig = {
      seed: seedFrom(f.seed),
      classId: f.classId,
      secondaryClassId: f.secondaryId || undefined,
      seniority: f.seniority,
      mode: f.mode,
      pacing: f.pacing,
      length: f.length,
      spells: f.spells,
      spellRanks: Object.fromEntries(f.spells.map((id) => [id, rankOf(id)])),
      perks: f.perks ? unlocked : [],
      packId: f.packId || undefined,
      mixBank: f.packId ? f.mixBank : undefined,
    };
    const run = await start(config);
    if (run) go(screenForRun(run));
  };

  return (
    <div className="screen stack create">
      <div>
        <h1 className="screen__title">New run</h1>
        <p className="muted">
          Pick who you are interviewing as. Your spells decide which topics come up most, and help
          you when you are stuck.
        </p>
      </div>

      {inProgress && (
        <div className="callout callout--warn row">
          <span>Starting a new run replaces the one in progress.</span>
          <button className="btn btn--small" onClick={() => go(screenForRun(existing))}>
            ↻ Continue that run instead
          </button>
        </div>
      )}

      {entries.length > 0 && (
        <div className="field">
          <label htmlFor="run-source">Questions from</label>
          <select id="run-source" value={f.packId} onChange={(e) => pickPack(e.target.value)}>
            <option value="">The built-in question bank</option>
            <optgroup label="Your library">
              {entries.map((e) => (
                <option key={e.pack.meta.id} value={e.pack.meta.id}>
                  {e.pack.meta.title} ({e.pack.questions.length})
                </option>
              ))}
            </optgroup>
          </select>
          {pack && (
            <label className="row small">
              <input
                type="checkbox"
                checked={f.mixBank}
                onChange={(e) => set({ mixBank: e.target.checked })}
              />
              Mix in questions from the bank for your class (less often than the pack&apos;s own)
            </label>
          )}
        </div>
      )}

      {pack?.meta.glossary?.length ? (
        <details className="callout">
          <summary>
            <strong>Domain primer</strong>{' '}
            <span className="small muted">
              {pack.meta.glossary.length} terms to read before you go in
            </span>
          </summary>
          <Glossary glossary={pack.meta.glossary} />
        </details>
      ) : null}

      <div className="study-setup__row">
        <div className="field">
          <label htmlFor="run-class">Class</label>
          <select id="run-class" value={f.classId} onChange={(e) => pickClass(e.target.value)}>
            {guilds.map((g) => (
              <optgroup key={g.id} label={g.name}>
                {index.classes
                  .filter((c) => c.guild === g.id)
                  .map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} · {index.classReadiness[c.id]?.questionCount ?? 0} questions
                      {index.classReadiness[c.id]?.earlyAccess ? ' (early access)' : ''}
                    </option>
                  ))}
              </optgroup>
            ))}
          </select>
          <span className="small muted">{cls.blurb}</span>
        </div>
        <div className="field">
          <label htmlFor="run-secondary">Multiclass (optional)</label>
          <select
            id="run-secondary"
            value={f.secondaryId}
            onChange={(e) => set({ secondaryId: e.target.value })}
          >
            <option value="">None</option>
            {index.classes
              .filter((c) => c.id !== f.classId)
              .map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
          </select>
          <span className="small dim">Its topics come up 30% as often.</span>
        </div>
      </div>
      {index.classReadiness[cls.id]?.earlyAccess && !pack && (
        <p className="small warn">
          {cls.name} is in early access: the bank only has{' '}
          {index.classReadiness[cls.id]?.questionCount ?? 0} questions for it so far.
        </p>
      )}

      <fieldset className="field">
        <legend>Seniority</legend>
        <div className="mode-cards" role="radiogroup" aria-label="Seniority">
          {SENIORITIES.map((s) => (
            <button
              key={s}
              role="radio"
              aria-checked={f.seniority === s}
              className="mode-card"
              onClick={() => set({ seniority: s })}
            >
              <span className="mode-card__name">{SENIORITY_INFO[s].name}</span>
              <span className="small muted">{SENIORITY_INFO[s].desc}</span>
            </button>
          ))}
        </div>
      </fieldset>

      <fieldset className="field">
        <legend>
          Spells{' '}
          <span className="dim small">
            ({f.spells.length} of {minSpells}–{MAX_SPELLS}; free to cast on their own topic)
          </span>
        </legend>
        <div className="spell-picker">
          {spellOptions.map((s) => {
            const on = f.spells.includes(s.id);
            const rank = rankOf(s.id);
            return (
              <button
                key={s.id}
                className="spell-option"
                aria-pressed={on}
                disabled={!on && f.spells.length >= MAX_SPELLS}
                onClick={() => toggleSpell(s.id)}
                title={s.flavor}
              >
                <span className="spell-option__name">
                  <span aria-hidden="true">{EFFECT_INFO[s.effect].icon}</span> {s.name}
                </span>
                <span className="small muted">
                  {s.topic} · {s.count} question{s.count === 1 ? '' : 's'}
                </span>
                {rank > 0 && (
                  <span className={`small spell-option__rank rank--${rank}`}>
                    {RANKS[rank]!.icon} {rankName(rank)}
                  </span>
                )}
                <span className="small dim">{effectDesc(s.effect, rank)}</span>
              </button>
            );
          })}
        </div>
        <p className="small dim">
          Everyone also has four soft skills: Clarifying Question, Restate the Problem, Think Aloud
          and Rubber Duck. Spells grow stronger as you master their topic (see the Grimoire).
        </p>
      </fieldset>

      <fieldset className="field">
        <legend>Answer mode</legend>
        <div className="mode-cards" role="radiogroup" aria-label="Answer mode">
          {ANSWER_MODES.map((m) => {
            const disabled = m.id === 'spoken' && !speech;
            return (
              <button
                key={m.id}
                role="radio"
                aria-checked={f.mode === m.id}
                className="mode-card"
                disabled={disabled}
                onClick={() => set({ mode: m.id })}
              >
                <span className="mode-card__name">
                  {m.name} <span className="badge">×{m.multiplier} damage</span>
                </span>
                <span className="small muted">
                  {disabled ? 'Needs a browser with speech recognition.' : m.desc}
                </span>
              </button>
            );
          })}
        </div>
      </fieldset>

      <div className="study-setup__row">
        <fieldset className="field">
          <legend>Pacing</legend>
          <div className="mode-cards" role="radiogroup" aria-label="Pacing">
            <button
              role="radio"
              aria-checked={f.pacing === 'interview'}
              className="mode-card"
              onClick={() => set({ pacing: 'interview' })}
            >
              <span className="mode-card__name">Interview</span>
              <span className="small muted">
                A soft timer per question. Run over and the monster gets a free hit, but you can
                still answer.
              </span>
            </button>
            <button
              role="radio"
              aria-checked={f.pacing === 'study'}
              className="mode-card"
              onClick={() => set({ pacing: 'study' })}
            >
              <span className="mode-card__name">Study</span>
              <span className="small muted">No timer. Take as long as you need.</span>
            </button>
          </div>
        </fieldset>
        <fieldset className="field">
          <legend>Length</legend>
          <div className="mode-cards" role="radiogroup" aria-label="Length">
            {RUN_LENGTHS.filter((l) => AVAILABLE_LENGTHS.includes(l.id)).map((l) => (
              <button
                key={l.id}
                role="radio"
                aria-checked={f.length === l.id}
                className="mode-card"
                onClick={() => set({ length: l.id })}
              >
                <span className="mode-card__name">{l.name}</span>
                <span className="small muted">{l.desc}</span>
              </button>
            ))}
          </div>
        </fieldset>
      </div>

      <fieldset className="field create__perks">
        <legend>Résumé perks</legend>
        {unlocked.length ? (
          <>
            <label className="row small">
              <input
                type="checkbox"
                checked={f.perks}
                onChange={(e) => set({ perks: e.target.checked })}
              />
              Use the perks your level {level} unlocked
            </label>
            <ul className="perk-list small" aria-label="Your perks">
              {PERKS.filter((p) => unlocked.includes(p.id)).map((p) => (
                <li key={p.id} className={f.perks ? '' : 'dim'}>
                  {p.icon} <strong>{p.name}</strong>: {p.desc}
                </li>
              ))}
            </ul>
          </>
        ) : null}
        {nextPerk && (
          <p className="small dim">
            Level {nextPerk.level} unlocks {nextPerk.icon} {nextPerk.name}: {nextPerk.desc}
          </p>
        )}
      </fieldset>

      <div className="field create__seed">
        <label htmlFor="run-seed">Seed (optional)</label>
        <input
          id="run-seed"
          type="text"
          placeholder="Leave empty for a random run, or type any word to share a map"
          value={f.seed}
          onChange={(e) => set({ seed: e.target.value })}
        />
      </div>

      {poolSize < needed && (
        <p className="small warn">
          There {poolSize === 1 ? 'is' : 'are'} {poolSize} question{poolSize === 1 ? '' : 's'} to
          draw from and a {f.length === 'practice' ? 'quick battle' : `${f.length} run`} asks about{' '}
          {needed}, so questions may repeat (the ones you missed come back first).
        </p>
      )}
      {error && <div className="callout callout--bad">{error}</div>}

      <div className="row">
        <button
          className="btn btn--primary"
          disabled={!spellsOk || loading || poolSize === 0}
          onClick={() => void begin()}
        >
          {loading ? 'Preparing…' : '▶ Start the on-site'}
        </button>
        {!spellsOk && (
          <span className="small warn">
            Pick {minSpells} to {MAX_SPELLS} spells.
          </span>
        )}
        {poolSize === 0 && <span className="small warn">No questions for this class yet.</span>}
      </div>
    </div>
  );
}

/** A typed seed (a number, or any word), or a random one. */
function seedFrom(text: string): number {
  const t = text.trim();
  if (!t) return (Date.now() ^ Math.floor(Math.random() * 0xffffffff)) >>> 0;
  return /^\d+$/.test(t) ? Number(t) >>> 0 : hashString(t);
}

/** The class's starter spells; in a pack run the pack's topics come first. */
function defaultSpells(index: ContentIndex, classId: string, pack?: Pack | null): string[] {
  const cls = index.classes.find((c) => c.id === classId);
  const starters = cls?.starterSpells ?? [];
  const fromPack = pack?.meta.topics.map((t) => t.id) ?? [];
  return [...new Set([...fromPack.slice(0, MIN_SPELLS), ...starters])].slice(0, MIN_SPELLS);
}
