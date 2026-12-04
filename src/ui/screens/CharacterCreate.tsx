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
import { PixelSprite } from '../common/PixelSprite';
import { NoAiNotice } from '../common/NoAiNotice';
import { heroSprite } from '@/game/art/pixelArt';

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
      spells: defaultSpells(index, cls.id, pack, false),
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
  /** What clicking a class card picks: your hero, or a companion (multiclass). */
  const [picking, setPicking] = useState<'hero' | 'companion'>('hero');

  const pack: Pack | null = entries.find((e) => e.pack.meta.id === f.packId)?.pack ?? null;
  const cls = index.classes.find((c) => c.id === f.classId)!;
  /** Only the pack's questions: the class and companion would change nothing asked. */
  const packOnly = !!pack && !f.mixBank;
  const secondary = packOnly ? undefined : index.classes.find((c) => c.id === f.secondaryId);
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
      ...(packOnly ? [] : classTopicIds(cls, index)),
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
  }, [index, cls, secondary, pack, f.mixBank, packOnly]);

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
    set({
      classId,
      secondaryId: f.secondaryId === classId ? '' : f.secondaryId,
      spells: defaultSpells(index, classId, pack, f.mixBank),
    });
  const pickPack = (packId: string) => {
    const p = entries.find((e) => e.pack.meta.id === packId)?.pack ?? null;
    set({ packId, spells: defaultSpells(index, f.classId, p, f.mixBank) });
  };
  const pickMixBank = (mixBank: boolean) =>
    set({ mixBank, spells: defaultSpells(index, f.classId, pack, mixBank) });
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
      secondaryClassId: (!packOnly && f.secondaryId) || undefined,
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
          {packOnly
            ? 'Your pack sets the questions. Your spells, one per pack topic, decide which topics come up most, and help you when you are stuck.'
            : 'Pick your hero: the class sets which topics you are asked about. Your spells decide which of them come up most, and help you when you are stuck.'}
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
                onChange={(e) => pickMixBank(e.target.checked)}
              />
              Mix in questions from the bank for a class (less often than the pack&apos;s own)
            </label>
          )}
          {packOnly && (
            <p className="small dim">
              Only this pack&apos;s questions come up, so your class only changes how your hero
              looks. Tick the box to choose a class and companion whose bank questions join the
              pack&apos;s.
            </p>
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

      {packOnly && (
        <HeroLook
          index={index}
          classId={f.classId}
          onPick={(classId) => set({ classId, secondaryId: '' })}
        />
      )}

      {!packOnly && (
        <fieldset className="field">
          <legend>Choose your hero</legend>
          <div className="row hero-select__mode">
            <div className="chips" role="group" aria-label="What a click picks">
              <button
                className="chip"
                aria-pressed={picking === 'hero'}
                onClick={() => setPicking('hero')}
              >
                Hero
              </button>
              <button
                className="chip"
                aria-pressed={picking === 'companion'}
                onClick={() => setPicking('companion')}
              >
                ＋ Companion (multiclass)
              </button>
            </div>
            <span className="small dim">
              {picking === 'hero'
                ? 'Your class sets the topics you are asked about.'
                : "A companion's topics come up 30% as often. Click it again to dismiss it."}
            </span>
          </div>
          <div className={`hero-select hero-select--${picking}`}>
            <div className="hero-select__guilds">
              {guilds.map((g) => (
                <div key={g.id} className="hero-guild">
                  <div className="hero-guild__name">{g.name}</div>
                  <div className="hero-guild__classes" role="radiogroup" aria-label={g.name}>
                    {index.classes
                      .filter((c) => c.guild === g.id)
                      .map((c) => {
                        const ready = index.classReadiness[c.id];
                        const isHero = f.classId === c.id;
                        const isCompanion = f.secondaryId === c.id;
                        return (
                          <button
                            key={c.id}
                            role="radio"
                            aria-checked={picking === 'hero' ? isHero : isCompanion}
                            aria-label={c.name}
                            className={`hero-card ${isHero ? 'hero-card--hero' : ''} ${isCompanion ? 'hero-card--companion' : ''}`}
                            title={c.blurb}
                            disabled={picking === 'companion' && isHero}
                            onClick={() =>
                              picking === 'hero'
                                ? pickClass(c.id)
                                : set({ secondaryId: isCompanion ? '' : c.id })
                            }
                          >
                            <PixelSprite sprite={heroSprite(c.id)} scale={3} />
                            <span className="hero-card__name">{c.name}</span>
                            <span className="hero-card__meta">
                              {isCompanion
                                ? 'companion'
                                : ready?.earlyAccess
                                  ? 'early access'
                                  : `${ready?.questionCount ?? 0} q`}
                            </span>
                          </button>
                        );
                      })}
                  </div>
                </div>
              ))}
            </div>

            <aside className="hero-sheet" aria-label="Your hero">
              <div className="hero-sheet__stage">
                <PixelSprite sprite={heroSprite(cls.id)} scale={6} className="hero-sheet__hero" />
                {secondary && (
                  <PixelSprite
                    sprite={heroSprite(secondary.id)}
                    scale={3}
                    className="hero-sheet__companion"
                  />
                )}
              </div>
              <div className="hero-sheet__name">{cls.name}</div>
              {secondary && (
                <div className="small hero-sheet__companion-name">
                  + {secondary.name} companion (multiclass)
                </div>
              )}
              <p className="small muted">{cls.blurb}</p>
              <div className="small dim">
                {index.classReadiness[cls.id]?.questionCount ?? 0} questions in the bank
              </div>
              {secondary ? (
                <button
                  className="btn btn--ghost btn--small"
                  onClick={() => set({ secondaryId: '' })}
                >
                  ✕ Dismiss the {secondary.name}
                </button>
              ) : (
                <button
                  className="btn btn--ghost btn--small"
                  onClick={() => setPicking('companion')}
                >
                  ＋ Add a companion
                </button>
              )}
            </aside>
          </div>
        </fieldset>
      )}
      {index.classReadiness[cls.id]?.earlyAccess && !packOnly && (
        <p className="small warn">
          {cls.name} is in early access: the bank only has{' '}
          {index.classReadiness[cls.id]?.questionCount ?? 0} questions for it so far.
        </p>
      )}

      <fieldset className="field">
        <legend>Difficulty</legend>
        <div className="mode-cards" role="radiogroup" aria-label="Difficulty">
          {SENIORITIES.map((s) => (
            <button
              key={s}
              role="radio"
              aria-checked={f.seniority === s}
              className="mode-card difficulty-card"
              onClick={() => set({ seniority: s })}
            >
              <span className="mode-card__name">
                {SENIORITY_INFO[s].name}{' '}
                <span className="difficulty-card__skulls" aria-hidden="true">
                  {'☠'.repeat(SENIORITY_INFO[s].skulls)}
                </span>
              </span>
              <span className="small muted">{SENIORITY_INFO[s].desc}</span>
            </button>
          ))}
        </div>
      </fieldset>

      <fieldset className="field">
        <legend>
          Spellbook{' '}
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
      <NoAiNotice />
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

/** In a pack-only run the class is only a look: a small picker for the hero's sprite. */
function HeroLook({
  index,
  classId,
  onPick,
}: {
  index: ContentIndex;
  classId: string;
  onPick: (classId: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const cls = index.classes.find((c) => c.id === classId);
  return (
    <div className="field hero-look">
      <div className="row">
        <span className="small muted">Hero look</span>
        <PixelSprite sprite={heroSprite(classId)} scale={2} />
        <span className="small">{cls?.name}</span>
        <button
          className="btn btn--ghost btn--small"
          aria-expanded={open}
          onClick={() => setOpen((o) => !o)}
        >
          {open ? 'Done' : 'Change'}
        </button>
      </div>
      {open && (
        <div className="hero-look__options" role="radiogroup" aria-label="Hero look">
          {index.classes.map((c) => (
            <button
              key={c.id}
              role="radio"
              aria-checked={c.id === classId}
              aria-label={c.name}
              title={c.name}
              className="hero-look__option"
              onClick={() => onPick(c.id)}
            >
              <PixelSprite sprite={heroSprite(c.id)} scale={2} />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/** A typed seed (a number, or any word), or a random one. */
function seedFrom(text: string): number {
  const t = text.trim();
  if (!t) return (Date.now() ^ Math.floor(Math.random() * 0xffffffff)) >>> 0;
  return /^\d+$/.test(t) ? Number(t) >>> 0 : hashString(t);
}

/**
 * The class's starter spells; in a pack run the pack's topics come first, and a pack-only run
 * (no bank questions) offers only the pack's topics.
 */
function defaultSpells(
  index: ContentIndex,
  classId: string,
  pack: Pack | null | undefined,
  mixBank: boolean,
): string[] {
  const cls = index.classes.find((c) => c.id === classId);
  const starters = pack && !mixBank ? [] : (cls?.starterSpells ?? []);
  const fromPack = pack?.meta.topics.map((t) => t.id) ?? [];
  return [...new Set([...fromPack.slice(0, MIN_SPELLS), ...starters])].slice(0, MIN_SPELLS);
}
