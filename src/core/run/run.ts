import { createRng, type Rng } from '../rng';
import type { LeafQuestion, Question } from '../schema/question';
import { BALANCE } from './balance';
import { damageFor, hurtFor, monsterStats, panelistHp, timeoutHit, xpFor } from './combat';
import { EVENTS, eventById, giveItem } from './data/events';
import { ITEMS, SHOP_ITEMS, itemById } from './data/items';
import { MONSTERS, monsterById } from './data/monsters';
import { PERSONAS, personaById } from './data/panel';
import { SOFT_SKILLS } from './data/softSkills';
import { findNode, generateMap, reachable } from './mapgen';
import { drawBonusQuestion, drawQuestion } from './questions';
import { PERKS } from './data/perks';
import {
  aidsFor,
  castCheck,
  eliminateTarget,
  emptyAids,
  nextRubricPoint,
  spellPower,
  spellRank,
} from './spells';
import type {
  Encounter,
  FxEvent,
  LogLine,
  MapNode,
  NodeType,
  PanelState,
  RunAction,
  RunConfig,
  RunContext,
  RunState,
  SpellDef,
} from './types';

export const RUN_VERSION = 1;

/** A new run: the map is generated from the seed; a practice run goes straight into battle. */
export function startRun(
  config: RunConfig,
  ctx: RunContext,
  topicWeights: Record<string, number>,
): RunState {
  const rng = createRng(config.seed);
  const map = generateMap(config.length, rng);
  let s: RunState = {
    version: RUN_VERSION,
    config,
    rng: rng.state(),
    map,
    nodeId: null,
    visited: [],
    composure: BALANCE.composure,
    maxComposure: BALANCE.composure,
    focus: BALANCE.focus,
    maxFocus: BALANCE.focus,
    kudos: 0,
    xp: 0,
    items: [],
    streak: 0,
    bestStreak: 0,
    seen: [],
    missed: [],
    results: [],
    topicWeights,
    status: 'map',
    encounter: null,
    event: null,
    seenEvents: [],
    shop: null,
    rest: null,
    reward: null,
    panelIntel: [],
    startedAt: new Date().toISOString(),
    endedAt: null,
  };
  applyStartPerks(s, rng);
  s.rng = rng.state();
  if (config.length === 'practice') {
    s = runReducer(s, { type: 'chooseNode', nodeId: map.floors[0]![0]!.id }, ctx);
  }
  return s;
}

const hasPerk = (s: Pick<RunState, 'config'>, id: string) => Boolean(s.config.perks?.includes(id));

/** Résumé perks that change how a run starts (after the map, so they never change it). */
function applyStartPerks(s: RunState, rng: Rng) {
  const p = BALANCE.perks;
  const known = new Set(PERKS.map((x) => x.id));
  const perks = (s.config.perks ?? []).filter((id) => known.has(id));
  if (perks.includes('side-project')) s.kudos += p.kudos;
  for (const id of ['morning-run', 'conference-talk']) {
    if (perks.includes(id)) {
      s.maxComposure += p.composure;
      s.composure += p.composure;
    }
  }
  if (perks.includes('good-sleep')) {
    s.maxFocus += p.focus;
    s.focus += p.focus;
  }
  if (perks.includes('referral')) giveItem(s, rng.pick(SHOP_ITEMS).id);
}

/** Share of max Composure a Coffee Break rest restores. */
export function restHealFor(s: Pick<RunState, 'config'>): number {
  return hasPerk(s, 'barista') ? BALANCE.perks.restHeal : BALANCE.rewards.restHeal;
}

/** The leaf on screen for the encounter's current question (the main one; scenarios: step 1). */
export function currentQuestion(state: RunState, ctx: RunContext): Question | LeafQuestion | null {
  const enc = state.encounter;
  if (!enc) return null;
  if (enc.adhoc) return enc.adhoc;
  return ctx.pool.find((q) => q.id === enc.questionId) ?? null;
}

