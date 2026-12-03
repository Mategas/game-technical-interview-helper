import type { AnswerMode, GradeResult } from '../grading/grade';
import type { LeafQuestion, Question } from '../schema/question';
import type { Seniority } from '../schema/pack';
import type { SpellEffect } from '../schema/content';

/** Interview pacing has a soft timer per question; study pacing has none. */
export type Pacing = 'interview' | 'study';
/** Practice is a single encounter with no map. */
export type RunLength = 'practice' | 'short' | 'standard';

export type NodeType =
  | 'encounter'
  | 'elite'
  | 'code-review'
  | 'architecture'
  | 'incident'
  | 'coffee'
  | 'shop'
  | 'event'
  | 'panel';

export interface RunConfig {
  seed: number;
  classId: string;
  /** Optional multiclass: its topics are drawn at 30% weight. */
  secondaryClassId?: string;
  seniority: Seniority;
  mode: AnswerMode;
  pacing: Pacing;
  length: RunLength;
  /** Equipped topic spells (topic ids, from the class or the pack). */
  spells: string[];
  /** Library pack whose questions make up the run. */
  packId?: string;
  /** With a pack: also draw from the built-in bank (at a lower weight). */
  mixBank?: boolean;
  /**
   * Mastery rank (0 Novice … 4 Master) of each equipped spell's topic when the run started.
   * Spells get stronger with rank. A snapshot, so the run plays the same after a reload.
   */
  spellRanks?: Record<string, number>;
  /** Résumé perks unlocked by the profile level (ids from data/perks.ts). */
  perks?: string[];
}

export interface MapNode {
  id: string;
  floor: number;
  /** Position within its floor, top to bottom. */
  col: number;
  type: NodeType;
  /** Index into `RunMap.stages`. */
  stage: number;
  /** Ids of the nodes on the next floor this node leads to. */
  next: string[];
}

export interface RunMap {
  floors: MapNode[][];
  stages: { name: string; floors: number }[];
}

/** What spells have done to the question currently on screen. */
export interface Aids {
  /** The leaf question these aids belong to; they reset when it changes. */
  leafId: string | null;
  hints: number;
  clarified: boolean;
  /** Option indices removed (original order). */
  eliminated: number[];
  /** Rubric point indices shown to the player. */
  rubricRevealed: number[];
  /** Seconds added to the timer. */
  extraTime: number;
  /** The timer ran out and the monster already took its free hit. */
  timedOut: boolean;
  /** Spell ids cast on this question (each once per question). */
  spellsUsed: string[];
}

export type EncounterOutcome = 'fighting' | 'won' | 'lost';

export interface PanelState {
  /** Index of the persona currently interviewing (0..2). */
  persona: number;
  /** Exchanges (answers) with the current persona. */
  exchanges: number;
  /** Follow-ups asked by the current persona. */
  followUps: number;
  /** Persona ids, in order. */
  personas: string[];
  /** Live AI interview, or authored questions with self-grading. */
  ai: boolean;
  /** Why the AI panel stopped, if it did. */
  aiError?: string;
  /** Short reactions per finished persona, shown above the next one. */
  verdicts: { persona: string; convinced: boolean; line: string }[];
  /** Earlier exchanges with the current persona, for the AI's context. */
  history: { question: string; answer: string }[];
  /** The player chose AI or authored and the first question is out. */
  started: boolean;
  /** The current persona has made up their mind; the next question brings the next persona. */
  personaDone: null | 'convinced' | 'not-convinced';
  /** A follow-up the AI interviewer wants to ask next. */
  pendingFollowUp: LeafQuestion | null;
}

export interface Encounter {
  kind: 'monster' | 'panel';
  nodeType: NodeType;
  nodeId: string | null;
  /** Monster id, or persona id for the panel. */
  foeId: string;
  name: string;
  hp: number;
  maxHp: number;
  attack: number;
  stage: number;
  /** Ids of every question asked in this encounter. */
  asked: string[];
  /** The question on screen (an id from the pool). */
  questionId: string | null;
  /** A question that isn't in the pool (an AI follow-up in the panel). */
  adhoc: LeafQuestion | null;
  /** Bumps on every new question, so the UI can key on it. */
  turn: number;
  aids: Aids;
  shield: boolean;
  /** An empowered shield also restores this much Composure when it blocks. */
  shieldHeal?: number;
  crit: boolean;
  /** Damage multiplier of the pending crit (stronger with mastery). */
  critPower?: number;
  retry: boolean;
  /** An empowered retry also gives a hint on the second try. */
  retryHint?: boolean;
  /** The "focus" spell can be cast once per encounter. */
  focusCast: boolean;
  /** Wrong answers so far (Rubber Duck Plushie forgives the first). */
  wrong: number;
  /** Cheat Sheet: a free hint per encounter. */
  freeHintUsed: boolean;
  /** The current question is finished (all its steps answered). */
  questionDone: boolean;
  outcome: EncounterOutcome;
  /** Battle log, newest last. */
  log: LogLine[];
  /** Recent animation cues for the viewport. */
  fx: FxEvent[];
  rewards: { kudos: number; xp: number; focus: number; heal: number; items: string[] } | null;
  panel?: PanelState;
}

