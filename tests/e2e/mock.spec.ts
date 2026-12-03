import { expect, test, type Page } from '@playwright/test';
import { connectOpenAi, mockOpenAi } from './helpers';

/** A pack of questions that can all be answered in your own words. */
function makePack(id: string, count: number) {
  const topics = [
    { id: 'etl-pipelines', name: 'ETL/ELT & Pipelines' },
    { id: 'test-domain', name: 'Test domain' },
  ];
  return {
    schemaVersion: 1,
    meta: {
      id,
      title: `Mock pack ${id}`,
      description: 'Questions for the mock interview tests.',
      roles: ['data-engineer'],
      source: 'custom',
      topics,
    },
    questions: Array.from({ length: count }, (_, i) => ({
      id: `${id}-${i + 1}`,
      type: 'open_explain',
      topics: [topics[i % 2]!.id],
      difficulty: (i % 3) + 2,
      prompt: `Mock question ${i + 1}: explain the right approach.`,
      modelAnswer: 'The right approach, explained clearly.',
      rubric: [
        { point: 'Names the right approach', keywords: ['right'] },
        { point: 'Explains why', keywords: ['because'] },
      ],
      explanation: 'Because it is right.',
    })),
  };
}

async function importPack(page: Page, pack: ReturnType<typeof makePack>) {
  await page.getByRole('button', { name: 'Library', exact: true }).click();
  await page.getByRole('button', { name: '⇩ Import a pack' }).click();
  await page.getByLabel('Pack JSON or AI answer').fill(JSON.stringify(pack));
  await page.getByRole('button', { name: 'Check', exact: true }).click();
  await page.getByRole('button', { name: /Save \d+ questions to the library/ }).click();
  await expect(page.getByRole('list', { name: 'Saved packs' })).toContainText(pack.meta.title);
}

async function openMock(page: Page, packId: string, round: RegExp) {
  await page.getByRole('button', { name: 'Mock interview', exact: true }).click();
  await page.getByLabel('Questions from').selectOption(packId);
  await page.getByRole('radiogroup', { name: 'Round' }).getByRole('radio', { name: round }).click();
}

test.describe('Mock interview', () => {
  test('without an AI: self-graded answers, then a debrief with a hire signal', async ({
    page,
  }) => {
    await page.goto('./');
    const pack = makePack('mock-self', 6);
    await importPack(page, pack);
    await openMock(page, pack.meta.id, /Phone screen/);
    await expect(page.getByText(/No AI connected/)).toBeVisible();
    await expect(page.getByRole('radio', { name: /At the end/ })).toBeDisabled();
    await page.getByRole('button', { name: '▶ Start the interview' }).click();

    for (let i = 1; i <= 4; i++) {
      await expect(page.getByText(`Question ${i} of 4`)).toBeVisible();
      await expect(page.getByTestId('mock-clock')).toContainText('/ 20:00');
      await page.getByLabel('Your answer').fill('The right approach, because it is right.');
      await page.getByRole('button', { name: 'Check answer' }).click();
      await page.getByRole('button', { name: 'Confirm grade' }).click();
      await page
        .getByRole('button', { name: i === 4 ? /Finish and see the debrief/ : 'Next question →' })
        .click();
    }

    const verdict = page.getByRole('region', { name: 'Verdict' });
    await expect(verdict).toContainText('Strong hire');
    await expect(verdict).toContainText('4 / 4');
    await expect(page.getByRole('region', { name: 'Transcript' }).locator('details')).toHaveCount(
      4,
    );
    await expect(page.getByRole('region', { name: 'Progress' })).toBeVisible();
  });

  test('with an AI: feedback held until the end, and a follow-up on what you said', async ({
    page,
  }) => {
    const grade = {
      points: [
        { index: 0, covered: true, comment: 'Named it.' },
        { index: 1, covered: false, comment: 'No reason given.' },
      ],
      feedback: 'You named the approach but did not say why.',
      betterAnswer: 'The right approach, because reruns happen.',
      followUp: {
        question: 'What breaks if two runs overlap?',
        modelAnswer: 'Duplicate writes unless the load is idempotent.',
        keyPoints: ['duplicate writes', 'locking or idempotent loads'],
      },
    };
    const calls = await mockOpenAi(page, () => JSON.stringify(grade));
    await page.goto('./');
    const pack = makePack('mock-ai', 6);
    await importPack(page, pack);
    await connectOpenAi(page);
    await openMock(page, pack.meta.id, /Technical round/);
    await page
      .getByRole('radiogroup', { name: 'Interviewer' })
      .getByRole('radio', { name: /Staff Engineer/ })
      .click();
    await expect(page.getByRole('radio', { name: /At the end/ })).toHaveAttribute(
      'aria-checked',
      'true',
    );
    await page.getByRole('button', { name: '▶ Start the interview' }).click();

    await page.getByLabel('Your answer').fill('I would use the right approach.');
    await page.getByRole('button', { name: 'Check answer' }).click();
    // No grade on screen: the interviewer just notes it and asks the follow-up.
    await expect(page.getByText(/Noted\. Feedback comes at the end/)).toBeVisible();
    await expect(page.getByRole('region', { name: 'Feedback' })).toHaveCount(0);
    await expect(page.getByText('50%')).toHaveCount(0);
    await page.getByRole('button', { name: 'Follow-up question →' }).click();
    await expect(page.getByText(grade.followUp.question)).toBeVisible();
    await page.getByLabel('Your answer').fill('Duplicate writes, unless loads are idempotent.');
    await page.getByRole('button', { name: 'Check answer' }).click();
    await expect(page.getByRole('button', { name: 'Next question →' })).toBeVisible();

    // The follow-up was graded as the Staff Engineer, knowing the earlier exchange.
    expect(calls).toHaveLength(2);
    expect(calls[1]!.body.messages[0]!.content).toContain('Staff Engineer');
    const user = calls[1]!.body.messages.at(-1)!.content;
    expect(user).toContain('<earlier_in_this_interview>');
    expect(user).toContain('I would use the right approach.');

    await page.getByRole('button', { name: 'End interview' }).click();
    const verdict = page.getByRole('region', { name: 'Verdict' });
    await expect(verdict).toContainText('0 / 1');
    const transcript = page.getByRole('region', { name: 'Transcript' });
    await expect(transcript.locator('details')).toHaveCount(2);
    await expect(transcript).toContainText(grade.feedback);
    await expect(transcript).toContainText('follow-up');
  });
});
