import Anthropic from '@anthropic-ai/sdk';
import {
  AiError,
  toAiError,
  type AiProvider,
  type CompleteRequest,
  type CompleteResult,
  type ModelInfo,
} from './types';
import { ANTHROPIC_PRICES } from './cost';

/**
 * Claude, called directly from the browser with the player's own key.
 * `dangerouslyAllowBrowser` makes the SDK send the header Anthropic requires for browser (CORS)
 * requests; it is safe here because the key belongs to the person using the page.
 */
export function anthropicProvider(apiKey: string, opts: { fetch?: typeof fetch } = {}): AiProvider {
  const client = new Anthropic({
    apiKey,
    dangerouslyAllowBrowser: true,
    maxRetries: 2,
    fetch: opts.fetch,
  });

  return {
    kind: 'anthropic',

    async complete(model: string, req: CompleteRequest): Promise<CompleteResult> {
      try {
        const stream = client.beta.messages.stream(
          {
            model,
            max_tokens: req.maxTokens,
            system: req.system,
            messages: [{ role: 'user', content: req.prompt }],
            output_config: {
              effort: req.effort,
              ...(req.jsonSchema
                ? { format: { type: 'json_schema', schema: req.jsonSchema.schema } }
                : {}),
            },
            // If the model declines for policy reasons, let the API retry on its recommended
            // fallback model instead of failing (no-op on models without fallbacks).
            betas: ['server-side-fallback-2026-07-01'],
            fallbacks: 'default',
          },
          { signal: req.signal },
        );
        if (req.onText) stream.on('text', req.onText);
        const message = await stream.finalMessage();

        if (message.stop_reason === 'refusal') {
          const category = message.stop_details?.category;
          throw new AiError(
            'refusal',
            `The model declined this request${category ? ` (${category})` : ''}.`,
          );
        }
        const text = message.content.flatMap((b) => (b.type === 'text' ? [b.text] : [])).join('');
        return {
          text,
          truncated: message.stop_reason === 'max_tokens',
          model: message.model,
          usage: {
            inputTokens: message.usage.input_tokens,
            outputTokens: message.usage.output_tokens,
          },
        };
      } catch (e) {
        throw toAiError(e);
      }
    },

    async listModels(): Promise<ModelInfo[]> {
      try {
        const out: ModelInfo[] = [];
        for await (const m of client.models.list()) {
          out.push({
            id: m.id,
            name: m.display_name,
            price: ANTHROPIC_PRICES[m.id],
            contextTokens: m.max_input_tokens ?? undefined,
          });
        }
        return out;
      } catch (e) {
        throw toAiError(e);
      }
    },
  };
}
