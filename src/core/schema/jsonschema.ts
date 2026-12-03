import { z } from 'zod';
import { Pack } from './pack';
import { Question } from './question';

/**
 * JSON Schema for packs, embedded in the "copy prompt" so any AI tool knows the exact format.
 * Refinements (e.g. "exactly one correct option") can't be expressed in JSON Schema, so the
 * prompt states them in words and Zod enforces them on import.
 */
export function packJsonSchema(): Record<string, unknown> {
  return z.toJSONSchema(Pack, { io: 'input', unrepresentable: 'any' }) as Record<string, unknown>;
}

export function questionJsonSchema(): Record<string, unknown> {
  return z.toJSONSchema(Question, { io: 'input', unrepresentable: 'any' }) as Record<
    string,
    unknown
  >;
}
