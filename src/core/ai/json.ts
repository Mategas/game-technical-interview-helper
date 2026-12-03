import { jsonrepair } from 'jsonrepair';

/**
 * Pulls the JSON part out of a model's answer: a fenced ```json block if there is one,
 * otherwise everything from the first { or [ to the matching last } or ].
 * Truncated output (no closing bracket) is returned as-is for jsonrepair to close.
 */
export function extractJson(text: string): string | null {
  const t = text.replace(/^\uFEFF/, '').trim();
  if (!t) return null;
  const fences = [...t.matchAll(/```(?:json|JSON|jsonc)?\s*\n([\s\S]*?)(?:```|$)/g)]
    .map((m) => m[1]!.trim())
    .filter((s) => s.startsWith('{') || s.startsWith('['));
  if (fences.length) return fences.reduce((a, b) => (b.length > a.length ? b : a));
  const start = t.search(/[[{]/);
  if (start < 0) return null;
  const open = t[start]!;
  const close = open === '{' ? '}' : ']';
  const end = t.lastIndexOf(close);
  return end > start ? t.slice(start, end + 1) : t.slice(start);
}

export interface LenientJson {
  value: unknown;
  /** jsonrepair had to fix the text (trailing commas, comments, truncation…). */
  repaired: boolean;
}

/** Parses JSON from a model's answer, repairing common problems. Throws if nothing usable. */
export function parseJsonLenient(text: string): LenientJson {
  const json = extractJson(text);
  if (json === null) throw new Error('No JSON found in the answer.');
  try {
    return { value: JSON.parse(json), repaired: false };
  } catch {
    try {
      return { value: JSON.parse(jsonrepair(json)), repaired: true };
    } catch (e) {
      throw new Error(
        `The JSON could not be repaired: ${e instanceof Error ? e.message : String(e)}`,
        { cause: e },
      );
    }
  }
}