export function spellById(ctx: RunContext, id: string): SpellDef | undefined {
  const soft = SOFT_SKILLS.find((s) => s.id === id);
  if (soft) return soft;
  const s = ctx.spell(id);
  return s ? { ...s, id, topic: id } : undefined;
}

/** Topics that questions in this run can be about. */
export function poolTopics(state: RunState, ctx: RunContext): string[] {
  const inPool = new Set(ctx.pool.flatMap((q) => q.topics));
  return Object.keys(state.topicWeights).filter((t) => inPool.has(t));
}

const fx = (enc: Encounter, e: Omit<FxEvent, 'seq'>) => {
  const seq = (enc.fx.at(-1)?.seq ?? 0) + 1;
  enc.fx.push({ seq, ...e });
  if (enc.fx.length > 8) enc.fx.splice(0, enc.fx.length - 8);
};

const log = (enc: Encounter, tone: LogLine['tone'], text: string) => {
  enc.log.push({ tone, text });
  if (enc.log.length > 60) enc.log.splice(0, enc.log.length - 60);
};

function newEncounter(
  kind: Encounter['kind'],
  nodeType: NodeType,
  node: MapNode | undefined,
  foe: { id: string; name: string; hp: number; attack: number },
  stage: number,
): Encounter {
  return {
    kind,
    nodeType,
    nodeId: node?.id ?? null,
    foeId: foe.id,
    name: foe.name,
    hp: foe.hp,
    maxHp: foe.hp,
    attack: foe.attack,
    stage,
    asked: [],
    questionId: null,
    adhoc: null,
    turn: 0,
    aids: emptyAids(),
    shield: false,
    crit: false,
    retry: false,
    focusCast: false,
    wrong: 0,
    freeHintUsed: false,
    questionDone: false,
    outcome: 'fighting',
    log: [],
    fx: [],
    rewards: null,
  };
}

function pickMonster(s: RunState, ctx: RunContext, elite: boolean, rng: Rng) {
  const topics = new Set(poolTopics(s, ctx));
  const candidates = MONSTERS.filter((m) => Boolean(m.elite) === elite);
  return rng.weighted(candidates, (m) => 1 + 4 * m.topics.filter((t) => topics.has(t)).length);
}

function startMonster(s: RunState, ctx: RunContext, node: MapNode, rng: Rng) {
  const elite = node.type === 'elite';
  const monster = pickMonster(s, ctx, elite, rng);
  const stats = monsterStats(elite ? 'elite' : 'normal', node.stage);
  const enc = newEncounter(
    'monster',
    node.type,
    node,
    { id: monster.id, name: monster.name, ...stats },
    node.stage,
  );
  log(enc, 'info', monster.intro);
  s.encounter = enc;
  s.status = 'battle';
  drawInto(s, ctx, enc, rng);
}

function personaFoe(s: RunState, ctx: RunContext, id: string, ai: boolean) {
  const persona = personaById(id)!;
  const pack = ctx.packBoss;
  const name = id === 'bar-raiser' && pack ? pack.name : persona.name;
  const stats = monsterStats('panelist', s.map.stages.length - 1);
  return { id, name, ...stats, hp: panelistHp(s.config.mode, ai) };
}

function startPanel(s: RunState, ctx: RunContext, node: MapNode) {
  const personas = PERSONAS.map((p) => p.id);
  const enc = newEncounter(
    'panel',
    'panel',
    node,
    personaFoe(s, ctx, personas[0]!, false),
    s.map.stages.length - 1,
  );
  enc.panel = {
    persona: 0,
    exchanges: 0,
    followUps: 0,
    personas,
    ai: false,
    verdicts: [],
    history: [],
    started: false,
    personaDone: null,
    pendingFollowUp: null,
  };
  log(enc, 'info', 'The final panel. Three interviewers, one after the other.');
  s.encounter = enc;
  s.status = 'battle';
}

