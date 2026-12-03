import type { AnswerMode } from '../grading/grade';
import { inputKindFor } from '../question/flow';
import type { Question } from '../schema/question';
import type { RunAction, RunContext, RunState } from '../run/types';
import type { AnswerInput, RunSummary } from './types';

/** Answered from memory: every part of the question was typed or said, not picked. */
export function answeredFromMemory(q: Question, mode: AnswerMode): boolean {
  const leaves = q.type === 'scenario' ? q.steps : [q];
  return leaves.every((l) => inputKindFor(l, mode) !== 'choice');
}

export function answerInput(
  q: Question,
  mode: AnswerMode,
  result: { correct: boolean; score: number },
): AnswerInput {
  return {
    questionId: q.id,
    topics: q.topics,
    difficulty: q.difficulty,
    correct: result.correct,
    score: result.score,
    recall: answeredFromMemory(q, mode),
  };
}

/**
 * The questions an action finished answering: battle questions, Coffee Break reviews and an
 * event's quick question. AI follow-ups aren't in the pool and aren't tracked.
 */
export function answersFromAction(
  prev: RunState,
  next: RunState,
  action: RunAction,
  ctx: RunContext,
): AnswerInput[] {
  if (next === prev) return [];
  const mode = prev.config.mode;
  const find = (id: string | null | undefined) =>
    id ? ctx.pool.find((q) => q.id === id) : undefined;
  switch (action.type) {
    case 'questionDone': {
      const q = find(action.questionId);
      return q && next.results.length > prev.results.length
        ? [answerInput(q, mode, action.result)]
        : [];
    }
    case 'reviewDone': {
      const q = find(prev.rest?.reviewId);
      const score = action.correct ? 1 : 0;
      return q ? [answerInput(q, mode, { correct: action.correct, score })] : [];
    }
    case 'eventChoice': {
      if (action.bonusCorrect === undefined) return [];
      const q = find(prev.event?.bonusId);
      const correct = action.bonusCorrect;
      return q ? [answerInput(q, mode, { correct, score: correct ? 1 : 0 })] : [];
    }
    default:
      return [];
  }
}

/** A finished (or abandoned) run, for the history. */
export function runSummary(run: RunState, packTitle?: string): RunSummary {
  const won = run.status === 'won';
  const c = run.config;
  const panel = run.encounter?.panel;
  return {
    id: run.startedAt,
    endedAt: run.endedAt ?? new Date().toISOString(),
    outcome: won
      ? c.length === 'practice'
        ? 'cleared'
        : 'offer'
      : run.composure > 0
        ? 'withdrew'
        : 'rejected',
    classId: c.classId,
    secondaryClassId: c.secondaryClassId,
    seniority: c.seniority,
    mode: c.mode,
    pacing: c.pacing,
    length: c.length,
    seed: c.seed,
    packId: c.packId,
    packTitle,
    answered: run.results.length,
    correct: run.results.filter((r) => r.correct).length,
    xp: run.xp,
    bestStreak: run.bestStreak,
    floors: run.visited.length,
    composure: run.composure,
    panel: panel?.started
      ? {
          ai: panel.ai,
          convinced: panel.verdicts.filter((v) => v.convinced).length,
          of: panel.personas.length,
        }
      : undefined,
  };
}