/** Something the viewport should animate. `seq` increases, so the UI plays each once. */
export interface FxEvent {
  seq: number;
  kind: 'hit' | 'hurt' | 'blocked' | 'spell' | 'victory' | 'defeat';
  amount?: number;
  crit?: boolean;
  effect?: string;
}

export interface LogLine {
  tone: 'hit' | 'hurt' | 'info' | 'spell' | 'good' | 'bad';
  text: string;
}

export type RunStatus = 'map' | 'battle' | 'event' | 'shop' | 'rest' | 'reward' | 'won' | 'lost';

export interface QuestionRecord {
  questionId: string;
  topics: string[];
  correct: boolean;
  score: number;
}

export interface RunState {
  version: 1;
  config: RunConfig;
  /** RNG state, so a saved run continues the same random sequence. */
  rng: number;
  map: RunMap;
  /** The node the player is on (null before the first choice). */
  nodeId: string | null;
  visited: string[];
  composure: number;
  maxComposure: number;
  focus: number;
  maxFocus: number;
  kudos: number;
  xp: number;
  items: string[];
  streak: number;
  bestStreak: number;
  /** Question ids drawn so far in the run. */
  seen: string[];
  /** Question ids answered wrong (and not yet reviewed right). */
  missed: string[];
  /** Every finished question, in order. */
  results: QuestionRecord[];
  /** Topic id → weight for drawing questions (from class, multiclass and spells). */
  topicWeights: Record<string, number>;
  status: RunStatus;
  encounter: Encounter | null;
  event: { id: string; outcome: string | null; bonusId: string | null } | null;
  /** Events already met this run (each happens at most once). */
  seenEvents: string[];
  shop: { items: { id: string; price: number }[]; sold: string[]; healBought: boolean } | null;
  rest: { done: string | null; reviewId: string | null } | null;
  /** Items offered after an elite (pick one). */
  reward: { items: string[] } | null;
  /** Hints at the panel's topics, from a friendly engineer. */
  panelIntel: string[];
  startedAt: string;
  endedAt: string | null;
}

/** The question pool and lookups the reducer needs (rebuilt when a saved run resumes). */
export interface RunContext {
  pool: readonly Question[];
  /** Extra weight per question, e.g. bank questions mixed into a pack run. */
  poolWeight?: (q: Question) => number;
  /** Spell definition for an equipped topic. */
  spell: (topicId: string) => SpellDef | undefined;
  /** The class's own topics (the Staff Engineer prefers them). */
  classTopics: string[];
  topicName?: (id: string) => string;
  /** A custom pack's final boss replaces the Bar Raiser. */
  packBoss?: { name: string; flavor: string };
}

export interface SpellDef {
  id: string;
  name: string;
  effect: SpellEffect;
  flavor: string;
  /** Soft-skill spells are always available and never free. */
  soft?: boolean;
  /** For topic spells: free when the question is on this topic. */
  topic?: string;
}

export type RunAction =
  | { type: 'chooseNode'; nodeId: string }
  | { type: 'nextQuestion' }
  | {
      type: 'answer';
      leaf: LeafQuestion;
      role: 'main' | 'step' | 'followUp';
      /** The answer mode the question was actually shown in. */
      mode: AnswerMode;
      result: GradeResult;
      /** The player's answer text, for the panel's AI history. */
      answerText?: string;
    }
  | { type: 'questionDone'; questionId: string; result: GradeResult }
  | { type: 'timeout'; leaf: LeafQuestion }
  | { type: 'castSpell'; spellId: string; leaf: LeafQuestion; mode: AnswerMode }
  /** A wrong answer was taken back by "retry"; `leaf` is the question being retried. */
  | { type: 'retryUsed'; leaf?: LeafQuestion }
  | { type: 'endEncounter' }
  | { type: 'eventChoice'; choice: number; bonusCorrect?: boolean }
  | { type: 'leaveNode' }
  | { type: 'buy'; itemId: string }
  | { type: 'buyHeal' }
  | { type: 'rest' }
  | { type: 'startReview' }
  | { type: 'reviewDone'; correct: boolean }
  | { type: 'pickItem'; itemId: string | null }
  | { type: 'panelAi'; ai: boolean }
  | { type: 'panelAiFailed'; message: string }
  | { type: 'panelFollowUp'; question: LeafQuestion }
  | { type: 'abandon' };