/** Puts the next question of the encounter on screen. */
function drawInto(s: RunState, ctx: RunContext, enc: Encounter, rng: Rng) {
  const q = drawQuestion(s, ctx, enc, rng);
  enc.adhoc = null;
  enc.questionId = q?.id ?? null;
  enc.turn++;
  enc.questionDone = false;
  enc.aids = emptyAids();
  if (q) {
    enc.asked.push(q.id);
    if (!s.seen.includes(q.id)) s.seen.push(q.id);
  }
}

function hurtPlayer(s: RunState, enc: Encounter, amount: number, why: string) {
  if (enc.shield) {
    enc.shield = false;
    log(enc, 'spell', `🛡 Your shield blocks the hit (${why}).`);
    fx(enc, { kind: 'blocked' });
    if (enc.shieldHeal) {
      const heal = Math.min(enc.shieldHeal, s.maxComposure - s.composure);
      s.composure += heal;
      if (heal > 0) log(enc, 'spell', `🛡 Blocking it steadies you: +${heal} Composure.`);
    }
    enc.shieldHeal = 0;
    return 0;
  }
  s.composure = Math.max(0, s.composure - amount);
  log(enc, 'hurt', `${enc.name} hits you for ${amount} (${why}).`);
  fx(enc, { kind: 'hurt', amount });
  if (s.composure <= 0) {
    fx(enc, { kind: 'defeat' });
    enc.outcome = 'lost';
    s.status = 'lost';
    s.endedAt = new Date().toISOString();
    log(enc, 'bad', 'You lose your composure. The interview is over.');
  }
  return amount;
}

function winMonster(s: RunState, enc: Encounter, rng: Rng) {
  enc.outcome = 'won';
  const elite = enc.nodeType === 'elite';
  const r = BALANCE.rewards;
  const [lo, hi] = elite ? r.kudos.elite : r.kudos.encounter;
  const kudos = rng.int(lo, hi);
  const xp = elite ? r.eliteXp : r.encounterXp;
  const perWin = BALANCE.focusPerWin + (hasPerk(s, 'mentor') ? BALANCE.perks.mentorFocus : 0);
  const focus = Math.min(perWin, s.maxFocus - s.focus);
  const heal = s.items.includes('pomodoro') ? Math.min(3, s.maxComposure - s.composure) : 0;
  s.kudos += kudos;
  s.xp += xp;
  s.focus += focus;
  s.composure += heal;
  const offer = elite
    ? rng
        .shuffle(SHOP_ITEMS.filter((i) => !s.items.includes(i.id)))
        .slice(0, 2)
        .map((i) => i.id)
    : [];
  enc.rewards = { kudos, xp, focus, heal, items: offer };
  fx(enc, { kind: 'victory' });
  log(enc, 'good', `${enc.name} is defeated! +${kudos} kudos, +${xp} XP.`);
}

function advancePersona(s: RunState, ctx: RunContext, enc: Encounter, rng: Rng) {
  const p = enc.panel!;
  p.persona++;
  p.exchanges = 0;
  p.followUps = 0;
  p.history = [];
  p.personaDone = null;
  p.pendingFollowUp = null;
  if (p.persona >= p.personas.length) {
    enc.outcome = 'won';
    s.status = 'won';
    s.endedAt = new Date().toISOString();
    s.xp += BALANCE.rewards.panelXp;
    const yes = p.verdicts.filter((v) => v.convinced).length;
    log(
      enc,
      'good',
      `The panel is over: ${yes} of ${p.personas.length} convinced. You get the offer!`,
    );
    return;
  }
  const foe = personaFoe(s, ctx, p.personas[p.persona]!, p.ai);
  Object.assign(enc, {
    foeId: foe.id,
    name: foe.name,
    hp: foe.hp,
    maxHp: foe.hp,
    attack: foe.attack,
    shield: enc.shield,
    wrong: 0,
  });
  log(enc, 'info', `${foe.name} takes over.`);
  drawInto(s, ctx, enc, rng);
}

