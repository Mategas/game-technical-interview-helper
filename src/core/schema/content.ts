import { z } from 'zod';
import { SLUG, TopicId } from './question';

/** Effects a spell can have. Strength scales with the topic's mastery. */
export const SPELL_EFFECTS = [
  'eliminate', // remove a wrong option (Written: reveal one rubric point)
  'hint', // show a hint
  'clarify', // reveal the hidden clarification
  'time', // add time to the timer
  'heal', // restore Composure
  'shield', // block the next hit
  'focus', // restore Focus
  'retry', // undo a wrong answer once
  'crit', // next correct answer deals double damage
] as const;
export const SpellEffect = z.enum(SPELL_EFFECTS);
export type SpellEffect = z.infer<typeof SpellEffect>;

export const GuildId = z.enum([
  'core',
  'builders',
  'data-ai',
  'infrastructure',
  'quality-leadership',
]);
export type GuildId = z.infer<typeof GuildId>;

export const GuildDef = z.object({
  id: GuildId,
  name: z.string(),
  description: z.string(),
});

export const TopicDef = z.object({
  id: TopicId,
  name: z.string().min(1),
  guild: GuildId,
  description: z.string().min(1),
  spell: z.object({
    name: z.string().min(1),
    effect: SpellEffect,
    flavor: z.string().min(1),
  }),
});

export const ClassDef = z.object({
  id: z.string().regex(SLUG),
  name: z.string().min(1),
  guild: GuildId.exclude(['core']),
  blurb: z.string().min(1),
  /** Topic weights 1 (light) .. 3 (core of the role). Core topics are added automatically. */
  topics: z.record(TopicId, z.number().int().min(1).max(3)),
  /** Spells equipped by default in character creation. */
  starterSpells: z.array(TopicId).min(1).max(6),
  /** For preset multiclasses like Full-Stack: [primary, secondary] class ids. */
  multiclassOf: z.tuple([z.string(), z.string()]).optional(),
});

export const ContentRegistry = z.object({
  guilds: z.array(GuildDef),
  /** Topics every class draws from with a light weight. */
  coreTopics: z.array(TopicId),
  topics: z.array(TopicDef),
  classes: z.array(ClassDef),
});

export type GuildDef = z.infer<typeof GuildDef>;
export type TopicDef = z.infer<typeof TopicDef>;
export type ClassDef = z.infer<typeof ClassDef>;
export type ContentRegistry = z.infer<typeof ContentRegistry>;

/** Built by `npm run content:build` into public/content/index.json. */
export interface TopicStats {
  count: number;
  /** index 0 = difficulty 1 */
  byDifficulty: [number, number, number, number, number];
  byType: Record<string, number>;
}

export interface ClassReadiness {
  /** Questions reachable by this class (its topics + core). */
  questionCount: number;
  /** Every difficulty tier has at least one question. */
  allTiersCovered: boolean;
  earlyAccess: boolean;
}

export interface ContentIndex extends ContentRegistry {
  version: 1;
  generatedAt: string;
  topicStats: Record<string, TopicStats>;
  classReadiness: Record<string, ClassReadiness>;
  /** Topic id → topic files (packs) holding questions tagged with it, for lazy loading. */
  topicSources: Record<string, string[]>;
  totalQuestions: number;
}

/** A class leaves Early Access once it can draw on this many questions across all tiers. */
export const EARLY_ACCESS_THRESHOLD = 80;
