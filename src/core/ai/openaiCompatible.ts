import OpenAI from 'openai';
import {
  AiError,
  toAiError,
  type AiProvider,
  type CompleteRequest,
  type CompleteResult,
  type ModelInfo,
  type ProviderKind,
} from './types';

interface Options {
  kind: ProviderKind;
  baseURL: string;
  apiKey?: string;
  fetch?: typeof fetch;
}

/** OpenRouter's model list includes prices per token as strings. */
interface OpenRouterModel {
  id: string;
  name?: string;
  context_length?: number;
  pricing?: { prompt?: string; completion?: string };
}

/**
 * OpenAI, OpenRouter, any OpenAI-compatible service, and local servers (Ollama, LM Studio):
 * one adapter, different base URLs.
 */
export function openaiCompatibleProvider(opts: Options): AiProvider {
  const client = new OpenAI({
    // Local servers ignore the key, but the SDK needs a value.
    apiKey: opts.apiKey || 'local',
    baseURL: opts.baseURL,
    dangerouslyAllowBrowser: true,
    maxRetries: 2,
    fetch: opts.fetch,
    defaultHeaders:
      opts.kind === 'openrouter'
        ? {
            'HTTP-Referer': typeof location !== 'undefined' ? location.origin : '',
            'X-Title': 'The On-Site',
          }
        : undefined,
  });

  async function run(
    model: string,
    req: CompleteRequest,
    structured: boolean,
  ): Promise<CompleteResult> {
    const stream = await client.chat.completions.create(
      {
        model,
        stream: true,
        stream_options: { include_usage: true },
        messages: [
          { role: 'system', content: req.system },
          { role: 'user', content: req.prompt },
        ],
        // OpenAI's own API wants max_completion_tokens; most compatible servers want max_tokens.
        ...(opts.kind === 'openai'
          ? { max_completion_tokens: req.maxTokens }
          : { max_tokens: req.maxTokens }),
        ...(structured && req.jsonSchema
          ? {
              response_format: {
                type: 'json_schema' as const,
                json_schema: {
                  name: req.jsonSchema.name,
                  schema: req.jsonSchema.schema,
                  strict: true,
                },
              },
            }
          : {}),
      },
      { signal: req.signal },
    );

    let text = '';
    let finish: string | null = null;
    let usage: CompleteResult['usage'];
    let served: string | undefined;
    for await (const chunk of stream) {
      served ??= chunk.model;
      const choice = chunk.choices[0];
      const delta = choice?.delta?.content;
      if (delta) {
        text += delta;
        req.onText?.(delta);
      }
      if (choice?.finish_reason) finish = choice.finish_reason;
      if (chunk.usage) {
        usage = {
          inputTokens: chunk.usage.prompt_tokens,
          outputTokens: chunk.usage.completion_tokens,
        };
      }
    }
    if (finish === 'content_filter')
      throw new AiError('refusal', 'The model declined this request.');
    return { text, truncated: finish === 'length', usage, model: served };
  }

  return {
    kind: opts.kind,

    async complete(model, req) {
      try {
        return await run(model, req, true);
      } catch (e) {
        const err = toAiError(e);
        // Not every model behind a compatible API supports JSON Schema output. The prompt asks
        // for JSON anyway, so retry once without it.
        if (err.code === 'bad_request' && req.jsonSchema) {
          try {
            return await run(model, req, false);
          } catch (e2) {
            throw toAiError(e2);
          }
        }
        throw err;
      }
    },

    async listModels(): Promise<ModelInfo[]> {
      try {
        const out: ModelInfo[] = [];
        for await (const m of client.models.list()) {
          const or = m as unknown as OpenRouterModel;
          const input = Number(or.pricing?.prompt);
          const output = Number(or.pricing?.completion);
          // Routers such as openrouter/auto report -1: the price depends on the model picked.
          const priced =
            Number.isFinite(input) && Number.isFinite(output) && input >= 0 && output >= 0;
          out.push({
            id: m.id,
            name: or.name,
            contextTokens: or.context_length,
            price: priced ? { input: input * 1_000_000, output: output * 1_000_000 } : undefined,
            free:
              opts.kind === 'ollama' ||
              opts.kind === 'lmstudio' ||
              (priced ? input === 0 && output === 0 : m.id.endsWith(':free')),
          });
        }
        return out.sort((a, b) => a.id.localeCompare(b.id));
      } catch (e) {
        throw toAiError(e);
      }
    },
  };
}
