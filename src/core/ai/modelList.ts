import { estimateCost } from './cost';
import type { ModelInfo } from './types';

export type ModelSort = 'provider' | 'cheapest' | 'context';

/** Cost of grading one answer: one number to sort by that weighs input and output sensibly. */
function sortCost(m: ModelInfo): number {
  if (m.free) return 0;
  return estimateCost(1500, 2500, m).usd ?? Number.POSITIVE_INFINITY;
}

/**
 * Searches, filters and sorts a provider's model list for the model picker. Every word of the
 * query must appear in the id or the name. Models without a known price sort last when sorting
 * by price.
 */
export function filterModels(
  models: readonly ModelInfo[],
  query: string,
  freeOnly: boolean,
  sort: ModelSort,
): ModelInfo[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const out = models.filter((m) => {
    if (freeOnly && !m.free) return false;
    const hay = `${m.id} ${m.name ?? ''}`.toLowerCase();
    return words.every((w) => hay.includes(w));
  });
  const byId = (a: ModelInfo, b: ModelInfo) => a.id.localeCompare(b.id);
  if (sort === 'cheapest') out.sort((a, b) => sortCost(a) - sortCost(b) || byId(a, b));
  else if (sort === 'context')
    out.sort((a, b) => (b.contextTokens ?? 0) - (a.contextTokens ?? 0) || byId(a, b));
  else out.sort(byId);
  return out;
}
