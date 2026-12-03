import type { AiTask, ProviderKind } from './types';

export interface ProviderInfo {
  kind: ProviderKind;
  name: string;
  blurb: string;
  /** How the player connects. */
  auth: 'oauth' | 'key' | 'optional-key' | 'none';
  keyUrl?: string;
  keyPlaceholder?: string;
  defaultBaseURL?: string;
  /** Base URL can be edited (compatible and local servers). */
  editableBaseURL?: boolean;
  defaultModels: Record<AiTask, string>;
  /** Models to offer before the live list loads. */
  suggestedModels: string[];
  cost: string;
  privacy: string;
  /** Shown as a warning before sending a take-home. */
  warning?: string;
  recommended?: boolean;
  local?: boolean;
}

export const PROVIDERS: ProviderInfo[] = [
  {
    kind: 'openrouter',
    name: 'OpenRouter',
    blurb:
      'One account for Claude, GPT, Gemini and open models, including free ones. Connect with one click.',
    auth: 'oauth',
    keyUrl: 'https://openrouter.ai/settings/keys',
    keyPlaceholder: 'sk-or-…',
    defaultBaseURL: 'https://openrouter.ai/api/v1',
    defaultModels: {
      grading: 'anthropic/claude-opus-5.5',
      generation: 'anthropic/claude-opus-5.5',
    },
    suggestedModels: [
      'anthropic/claude-opus-5.5',
      'anthropic/claude-sonnet-5.5',
      'anthropic/claude-haiku-5.5',
    ],
    cost: 'Free models (marked "free") have a daily request limit; other models are pay-per-use from your OpenRouter credit.',
    privacy:
      'Requests go to OpenRouter, which forwards them to the model provider. Some free models may log prompts.',
    recommended: true,
  },
  {
    kind: 'gemini',
    name: 'Google Gemini',
    blurb: 'Free API key from Google AI Studio, no card needed.',
    auth: 'key',
    keyUrl: 'https://aistudio.google.com/apikey',
    keyPlaceholder: 'AIza…',
    defaultModels: { grading: 'gemini-2.5-flash', generation: 'gemini-2.5-flash' },
    suggestedModels: ['gemini-2.5-flash', 'gemini-2.5-pro'],
    cost: 'Free tier with rate limits.',
    privacy: 'Requests go straight to Google.',
    warning:
      'On the free tier, Google may use your prompts to improve its products and human reviewers may read them. Avoid sending a confidential take-home.',
  },
  {
    kind: 'anthropic',
    name: 'Anthropic Claude',
    blurb: 'Your own Claude API key from the Claude Console.',
    auth: 'key',
    keyUrl: 'https://platform.claude.com/settings/keys',
    keyPlaceholder: 'sk-ant-…',
    defaultModels: { grading: 'claude-opus-5-5', generation: 'claude-opus-5-5' },
    suggestedModels: ['claude-opus-5-5', 'claude-sonnet-5-5', 'claude-haiku-5-5'],
    cost: 'Pay-per-use on your Anthropic account. The game shows an estimate before each send.',
    privacy: 'Requests go straight to Anthropic.',
  },
  {
    kind: 'openai',
    name: 'OpenAI',
    blurb: 'Your own OpenAI API key.',
    auth: 'key',
    keyUrl: 'https://platform.openai.com/api-keys',
    keyPlaceholder: 'sk-…',
    defaultBaseURL: 'https://api.openai.com/v1',
    defaultModels: { grading: 'gpt-5-mini', generation: 'gpt-5' },
    suggestedModels: ['gpt-5', 'gpt-5-mini'],
    cost: 'Pay-per-use on your OpenAI account.',
    privacy: 'Requests go straight to OpenAI.',
  },
  {
    kind: 'compatible',
    name: 'OpenAI-compatible',
    blurb: 'Any service with an OpenAI-style API (Groq, Mistral, DeepSeek, xAI…).',
    auth: 'optional-key',
    keyPlaceholder: 'API key',
    defaultBaseURL: 'https://api.groq.com/openai/v1',
    editableBaseURL: true,
    defaultModels: { grading: '', generation: '' },
    suggestedModels: [],
    cost: "Depends on the service's pricing.",
    privacy: 'Requests go straight to the service at the base URL.',
  },
  {
    kind: 'ollama',
    name: 'Ollama (local)',
    blurb: 'Models running on your own computer. Free and fully private.',
    auth: 'none',
    defaultBaseURL: 'http://localhost:11434/v1',
    editableBaseURL: true,
    defaultModels: { grading: '', generation: '' },
    suggestedModels: [],
    cost: 'Free.',
    privacy: 'Nothing leaves your computer.',
    local: true,
  },
  {
    kind: 'lmstudio',
    name: 'LM Studio (local)',
    blurb: "Models running in LM Studio's local server. Free and fully private.",
    auth: 'none',
    defaultBaseURL: 'http://localhost:1234/v1',
    editableBaseURL: true,
    defaultModels: { grading: '', generation: '' },
    suggestedModels: [],
    cost: 'Free.',
    privacy: 'Nothing leaves your computer.',
    local: true,
  },
];

export function providerInfo(kind: ProviderKind): ProviderInfo {
  return PROVIDERS.find((p) => p.kind === kind)!;
}

/**
 * The only hosts the game may send requests to. vite.config.ts builds the
 * Content-Security-Policy's connect-src from this list, so the browser itself blocks anything else.
 */
export const PROVIDER_HOSTS = [
  'https://api.anthropic.com',
  'https://api.openai.com',
  'https://openrouter.ai',
  'https://generativelanguage.googleapis.com',
  'https://api.groq.com',
  'https://api.mistral.ai',
  'https://api.deepseek.com',
  'https://api.x.ai',
];

/**
 * Whether the browser will let the game reach this API base URL: one of the listed providers,
 * or a server on this computer (Ollama, LM Studio).
 */
export function isAllowedBaseUrl(url: string): boolean {
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return false;
  }
  if (u.protocol === 'http:' && (u.hostname === 'localhost' || u.hostname === '127.0.0.1')) {
    return true;
  }
  return u.protocol === 'https:' && PROVIDER_HOSTS.includes(u.origin);
}
