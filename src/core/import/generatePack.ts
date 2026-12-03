import type { AiProvider, Usage } from '../ai/types';
import { buildGenerationPrompt, type PromptOptions } from './promptBuilder';
import {
  fixUpPrompt,
  mergeFixes,
  parseAiOutput,
  rawQuestionsOf,
  type ImportResult,
} from './parseAiOutput';

/** Rough output size of a generated question (with rubric, explanation and some follow-ups). */
export const TOKENS_PER_QUESTION = 1100;

/** Output budget for a pack. Reasoning models also spend part of it thinking. */
export function generationMaxTokens(count: number, kind: AiProvider['kind']): number {
  if (kind === 'anthropic') return 64_000;
  return Math.min(32_000, 4000 + count * 1400);
}

export interface GeneratedPack {
  /** The model's raw answer (shown for the copy-paste fix-up loop if needed). */
  text: string;
  result: ImportResult;
  /** The answer hit the output limit; the last questions may be missing. */
  truncated: boolean;
  /** Questions recovered by the automatic fix-up call. */
  fixed: number;
  usage: Usage;
  model?: string;
}

function addUsage(a: Usage, b: Usage | undefined): Usage {
  return {
    inputTokens: a.inputTokens + (b?.inputTokens ?? 0),
    outputTokens: a.outputTokens + (b?.outputTokens ?? 0),
  };
}

/**
 * Generates a pack with the player's AI: one streaming call, lenient parsing, then (if some
 * questions were rejected) one fix-up call that re-sends only the broken questions.
 */
export async function generatePack(
  provider: AiProvider,
  model: string,
  options: PromptOptions,
  { signal, onText }: { signal?: AbortSignal; onText?: (delta: string) => void } = {},
): Promise<GeneratedPack> {
  const { system, prompt } = buildGenerationPrompt(options);
  const first = await provider.complete(model, {
    system,
    prompt,
    maxTokens: generationMaxTokens(options.count, provider.kind),
    effort: 'high',
    signal,
    onText,
  });
  let usage = addUsage({ inputTokens: 0, outputTokens: 0 }, first.usage);
  let result = parseAiOutput(first.text);
  let fixed = 0;

  if (result.pack && result.rejected.some((r) => r.index >= 0) && !signal?.aborted) {
    const raw = rawQuestionsOf(first.text);
    const broken = result.rejected.filter((r) => r.index >= 0).map((r) => raw[r.index]);
    try {
      const fix = await provider.complete(model, {
        system,
        prompt: fixUpPrompt(result, JSON.stringify(broken)),
        maxTokens: generationMaxTokens(broken.length, provider.kind),
        effort: 'medium',
        signal,
      });
      usage = addUsage(usage, fix.usage);
      const merged = mergeFixes(result.pack, fix.text);
      fixed = merged.added;
      const have = new Set(merged.pack.questions.map((q) => q.id));
      result = {
        ...result,
        pack: merged.pack,
        rejected: result.rejected.filter((r) => !(r.id && have.has(r.id))),
      };
    } catch {
      // Keep the valid questions; the player can still fix the rest by hand.
    }
  }

  return { text: first.text, result, truncated: first.truncated, fixed, usage, model: first.model };
}