function finishPersona(enc: Encounter, convinced: boolean) {
  const p = enc.panel!;
  const persona = personaById(enc.foeId)!;
  p.personaDone = convinced ? 'convinced' : 'not-convinced';
  p.pendingFollowUp = null;
  if (convinced) fx(enc, { kind: 'victory' });
  p.verdicts.push({
    persona: enc.name,
    convinced,
    line: convinced ? persona.convinced : persona.notConvinced,
  });
  log(
    enc,
    convinced ? 'good' : 'bad',
    `${enc.name}: ${convinced ? persona.convinced : persona.notConvinced}`,
  );
}

function enterNode(s: RunState, ctx: RunContext, node: MapNode, rng: Rng) {
  switch (node.type) {
    case 'encounter':
    case 'elite':
    case 'code-review':
    case 'architecture':
    case 'incident':
      startMonster(s, ctx, node, rng);
      break;
    case 'panel':
      startPanel(s, ctx, node);
      break;
    case 'coffee':
      s.status = 'rest';
      s.rest = { done: null, reviewId: null };
      break;
    case 'shop': {
      const items = rng
        .shuffle(SHOP_ITEMS.filter((i) => !s.items.includes(i.id)))
        .slice(0, BALANCE.shop.items)
        .map((i) => ({
          id: i.id,
          price: Math.round(rng.int(BALANCE.shop.price[0], BALANCE.shop.price[1]) / 5) * 5,
        }));
      s.status = 'shop';
      s.shop = { items, sold: [], healBought: false };
      break;
    }
    case 'event': {
      const unseen = EVENTS.filter((e) => !s.seenEvents.includes(e.id));
      const event = rng.pick(unseen.length ? unseen : EVENTS);
      s.seenEvents.push(event.id);
      const bonus = event.choices.some((c) => c.bonusQuestion)
        ? drawBonusQuestion(s, ctx, rng)
        : null;
      s.status = 'event';
      s.event = { id: event.id, outcome: null, bonusId: bonus?.id ?? null };
      break;
    }
  }
}

/**
 * The whole run as a pure state machine: (state, action, context) → new state. The input state
 * is never mutated. Invalid actions return the state unchanged.
 */
