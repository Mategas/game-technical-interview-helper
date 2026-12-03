import type { ModelInfo } from './types';

/** USD per million tokens for Claude models (input / output). */
export const ANTHROPIC_PRICES: Record<string, { input: number; output: number }> = {
  'claude-opus-5-5': { input: 4, output: 20 },
  'claude-sonnet-5-5': { input: 2, output: 10 },
  'claude-haiku-5-5': { input: 0.1, output: 0.5 },
  'claude-fable-5-2': { input: 8, output: 40 },
  'claude-opus-5': { input: 5, output: 25 },
  'claude-sonnet-5': { input: 2, output: 10 },
};

/**
 * Rough token count without a tokenizer: ~4 characters per token for prose, a bit fewer for
 * code. Good enough for a cost estimate shown with "≈".
 */
export function estimateTokens(text: string): number {
  if (!text) return 0;
  const symbols = text.match(/[{}()[\];=<>]/g)?.length ?? 0;
  const codeLike = symbols / text.length > 0.03;
  return Math.ceil(text.length / (codeLike ? 3.5 : 4));
}

export interface CostEstimate {
  inputTokens: number;
  outputTokens: number;
  /** USD, or null when the price is unknown. 0 for free and local models. */
  usd: number | null;
}

export function estimateCost(
  inputTokens: number,
  outputTokens: number,
  model: Pick<ModelInfo, 'price' | 'free'> | undefined,
): CostEstimate {
  if (model?.free) return { inputTokens, outputTokens, usd: 0 };
  if (!model?.price) return { inputTokens, outputTokens, usd: null };
  const usd = (inputTokens * model.price.input + outputTokens * model.price.output) / 1_000_000;
  return { inputTokens, outputTokens, usd };
}

export function formatUsd(usd: number | null): string {
  if (usd === null) return 'price unknown';
  if (usd === 0) return 'free';
  if (usd < 0.01) return '< $0.01';
  return `≈ $${usd.toFixed(2)}`;
}

export function formatTokens(n: number): string {
  if (n < 1000) return `${n}`;
  if (n < 1_000_000) return `${(n / 1000).toFixed(n < 10_000 ? 1 : 0)}k`;
  return `${(n / 1_000_000).toFixed(1)}M`;
}

/** Price info for a model: from the provider's model list, or the known Claude prices. */
export function modelPrice(id: string, models: readonly ModelInfo[]): ModelInfo | undefined {
  const m = models.find((x) => x.id === id);
  if (m) return m;
  const anthropic = ANTHROPIC_PRICES[id];
  return anthropic ? { id, price: anthropic } : undefined;
}
