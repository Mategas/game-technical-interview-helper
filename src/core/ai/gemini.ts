import { GoogleGenAI } from '@google/genai';
import {
  AiError,
  toAiError,
  type AiProvider,
  type CompleteRequest,
  type CompleteResult,
  type ModelInfo,
} from './types';

/** Gemini via the Google Gen AI SDK, called from the browser with the player's AI Studio key. */
export function geminiProvider(apiKey: string): AiProvider {
  const ai = new GoogleGenAI({ apiKey });

  return {
    kind: 'gemini',

    async complete(model: string, req: CompleteRequest): Promise<CompleteResult> {
      try {
        const stream = await ai.models.generateContentStream({
          model,
          contents: req.prompt,
          config: {
            systemInstruction: req.system,
            maxOutputTokens: req.maxTokens,
            abortSignal: req.signal,
            ...(req.jsonSchema
              ? { responseMimeType: 'application/json', responseJsonSchema: req.jsonSchema.schema }
              : {}),
          },
        });
        let text = '';
        let finish: string | undefined;
        let usage: CompleteResult['usage'];
        let blocked: string | undefined;
        for await (const chunk of stream) {
          const delta = chunk.text;
          if (delta) {
            text += delta;
            req.onText?.(delta);
          }
          finish = chunk.candidates?.[0]?.finishReason ?? finish;
          blocked = chunk.promptFeedback?.blockReason ?? blocked;
          if (chunk.usageMetadata) {
            usage = {
              inputTokens: chunk.usageMetadata.promptTokenCount ?? 0,
              outputTokens: chunk.usageMetadata.candidatesTokenCount ?? 0,
            };
          }
        }
        if (blocked || finish === 'SAFETY' || finish === 'PROHIBITED_CONTENT') {
          throw new AiError('refusal', `The model declined this request (${blocked ?? finish}).`);
        }
        return { text, truncated: finish === 'MAX_TOKENS', usage, model };
      } catch (e) {
        throw toAiError(e);
      }
    },

    async listModels(): Promise<ModelInfo[]> {
      try {
        const out: ModelInfo[] = [];
        const pager = await ai.models.list();
        for await (const m of pager) {
          if (!m.name || !m.supportedActions?.includes('generateContent')) continue;
          out.push({
            id: m.name.replace(/^models\//, ''),
            name: m.displayName,
            contextTokens: m.inputTokenLimit,
          });
        }
        return out;
      } catch (e) {
        throw toAiError(e);
      }
    },
  };
}