export function runReducer(state: RunState, action: RunAction, ctx: RunContext): RunState {
  const s: RunState = structuredClone(state);
  const rng = createRng(s.rng);
  const enc = s.encounter;
  const done = () => {
    s.rng = rng.state();
    return s;
  };

  switch (action.type) {
    case 'chooseNode': {
      if (s.status !== 'map') return state;
      const node = reachable(s.map, s.nodeId).find((n) => n.id === action.nodeId);
      if (!node) return state;
      s.nodeId = node.id;
      s.visited.push(node.id);
      enterNode(s, ctx, node, rng);
      return done();
    }

    case 'nextQuestion': {
      if (!enc || enc.outcome !== 'fighting') return state;
      if (enc.kind === 'panel') {
        const p = enc.panel!;
        if (!p.started) return state;
        if (p.personaDone) {
          advancePersona(s, ctx, enc, rng);
          return done();
        }
        if (!enc.questionDone) return state;
        if (p.pendingFollowUp) {
          const fu = p.pendingFollowUp;
          p.pendingFollowUp = null;
          p.followUps++;
          enc.adhoc = fu;
          enc.questionId = null;
          enc.turn++;
          enc.questionDone = false;
          enc.aids = emptyAids();
          return done();
        }
      } else if (!enc.questionDone) return state;
      drawInto(s, ctx, enc, rng);
      return done();
    }

    case 'answer': {
      if (!enc || enc.outcome !== 'fighting' || enc.questionDone) return state;
      if (enc.panel?.personaDone) return state;
      const { leaf, role, mode, result } = action;
      if (result.correct) {
        const dmg = damageFor({
          leaf,
          role,
          mode,
          result,
          streak: s.streak,
          crit: enc.crit,
          critMultiplier: enc.critPower,
          items: s.items,
          nodeType: enc.nodeType,
        });
        if (enc.crit) log(enc, 'spell', '✸ Critical answer!');
        fx(enc, { kind: 'hit', amount: dmg, crit: enc.crit });
        enc.crit = false;
        enc.critPower = undefined;
        enc.hp = Math.max(0, enc.hp - dmg);
        s.streak++;
        s.bestStreak = Math.max(s.bestStreak, s.streak);
        s.xp += xpFor(leaf, mode, s.items);
        log(enc, 'hit', `You deal ${dmg} damage${s.streak > 1 ? ` (streak ×${s.streak})` : ''}.`);
      } else {
        s.streak = 0;
        enc.wrong++;
        const hit = hurtFor({ attack: enc.attack, leaf, mode, role, result });
        if (enc.wrong === 1 && s.items.includes('duck-plushie')) {
          log(enc, 'spell', '🦆 The Rubber Duck Plushie absorbs your first mistake.');
        } else {
          hurtPlayer(s, enc, hit, result.score > 0 ? 'partly right' : 'wrong answer');
        }
      }
      enc.aids = emptyAids();
      if (enc.kind === 'panel' && action.answerText !== undefined) {
        enc.panel!.history.push({ question: leaf.prompt, answer: action.answerText });
      }
      if (s.status === 'lost') return done();
      if (enc.hp <= 0) {
        if (enc.kind === 'panel') finishPersona(enc, true);
        else winMonster(s, enc, rng);
      }
      return done();
    }

    case 'questionDone': {
      if (!enc) return state;
      const asked = enc.adhoc ?? ctx.pool.find((q) => q.id === action.questionId);
      const inPool = ctx.pool.some((q) => q.id === action.questionId);
      s.results.push({
        questionId: action.questionId,
        topics: asked?.topics ?? [],
        correct: action.result.correct,
        score: action.result.score,
      });
      if (inPool) {
        if (action.result.correct) s.missed = s.missed.filter((id) => id !== action.questionId);
        else if (!s.missed.includes(action.questionId)) s.missed.push(action.questionId);
      }
      enc.questionDone = true;
      const p = enc.panel;
      if (p && enc.outcome === 'fighting' && !p.personaDone) {
        p.exchanges++;
        if (p.exchanges >= BALANCE.panelist.maxExchanges) {
          hurtPlayer(s, enc, enc.attack * BALANCE.panelist.failHit, 'not convinced');
          if (s.status !== 'lost') finishPersona(enc, false);
        }
      }
      return done();
    }

    case 'panelFollowUp': {
      const p = enc?.panel;
      if (!enc || !p || p.personaDone || !p.ai) return state;
      if (p.followUps >= BALANCE.panelist.maxFollowUps) return state;
      p.pendingFollowUp = action.question;
      return done();
    }

    case 'panelAi': {
      const p = enc?.panel;
      if (!enc || !p || p.started) return state;
      p.ai = action.ai;
      p.started = true;
      enc.hp = enc.maxHp = panelistHp(s.config.mode, p.ai);
      drawInto(s, ctx, enc, rng);
      return done();
    }

    case 'panelAiFailed': {
      const p = enc?.panel;
      if (!enc || !p) return state;
      p.ai = false;
      p.aiError = action.message;
      p.pendingFollowUp = null;
      log(
        enc,
        'bad',
        'The AI interviewer stopped responding. The panel continues with written questions.',
      );
      return done();
    }

    case 'timeout': {
      if (!enc || enc.outcome !== 'fighting' || enc.questionDone) return state;
      const aids = aidsFor(enc, action.leaf.id);
      if (aids.timedOut) return state;
      enc.aids = { ...aids, timedOut: true };
      s.streak = 0;
      hurtPlayer(s, enc, timeoutHit(enc.attack), 'out of time');
      return done();
    }

    case 'castSpell': {
      if (!enc) return state;
      const spell = spellById(ctx, action.spellId);
      if (!spell) return state;
      const check = castCheck(s, spell, action.leaf, action.mode);
      if (!check.ok) return state;
      const aids = aidsFor(enc, action.leaf.id);
      const power = spellPower(spellRank(s, spell));
      const freeHint =
        spell.effect === 'hint' && s.items.includes('cheat-sheet') && !enc.freeHintUsed;
      const cost = freeHint ? 0 : check.cost;
      if (freeHint) enc.freeHintUsed = true;
      s.focus -= cost;
      aids.spellsUsed = [...aids.spellsUsed, spell.id];
      const leaf = action.leaf;
      const revealRubric = () => {
        const i = nextRubricPoint(leaf, aids.rubricRevealed);
        if (i !== null) aids.rubricRevealed = [...aids.rubricRevealed, i];
      };
      const hintLeft = () => (leaf.hints?.length ?? 0) > aids.hints;
      switch (spell.effect) {
        case 'eliminate': {
          for (let n = power.empowered ? 2 : 1; n > 0; n--) {
            const t = eliminateTarget(leaf, action.mode, aids);
            if (t && 'option' in t) aids.eliminated = [...aids.eliminated, t.option];
            else if (t) aids.rubricRevealed = [...aids.rubricRevealed, t.rubric];
          }
          break;
        }
        case 'hint':
          if (hintLeft()) {
            aids.hints++;
            if (power.empowered) revealRubric();
          } else revealRubric();
          break;
        case 'clarify':
          aids.clarified = true;
          if (power.empowered && hintLeft()) aids.hints++;
          break;
        case 'time':
          aids.extraTime += power.time;
          break;
        case 'heal':
          s.composure = Math.min(s.maxComposure, s.composure + power.heal);
          break;
        case 'shield':
          enc.shield = true;
          enc.shieldHeal = power.shieldHeal;
          break;
        case 'focus':
          s.focus = Math.min(s.maxFocus, s.focus + power.focus);
          enc.focusCast = true;
          break;
        case 'retry':
          enc.retry = true;
          enc.retryHint = power.empowered;
          break;
        case 'crit':
          enc.crit = true;
          enc.critPower = power.crit;
          break;
      }
      enc.aids = aids;
      fx(enc, { kind: 'spell', effect: spell.effect });
      log(
        enc,
        'spell',
        `You cast ${spell.name}${cost ? ` (−${cost} Focus)` : freeHint ? ' (Cheat Sheet: free)' : ' (free)'}.`,
      );
      return done();
    }

    case 'retryUsed': {
      if (!enc?.retry) return state;
      enc.retry = false;
      log(enc, 'spell', '↶ That answer does not count. Try again.');
      const leaf = action.leaf;
      if (enc.retryHint && leaf) {
        const aids = aidsFor(enc, leaf.id);
        if ((leaf.hints?.length ?? 0) > aids.hints) aids.hints++;
        else {
          const i = nextRubricPoint(leaf, aids.rubricRevealed);
          if (i !== null) aids.rubricRevealed = [...aids.rubricRevealed, i];
        }
        enc.aids = aids;
        log(enc, 'spell', '💡 …and this time you have a hint.');
      }
      enc.retryHint = false;
      return done();
    }

    case 'endEncounter': {
      if (!enc || enc.outcome === 'fighting') return state;
      if (enc.outcome === 'lost' || s.status === 'won') {
        s.encounter = null;
        return done();
      }
      s.encounter = null;
      if (s.config.length === 'practice') {
        s.status = 'won';
        s.endedAt = new Date().toISOString();
      } else if (enc.rewards?.items.length) {
        s.status = 'reward';
        s.reward = { items: enc.rewards.items };
      } else s.status = 'map';
      return done();
    }

    case 'pickItem': {
      if (s.status !== 'reward') return state;
      if (action.itemId && s.reward?.items.includes(action.itemId)) giveItem(s, action.itemId);
      s.reward = null;
      s.status = 'map';
      return done();
    }

    case 'eventChoice': {
      if (s.status !== 'event' || !s.event || s.event.outcome !== null) return state;
      const event = eventById(s.event.id);
      const choice = event?.choices[action.choice];
      if (!choice) return state;
      if (choice.bonusQuestion && action.bonusCorrect === undefined) return state;
      const names = ctx.topicName ?? ((id: string) => id);
      s.event.outcome = choice.apply(
        s,
        { rng, poolTopics: poolTopics(s, ctx), topicName: names },
        action.bonusCorrect,
      );
      if (choice.bonusQuestion && s.event.bonusId) {
        const id = s.event.bonusId;
        if (!s.seen.includes(id)) s.seen.push(id);
        if (!action.bonusCorrect && !s.missed.includes(id)) s.missed.push(id);
      }
      return done();
    }

    case 'buy': {
      const shop = s.shop;
      const offer = shop?.items.find((i) => i.id === action.itemId);
      if (s.status !== 'shop' || !shop || !offer || shop.sold.includes(offer.id)) return state;
      if (s.kudos < offer.price || !itemById(offer.id)) return state;
      s.kudos -= offer.price;
      shop.sold.push(offer.id);
      giveItem(s, offer.id);
      return done();
    }

    case 'buyHeal': {
      const shop = s.shop;
      if (s.status !== 'shop' || !shop || shop.healBought) return state;
      if (s.kudos < BALANCE.shop.heal.cost || s.composure >= s.maxComposure) return state;
      s.kudos -= BALANCE.shop.heal.cost;
      s.composure = Math.min(
        s.maxComposure,
        s.composure + Math.round(s.maxComposure * BALANCE.shop.heal.amount),
      );
      shop.healBought = true;
      return done();
    }

    case 'rest': {
      if (s.status !== 'rest' || !s.rest || s.rest.done) return state;
      s.composure = Math.min(
        s.maxComposure,
        s.composure + Math.round(s.maxComposure * restHealFor(s)),
      );
      s.focus = s.maxFocus;
      s.rest.done = 'rest';
      return done();
    }

    case 'startReview': {
      if (s.status !== 'rest' || !s.rest || s.rest.done) return state;
      const id = s.missed.find((m) => ctx.pool.some((q) => q.id === m));
      if (!id) return state;
      s.rest.reviewId = id;
      return done();
    }

    case 'reviewDone': {
      if (s.status !== 'rest' || !s.rest?.reviewId || s.rest.done) return state;
      if (action.correct) {
        s.xp += BALANCE.rewards.reviewXp;
        s.missed = s.missed.filter((m) => m !== s.rest!.reviewId);
      }
      s.rest.done = 'review';
      return done();
    }

    case 'leaveNode': {
      if (!['shop', 'rest', 'event'].includes(s.status)) return state;
      if (s.status === 'event' && s.event?.outcome === null) return state;
      s.status = 'map';
      s.shop = null;
      s.rest = null;
      s.event = null;
      return done();
    }

    case 'abandon': {
      if (s.status === 'won' || s.status === 'lost') return state;
      s.status = 'lost';
      s.endedAt = new Date().toISOString();
      if (s.encounter) s.encounter.outcome = 'lost';
      return done();
    }
  }
  return state;
}

/** Where the player stands on the map: current stage name, floor and the next choices. */
export function mapPosition(state: RunState) {
  const node = findNode(state.map, state.nodeId);
  const floor = node ? node.floor + 1 : 0;
  const next = reachable(state.map, state.nodeId);
  const stageIndex = next[0]?.stage ?? node?.stage ?? 0;
  return {
    node,
    floor,
    totalFloors: state.map.floors.length,
    next,
    stage: state.map.stages[Math.min(stageIndex, state.map.stages.length - 1)]?.name ?? '',
  };
}

export { ITEMS, MONSTERS, monsterById, personaById, PERSONAS };
export type { PanelState };
