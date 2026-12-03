import type { z } from 'zod';
import { providerInfo } from './catalog';
import { parseJsonLenient } from './json';
import {
  AiError,
  type AiConfig,
  type AiProvider,
  type CompleteRequest,
  type CompleteResult,
} from './types';

/**
 * Builds the provider for a connection. SDKs are imported lazily so players who never connect
 * an AI don't download them.
 */
export async function createProvider(
  cfg: AiConfig,
  opts: { fetch?: typeof fetch } = {},
): Promise<AiProvider> {
  const info = providerInfo(cfg.kind);
  const needsKey = info.auth === 'key' || info.auth === 'oauth';
  if (needsKey && !cfg.apiKey) throw new AiError('auth', `${info.name} needs an API key.`);

  switch (cfg.kind) {
    case 'anthropic': {
      const { anthropicProvider } = await import('./anthropic');
      return anthropicProvider(cfg.apiKey!, opts);
    }
    case 'gemini': {
      const { geminiProvider } = await import('./gemini');
      return geminiProvider(cfg.apiKey!);
    }
    default: {
      const { openaiCompatibleProvider } = await import('./openaiCompatible');
      const baseURL = (cfg.baseURL || info.defaultBaseURL || '').replace(/\/+$/, '');
      if (!baseURL) throw new AiError('bad_request', 'Set the base URL of the API.');
      return openaiCompatibleProvider({
        kind: cfg.kind,
        baseURL,
        apiKey: cfg.apiKey,
        fetch: opts.fetch,
      });
    }
  }
}

export interface ObjectResult<T> {
  data: T;
  result: CompleteResult;
  /** Calls made (2 when the first answer had to be corrected). */
  attempts: number;
}

/**
 * Asks for JSON matching `schema`: requests native structured output where supported, parses
 * leniently (code fences, trailing commas, truncation), validates with Zod, and on failure asks
 * the model once to correct its answer.
 */
export async function generateObject<T>(
  provider: AiProvider,
  model: string,
  schema: z.ZodType<T>,
  req: CompleteRequest,
): Promise<ObjectResult<T>> {
  let attempts = 0;
  let prompt = req.prompt;
  let lastError = '';
  while (attempts < 2) {
    attempts++;
    const result = await provider.complete(model, { ...req, prompt });
    try {
      const { value } = parseJsonLenient(result.text);
      const parsed = schema.safeParse(value);
      if (parsed.success) return { data: parsed.data, result, attempts };
      lastError = parsed.error.issues
        .slice(0, 10)
        .map((i) => `${i.path.join('.') || '(root)'}: ${i.message}`)
        .join('\n');
    } catch (e) {
      lastError = e instanceof Error ? e.message : String(e);
    }
    if (req.signal?.aborted) break;
    prompt = `${req.prompt}\n\nYour previous answer could not be used:\n${lastError}\n\nReply again with only the corrected JSON object, nothing else.`;
  }
  throw new AiError(
    'invalid_output',
    `The model's answer wasn't valid JSON for this task. ${lastError}`,
  );
}

export * from './types';
