/** Shared types for the "bring your own AI" link. Every call goes from the browser straight to the provider. */

export type ProviderKind =
  'openrouter' | 'gemini' | 'anthropic' | 'openai' | 'compatible' | 'ollama' | 'lmstudio';

export type AiTask = 'grading' | 'generation';

export interface AiConfig {
  kind: ProviderKind;
  /** Kept in memory unless the player opts in to remembering it on this device. */
  apiKey?: string;
  /** For OpenAI-compatible and local providers. */
  baseURL?: string;
  /** Model per task (e.g. a cheaper one for grading). */
  models: Record<AiTask, string>;
}

export type Effort = 'low' | 'medium' | 'high';

export interface CompleteRequest {
  system: string;
  prompt: string;
  /**
   * Requests native structured output with this JSON Schema where the provider supports it.
   * The schema must be strict-compatible: every object lists all properties as required and
   * sets additionalProperties: false. The caller still validates the result with Zod.
   */
  jsonSchema?: { name: string; schema: Record<string, unknown> };
  maxTokens: number;
  effort: Effort;
  signal?: AbortSignal;
  /** Streaming progress: called with each text delta. */
  onText?: (delta: string) => void;
}

export interface Usage {
  inputTokens: number;
  outputTokens: number;
}

export interface CompleteResult {
  text: string;
  usage?: Usage;
  /** The output hit the token limit and is probably cut off. */
  truncated: boolean;
  /** Model that actually answered (it can differ after a server-side fallback). */
  model?: string;
}

export interface AiProvider {
  readonly kind: ProviderKind;
  complete(model: string, req: CompleteRequest): Promise<CompleteResult>;
  /** Models available to this key, when the provider can list them. */
  listModels?(): Promise<ModelInfo[]>;
}

export interface ModelInfo {
  id: string;
  name?: string;
  /** USD per million tokens, when known. */
  price?: { input: number; output: number };
  free?: boolean;
  contextTokens?: number;
}

export type AiErrorCode =
  | 'auth'
  | 'rate_limit'
  | 'refusal'
  | 'network'
  | 'bad_request'
  | 'not_found'
  | 'aborted'
  | 'invalid_output'
  | 'unknown';

/** Errors from any provider, mapped to something the UI can explain. */
export class AiError extends Error {
  constructor(
    readonly code: AiErrorCode,
    message: string,
    readonly status?: number,
  ) {
    super(message);
    this.name = 'AiError';
  }
}

/** Plain-language hint for each error code, shown under the error message. */
export const AI_ERROR_HINTS: Record<AiErrorCode, string> = {
  auth: 'The key was rejected. Check it in AI Link, or reconnect.',
  rate_limit: 'The provider is rate-limiting this key. Wait a minute, or switch model.',
  refusal: 'The model declined this request. Try rephrasing, or another model.',
  network:
    "Couldn't reach the provider. Check your connection; for local models, check the server is running with CORS enabled.",
  bad_request: 'The provider rejected the request. The model may not support this kind of request.',
  not_found: 'That model was not found for this key. Pick another model in AI Link.',
  aborted: 'Cancelled.',
  invalid_output: "The model's answer wasn't in the expected format.",
  unknown: 'Something went wrong talking to the provider.',
};

/** Maps an HTTP status (from any SDK error) to an error code. */
export function codeForStatus(status: number | undefined): AiErrorCode {
  if (status === undefined) return 'network';
  if (status === 401 || status === 403) return 'auth';
  if (status === 404) return 'not_found';
  if (status === 429) return 'rate_limit';
  if (status >= 400 && status < 500) return 'bad_request';
  return 'unknown';
}

/** Wraps any thrown value from an SDK into an AiError. */
export function toAiError(e: unknown): AiError {
  if (e instanceof AiError) return e;
  const err = e as { name?: string; status?: number; message?: string } | undefined;
  if (
    err?.name === 'AbortError' ||
    (/aborted/i.test(err?.message ?? '') && err?.status === undefined)
  ) {
    return new AiError('aborted', 'Cancelled.');
  }
  const status = typeof err?.status === 'number' ? err.status : undefined;
  const message = (err?.message ?? String(e)).slice(0, 500);
  return new AiError(codeForStatus(status), message, status);
}
