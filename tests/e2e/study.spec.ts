import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';

const TYPES = [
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

interface DiagramQuestion {
  type: string;
  prompt: string;
  faultyNodes?: string[];
}

/** Diagram questions with clickable faulty nodes, from the built content. */
function diagramQuestions(): (DiagramQuestion & { faultyNodes: string[] })[] {
  const dir = 'public/content/topics';
  return readdirSync(dir).flatMap((f) =>
    (JSON.parse(readFileSync(join(dir, f), 'utf8')) as { questions: DiagramQuestion[] }).questions
      .filter((q) => q.type === 'diagram_review' && q.faultyNodes?.length)
      .map((q) => q as DiagramQuestion & { faultyNodes: string[] }),
  );
}

/** First line of a markdown prompt, without inline formatting, to find it on the page. */
const firstLine = (md: string) => md.trim().split('\n')[0]!.replace(/[*`_]/g, '').slice(0, 40);

/** Opens Study mode with only the given question types selected. */
async function openStudy(page: Page, keepTypes: string[]) {
  await page.goto('./');
  await page.getByRole('button', { name: 'Study mode', exact: true }).click();
  await expect(page.getByText('Answer mode')).toBeVisible();
  for (const t of TYPES.filter((x) => !keepTypes.includes(x))) {
    await page.getByRole('button', { name: t, exact: true }).click();
  }
}

test.describe('Study mode', () => {
  test.beforeEach(({ page }) => {
    page.on('pageerror', (e) => {
      throw e;
    });
  });

  test('diagram review: clicking the faulty Mermaid node grades as correct', async ({ page }) => {
    await openStudy(page, ['Diagram review']);
    await page.getByRole('button', { name: /^▶ Start/ }).click();

    // The bank has several diagram questions: look up the faulty node of the one shown.
    await expect(page.locator('[data-testid="mermaid"] [data-node-id]').first()).toBeVisible();
    const shown = await page.locator('main').innerText();
    const question = diagramQuestions().find((q) => shown.includes(firstLine(q.prompt)));
    expect(question, 'the diagram question on screen is in the bank').toBeDefined();
    const node = page.locator(
      `[data-testid="mermaid"] [data-node-id="${question!.faultyNodes[0]}"]`,
    );
    await expect(node).toBeVisible();
    await node.click();
    await expect(node).toHaveAttribute('aria-pressed', 'true');
    await page.getByRole('button', { name: /Submit answer/ }).click();

    await expect(page.getByRole('region', { name: 'Feedback' })).toContainText('Correct');
    await expect(page.getByText('Say it like this')).toBeVisible();
  });

  test('written mode: answer, self-grade with pre-ticked key points, see results', async ({
    page,
  }) => {
    await openStudy(page, ['Explain']);
    await page.getByRole('radio', { name: /Written/ }).click();
    await page.getByRole('button', { name: '5', exact: true }).click();
    await page.getByRole('button', { name: /^▶ Start/ }).click();

    const runs = await page.locator('.study-session__bar').textContent();
    const total = Number(/of (\d+)/.exec(runs ?? '')?.[1] ?? 1);

    for (let i = 0; i < total; i++) {
      const answer = page.getByLabel('Your answer');
      await answer.fill(
        'Partition by event date, make it idempotent, and add monitoring with alerts.',
      );
      await page.getByRole('button', { name: 'Check answer' }).click();
      await expect(page.getByText('Model answer')).toBeVisible();
      await expect(page.getByText('Which key points did you cover?')).toBeVisible();
      await page.getByRole('button', { name: 'Confirm grade' }).click();
      await expect(page.getByRole('region', { name: 'Feedback' })).toBeVisible();
      await page.getByRole('button', { name: /Next question|See results/ }).click();
    }

    await expect(page.getByRole('heading', { name: 'Session results' })).toBeVisible();
    await expect(page.getByText(`/ ${total} correct`)).toBeVisible();
  });
});
