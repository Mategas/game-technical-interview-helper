/**
 * Quality checks for the question bank. Errors fail CI; warnings are printed for authors.
 *
 *   npm run content:lint            all checks
 *   npm run content:lint -- --quiet only errors and the summary
 */
import { loadContent } from './lib/content';
import { classReadiness, topicStats } from '../src/core/content/stats';
import { EARLY_ACCESS_THRESHOLD, type TopicStats } from '../src/core/schema/content';
import type { LeafQuestion, Question } from '../src/core/schema/question';

const quiet = process.argv.includes('--quiet');
const errors: string[] = [];
const warnings: string[] = [];

const { registry, questionsByFile, errors: loadErrors } = loadContent();
errors.push(...loadErrors);

const topicIds = new Set(registry.topics.map((t) => t.id));
const all: Question[] = [...questionsByFile.values()].flat();

// --- registry consistency ---------------------------------------------------
for (const id of registry.coreTopics) {
  if (!topicIds.has(id)) errors.push(`coreTopics: unknown topic "${id}"`);
}
const classIds = new Set(registry.classes.map((c) => c.id));
for (const cls of registry.classes) {
  for (const t of Object.keys(cls.topics)) {
    if (!topicIds.has(t)) errors.push(`class ${cls.id}: unknown topic "${t}"`);
  }
  for (const s of cls.starterSpells) {
    if (!(s in cls.topics) && !registry.coreTopics.includes(s)) {
      errors.push(`class ${cls.id}: starter spell "${s}" is not one of its topics`);
    }
  }
  for (const m of cls.multiclassOf ?? []) {
    if (!classIds.has(m)) errors.push(`class ${cls.id}: multiclassOf unknown class "${m}"`);
  }
}

// --- per-question checks ----------------------------------------------------
const ids = new Map<string, number>();
const WHICH = /\b(which of (the following|these)|select all|choose (the|one)|the options)\b/i;

function checkLeaf(q: LeafQuestion | Question, where: string) {
  if (q.type === 'scenario') return;
  for (const t of q.topics) if (!topicIds.has(t)) errors.push(`${where}: unknown topic "${t}"`);
  if (q.rubric.length < 2 && q.type !== 'fill_blank') {
    warnings.push(`${where}: rubric has only ${q.rubric.length} point (aim for 2+)`);
  }
  if (q.rubric.some((r) => r.keywords.length === 0)) {
    warnings.push(
      `${where}: a rubric point has no keywords (keyword self-grading can't pre-tick it)`,
    );
  }
  for (const r of q.rubric) {
    for (const k of r.keywords) {
      if (k !== k.toLowerCase()) warnings.push(`${where}: keyword "${k}" should be lowercase`);
    }
  }
  const hasOptions =
    q.type === 'single_choice' ||
    q.type === 'multi_choice' ||
    (q.type === 'diagram_review' && q.options?.length);
  if (hasOptions && WHICH.test(q.prompt) && !q.writtenPrompt) {
    errors.push(
      `${where}: prompt refers to the options; add a writtenPrompt for Written/Spoken mode`,
    );
  }
}

for (const [file, questions] of questionsByFile) {
  for (const q of questions) {
    const where = `${file}.yaml ${q.id}`;
    ids.set(q.id, (ids.get(q.id) ?? 0) + 1);
    if (q.type === 'scenario') {
      for (const t of q.topics) if (!topicIds.has(t)) errors.push(`${where}: unknown topic "${t}"`);
      q.steps.forEach((s) => {
        ids.set(s.id, (ids.get(s.id) ?? 0) + 1);
        checkLeaf(s, `${where} › ${s.id}`);
      });
    } else {
      checkLeaf(q, where);
      if (q.followUp) {
        ids.set(q.followUp.id, (ids.get(q.followUp.id) ?? 0) + 1);
        checkLeaf(q.followUp, `${where} › followUp`);
      }
    }
    if (!q.references?.length) warnings.push(`${where}: no references`);
    if (!q.id.startsWith(`${file}-`)) {
      warnings.push(`${where}: id should start with "${file}-" so ids stay unique`);
    }
  }
}
for (const [id, n] of ids) if (n > 1) errors.push(`duplicate id "${id}" (${n}×)`);

// --- near-duplicates (word-set Jaccard similarity) --------------------------
const words = (s: string) =>
  new Set(
    s
      .toLowerCase()
      .replace(/[^a-z0-9 ]+/g, ' ')
      .split(/\s+/)
      .filter((w) => w.length > 2),
  );
const sets = all.map((q) => ({ id: q.id, w: words(q.prompt) }));
for (let i = 0; i < sets.length; i++) {
  for (let j = i + 1; j < sets.length; j++) {
    const a = sets[i]!.w;
    const b = sets[j]!.w;
    if (a.size < 4 || b.size < 4) continue;
    let inter = 0;
    for (const w of a) if (b.has(w)) inter++;
    const jaccard = inter / (a.size + b.size - inter);
    if (jaccard > 0.75) {
      warnings.push(`possible duplicate: ${sets[i]!.id} ~ ${sets[j]!.id} (${jaccard.toFixed(2)})`);
    }
  }
}

// --- answer-length bias -----------------------------------------------------
let singles = 0;
let longestCorrect = 0;
for (const q of all) {
  if (q.type !== 'single_choice') continue;
  singles++;
  const lengths = q.options.map((o) => o.text.length);
  const max = Math.max(...lengths);
  const correct = q.options.find((o) => o.correct);
  if (correct && correct.text.length === max && lengths.filter((l) => l === max).length === 1) {
    longestCorrect++;
  }
}
if (singles >= 10 && longestCorrect / singles > 0.5) {
  warnings.push(
    `answer bias: the correct option is the longest in ${longestCorrect}/${singles} single-choice ` +
      'questions. Players learn to pick the longest answer; balance option lengths.',
  );
}

// --- coverage summary -------------------------------------------------------
const stats: Record<string, TopicStats> = {};
for (const t of registry.topics) stats[t.id] = topicStats(questionsByFile.get(t.id) ?? []);

if (!quiet) {
  for (const w of warnings) console.warn(`⚠ ${w}`);
  if (warnings.length) console.warn('');
  console.log(
    'Classes (questions reachable incl. core / early access below ' + EARLY_ACCESS_THRESHOLD + '):',
  );
  for (const cls of registry.classes) {
    const r = classReadiness(cls, registry, stats);
    const tag = r.earlyAccess ? 'early access' : 'ready';
    console.log(
      `  ${cls.name.padEnd(28)} ${String(r.questionCount).padStart(4)} questions  ` +
        `${r.allTiersCovered ? 'd1-d5 ✓' : 'd1-d5 ✗'}  ${tag}`,
    );
  }
  console.log('');
}

for (const e of errors) console.error(`✗ ${e}`);
console.log(
  `${errors.length ? '✗' : '✓'} ${all.length} questions, ${errors.length} error(s), ${warnings.length} warning(s)`,
);
process.exit(errors.length ? 1 : 0);
