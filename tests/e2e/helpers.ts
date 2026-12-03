import { expect, type Page, type Request } from '@playwright/test';

export const QUESTION_TYPES = [
  'Single choice',
  'Select all that apply',
  'True or false',
  'Spot the bug',
  'Diagram review',
  'Put in order',
  'Match the pairs',
  'Fill the blank',
  'Explain',
  'Scenario',
];

/** Opens Study mode from the activity bar (no reload, so an in-memory AI link survives). */
export async function openStudy(page: Page, keepTypes: string[]) {
  await page.getByRole('button', { name: 'Study mode', exact: true }).click();
  await expect(page.getByText('Answer mode')).toBeVisible();
  for (const t of QUESTION_TYPES.filter((x) => !keepTypes.includes(x))) {
    await page.getByRole('button', { name: t, exact: true }).click();
  }
}

const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': '*',
  'access-control-allow-methods': 'GET, POST, OPTIONS',
};

/** An OpenAI chat-completions stream that sends `content` in a few chunks. */
export function chatStream(content: string, model = 'gpt-5-mini'): string {
  const chunk = (extra: Record<string, unknown>) =>
    `data: ${JSON.stringify({ id: 'chatcmpl-1', object: 'chat.completion.chunk', created: 1, model, ...extra })}\n\n`;
  const parts = content.match(/[\s\S]{1,300}/g) ?? [''];
  return [
    chunk({
      choices: [{ index: 0, delta: { role: 'assistant', content: '' }, finish_reason: null }],
    }),
    ...parts.map((p) =>
      chunk({ choices: [{ index: 0, delta: { content: p }, finish_reason: null }] }),
    ),
    chunk({ choices: [{ index: 0, delta: {}, finish_reason: 'stop' }] }),
    chunk({
      choices: [],
      usage: { prompt_tokens: 1200, completion_tokens: 800, total_tokens: 2000 },
    }),
    'data: [DONE]\n\n',
  ].join('');
}

export interface MockedCall {
  body: {
    model: string;
    stream?: boolean;
    messages: { role: string; content: string }[];
    response_format?: { type: string; json_schema?: { name: string } };
  };
  headers: Record<string, string>;
}

/**
 * Pretends to be the OpenAI API: lists two models and answers chat completions with
 * whatever `answer` returns for the request. Nothing reaches the network.
 */
export async function mockOpenAi(page: Page, answer: (call: MockedCall, n: number) => string) {
  const calls: MockedCall[] = [];
  await page.route('https://api.openai.com/v1/**', async (route) => {
    const req: Request = route.request();
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS });
    if (req.url().endsWith('/models')) {
      return route.fulfill({
        headers: CORS,
        json: {
          object: 'list',
          data: ['gpt-5-mini', 'gpt-5'].map((id) => ({
            id,
            object: 'model',
            created: 1,
            owned_by: 'openai',
          })),
        },
      });
    }
    const call: MockedCall = { body: req.postDataJSON(), headers: req.headers() };
    calls.push(call);
    return route.fulfill({
      status: 200,
      headers: { ...CORS, 'content-type': 'text/event-stream' },
      body: chatStream(answer(call, calls.length - 1)),
    });
  });
  return calls;
}

/** Connects the (mocked) OpenAI provider through the AI Link screen. */
export async function connectOpenAi(page: Page) {
  await page.getByRole('button', { name: 'AI Link', exact: true }).click();
  await page.getByRole('button', { name: /^OpenAI\s+Your own/ }).click();
  await page.getByLabel(/API key/).fill('sk-test-e2e-not-a-real-key');
  await page.getByRole('button', { name: 'Connect', exact: true }).click();
  await expect(page.getByText('● connected')).toBeVisible();
  await expect(page.getByRole('button', { name: /OpenAI · gpt-5-mini/ })).toBeVisible();
}
