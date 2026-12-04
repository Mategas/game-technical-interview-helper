import { expect, test, type Page } from '@playwright/test';
import { connectOpenAi, mockOpenAi } from './helpers';

/**
 * A pack where every question is easy to answer from a test: single choice with a
 * recognisable right option, and a written prompt so Written mode self-grades it.
 */
function makePack(id: string, count: number) {
  const topics = [
    { id: 'etl-pipelines', name: 'ETL/ELT & Pipelines' },
    { id: 'test-domain', name: 'Test domain' },
  ];
  return {
    schemaVersion: 1,
    meta: {
      id,
      title: `Test pack ${id}`,
      description: 'Questions for the run tests.',
      roles: ['data-engineer'],
      source: 'custom',
      topics,
      boss: { name: 'The Test Auditor', flavor: 'Checks every assertion twice.' },
    },
    questions: Array.from({ length: count }, (_, i) => ({
      id: `${id}-${i + 1}`,
      type: 'single_choice',
      topics: [topics[i % 2]!.id],
      difficulty: (i % 3) + 2,
      prompt: `Question ${i + 1}: which option is right?`,
      writtenPrompt: `Question ${i + 1}: explain the right approach.`,
      options: [
        { text: `The right answer (${i + 1})`, correct: true },
        { text: `A wrong answer (${i + 1}a)` },
        { text: `Another wrong answer (${i + 1}b)` },
      ],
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

interface RunOptions {
  mode: 'Choice' | 'Written';
  length: 'Short' | 'Quick battle';
  pacing?: 'Interview' | 'Study';
  seed?: string;
}

async function startPackRun(page: Page, pack: ReturnType<typeof makePack>, o: RunOptions) {
  await importPack(page, pack);
  await page
    .getByRole('list', { name: 'Saved packs' })
    .getByRole('button', { name: '▶ Play as a run' })
    .click();
  await expect(page.getByLabel('Questions from', { exact: true })).toHaveValue(pack.meta.id);
  await page
    .getByRole('radiogroup', { name: 'Answer mode' })
    .getByRole('radio', { name: new RegExp(o.mode) })
    .click();
  await page
    .getByRole('radiogroup', { name: 'Length' })
    .getByRole('radio', { name: new RegExp(o.length) })
    .click();
  await page
    .getByRole('radiogroup', { name: 'Pacing' })
    .getByRole('radio', { name: new RegExp(o.pacing ?? 'Study') })
    .click();
  await page.getByLabel('Seed (optional)').fill(o.seed ?? 'e2e');
  // No AI is linked in these tests, so the player is told before starting.
  await expect(page.getByRole('note', { name: 'No AI connected' })).toContainText(
    "won't be graded by an AI",
  );
  await page.getByRole('button', { name: '▶ Start the on-site' }).click();
}

const ADVANCE: (string | RegExp)[] = [
  'Continue →',
  'Continue',
  /has a follow-up →$/,
  'Next question →',
  'Next interviewer →',
  'Finish the panel →',
  'Open the envelope →',
  'See results',
  'Back to the map →',
  'Enter the room',
  'Next step →',
  'Follow-up question →',
];

/** Answers whatever question is on screen. Returns false when there is none. */
async function answer(page: Page, right: boolean): Promise<boolean> {
  const confirm = page.getByRole('button', { name: 'Confirm grade' });
  if (await confirm.isVisible()) {
    const boxes = page
      .getByRole('group', { name: /Which key points did you cover/ })
      .getByRole('checkbox');
    for (const box of await boxes.all()) await box.setChecked(right);
    await confirm.click();
    return true;
  }
  const text = page.getByLabel('Your answer');
  if (await text.isVisible()) {
    if (right) {
      await text.fill('The right approach, because it is right.');
      await page.getByRole('button', { name: 'Check answer' }).click();
    } else {
      await page.getByRole('button', { name: "I don't know, show me" }).click();
    }
    return true;
  }
  const option = page.getByRole('radio', {
    name: right ? /The right answer/ : /A wrong answer/,
  });
  if (await option.first().isVisible()) {
    await option.first().click();
    const submit = page.getByRole('button', { name: /Submit answer/ });
    if (await submit.isVisible()) await submit.click();
    return true;
  }
  return false;
}

/** Rooms the driver walks into when it can, so a run sees more than fights. */
const ROOMS = ['Elite', 'Event', 'Docs Library', 'Coffee Break'];

/** One move in a run: answer, advance, or pick a room. Returns 'over' at the results. */
async function move(
  page: Page,
  right: boolean,
  seen: Set<string>,
): Promise<'over' | 'moved' | 'idle'> {
  if (
    await page
      .getByRole('heading', { name: /Offer Letter|résumé on file|Encounter cleared/ })
      .isVisible()
  ) {
    return 'over';
  }
  for (const name of ADVANCE) {
    const b = page.getByRole('button', typeof name === 'string' ? { name, exact: true } : { name });
    if ((await b.isVisible()) && (await b.isEnabled())) {
      await b.click();
      return 'moved';
    }
  }
  if (await answer(page, right)) return 'moved';

  const where = page.getByRole('region', { name: 'Where next' });
  if (await where.isVisible()) {
    const choices = await where.getByRole('button').all();
    for (const room of ROOMS.filter((r) => !seen.has(r))) {
      for (const c of choices) {
        if ((await c.textContent())?.includes(room)) {
          seen.add(room);
          await c.click();
          return 'moved';
        }
      }
    }
    await choices[0]!.click();
    return 'moved';
  }
  const coffee = page.getByRole('region', { name: 'Coffee Break' });
  if (await coffee.isVisible()) {
    await coffee.getByRole('button', { name: /^Rest/ }).click();
    return 'moved';
  }
  const event = page.getByRole('region', { name: 'Event' });
  if (await event.isVisible()) {
    for (const b of await event.locator('.event-choice').all()) {
      if (await b.isEnabled()) {
        await b.click();
        return 'moved';
      }
    }
  }
  const drop = page.getByRole('region', { name: 'Item drop' });
  if (await drop.isVisible()) {
    await drop.getByRole('button').first().click();
    return 'moved';
  }
  return 'idle';
}

/** Plays until the results screen (or until `stop` is true). Returns what it saw on the way. */
async function playToEnd(page: Page, right: boolean, stop?: () => Promise<boolean>) {
  const seen = new Set<string>();
  let idle = 0;
  for (let i = 0; i < 400; i++) {
    if (stop && (await stop())) return seen;
    for (const region of [
      'Docs Library',
      'Coffee Break',
      'Event',
      'Item drop',
      'Victory',
      'Defeat',
    ]) {
      if (await page.getByRole('region', { name: region }).isVisible()) seen.add(region);
    }
    if (await page.getByText(/Panel \d of 3/).isVisible()) seen.add('Panel');
    const r = await move(page, right, seen);
    if (r === 'over') return seen;
    if (r === 'idle') {
      if (++idle > 50) throw new Error('The run got stuck: nothing to click.');
      await page.waitForTimeout(100);
    } else idle = 0;
  }
  throw new Error('The run did not end.');
}

test.describe('Runs', () => {
  test.beforeEach(async ({ page }) => {
    page.on('pageerror', (e) => {
      throw e;
    });
    await page.goto('./');
  });

  test('a pack-only run hides the class picker and offers only the pack topics as spells', async ({
    page,
  }) => {
    const pack = makePack('pack-only', 6);
    await importPack(page, pack);
    await page
      .getByRole('list', { name: 'Saved packs' })
      .getByRole('button', { name: '▶ Play as a run' })
      .click();
    await expect(page.getByLabel('Questions from', { exact: true })).toHaveValue(pack.meta.id);

    const hero = page.getByRole('group', { name: 'Choose your hero' });
    const spells = page.locator('.spell-option');
    await expect(hero).toBeHidden();
    await expect(spells).toHaveCount(2);
    await expect(spells.filter({ hasText: /0 questions/ })).toHaveCount(0);

    // The class is only a look here: picking one keeps the spells.
    await page.getByRole('button', { name: 'Change' }).click();
    await page
      .getByRole('radiogroup', { name: 'Hero look' })
      .getByRole('radio', { name: 'Site Reliability Engineer' })
      .click();
    await page.getByRole('button', { name: 'Done' }).click();
    await expect(page.locator('.hero-look')).toContainText('Site Reliability Engineer');
    await expect(spells).toHaveCount(2);

    // Mixing in bank questions brings the class back, with its topics' spells.
    await page.getByLabel(/Mix in questions from the bank/).check();
    await expect(hero).toBeVisible();
    await expect(page.locator('.hero-sheet__name')).toHaveText('Site Reliability Engineer');
    expect(await spells.count()).toBeGreaterThan(2);

    await page.getByLabel(/Mix in questions from the bank/).uncheck();
    await expect(hero).toBeHidden();
    await expect(spells).toHaveCount(2);
    await expect(page.getByRole('button', { name: '▶ Start the on-site' })).toBeEnabled();
  });

  test('quick battle in Choice mode: right answers win the encounter', async ({ page }) => {
    await startPackRun(page, makePack('quick', 6), { mode: 'Choice', length: 'Quick battle' });
    await expect(page.getByTestId('foe-hp')).toBeVisible();
    const foeHp = page.getByTestId('foe-hp');
    const before = await foeHp.textContent();
    await answer(page, true);
    await expect(page.getByRole('region', { name: 'Feedback' })).toContainText('Correct');
    await expect(foeHp).not.toHaveText(before!);
    await expect(page.getByRole('region', { name: 'Battle log' })).toContainText(/damage/);
    await playToEnd(page, true);
    await expect(page.getByRole('heading', { name: 'Encounter cleared' })).toBeVisible();
  });

  test('a whole Short run in Written mode, self-graded, ends with an offer', async ({ page }) => {
    test.setTimeout(240_000);
    await startPackRun(page, makePack('short', 14), {
      mode: 'Written',
      length: 'Short',
      seed: 'run-12',
    });
    await expect(page.getByRole('region', { name: 'Where next' })).toBeVisible();

    // This seed's map lets the player walk through every kind of room (see ROOMS).
    // Reload mid-run: the run continues from the main menu.
    await page.getByRole('region', { name: 'Where next' }).getByRole('button').first().click();
    await expect(page.getByTestId('foe-hp')).toBeVisible();
    await page.reload();
    await page.getByRole('button', { name: /Continue run/ }).click();
    await expect(page.getByTestId('foe-hp')).toBeVisible();

    const seen = await playToEnd(page, true);
    for (const room of [
      'Victory',
      'Elite',
      'Item drop',
      'Event',
      'Docs Library',
      'Coffee Break',
      'Panel',
    ]) {
      expect(seen, `visited ${room}`).toContain(room);
    }
    await expect(page.getByRole('region', { name: 'Offer letter' })).toBeVisible();
    // The run's XP and achievements land in your progress, and the run in your history.
    const report = page.getByRole('region', { name: 'Progress' });
    await expect(report).toContainText(/\+\d+ XP/);
    await expect(report.getByRole('list', { name: 'Achievements unlocked' })).toContainText(
      'Offer Letter',
    );
    // The run is over: the menu no longer offers to continue it.
    await page.getByRole('button', { name: '⌂ Main menu' }).click();
    await expect(page.getByRole('button', { name: /Continue run/ })).toHaveCount(0);
    await page.getByRole('group', { name: 'Your profile' }).getByRole('button').click();
    await expect(page.getByRole('region', { name: 'Recent runs' })).toContainText('Offer');
  });

  test('a losing run ends with the résumé on file and the missed questions to review', async ({
    page,
  }) => {
    test.setTimeout(120_000);
    await startPackRun(page, makePack('lose', 8), {
      mode: 'Written',
      length: 'Short',
      seed: 'lose',
    });
    await playToEnd(page, false);
    await expect(
      page.getByRole('heading', { name: "We'll keep your résumé on file" }),
    ).toBeVisible();
    await expect(page.getByRole('heading', { name: /To review/ })).toBeVisible();
    await page.getByRole('button', { name: /Practise the \d+ missed in Study mode/ }).click();
    await expect(page.locator('[data-question-id]').first()).toBeVisible();
  });

  test('the final panel as a live AI interview, with a follow-up', async ({ page }) => {
    test.setTimeout(240_000);
    const grade = {
      points: [
        { index: 0, covered: true, comment: 'Clear.' },
        { index: 1, covered: true, comment: 'Good reasoning.' },
      ],
      feedback: 'Convincing.',
      betterAnswer: 'The right approach, because it is right.',
      followUp: {
        question: 'How would you test that in production?',
        modelAnswer: 'Shadow runs and data checks.',
        keyPoints: ['shadow run', 'data checks'],
      },
    };
    const calls = await mockOpenAi(page, () => JSON.stringify(grade));
    await startPackRun(page, makePack('panel', 14), {
      mode: 'Written',
      length: 'Short',
      seed: 'panel',
    });
    const enter = page.getByRole('button', { name: 'Enter the room' });
    await playToEnd(page, true, () => enter.isVisible());

    // Connect an AI at the door of the panel, then come back to the run.
    await connectOpenAi(page);
    await page.getByRole('button', { name: 'Main menu', exact: true }).click();
    await page.getByRole('button', { name: /Continue run/ }).click();
    await page.getByRole('button', { name: /Live AI interview/ }).click();
    await expect(page.getByText('Panel 1 of 3')).toBeVisible();
    await expect(page.getByText('◎ live')).toBeVisible();

    await page.getByLabel('Your answer').fill('I would make it idempotent, because reruns happen.');
    await page.getByRole('button', { name: 'Check answer' }).click();
    await expect(page.getByText(/has a follow-up question for you/)).toBeVisible();
    await page.getByRole('button', { name: 'Continue', exact: true }).click();
    await page.getByRole('button', { name: /has a follow-up →$/ }).click();
    await expect(page.getByText(grade.followUp.question)).toBeVisible();
    await page.getByLabel('Your answer').fill('Shadow runs and data checks.');
    await page.getByRole('button', { name: 'Check answer' }).click();
    await expect(page.getByRole('button', { name: 'Continue', exact: true })).toBeVisible();

    // The follow-up was graded in the persona's voice, with the earlier exchange in the prompt.
    expect(calls).toHaveLength(2);
    const system = calls[1]!.body.messages[0]!.content;
    const user = calls[1]!.body.messages.at(-1)!.content;
    expect(system).toContain('Hiring Manager');
    expect(user).toContain('<earlier_in_this_interview>');
    expect(user).toContain('I would make it idempotent, because reruns happen.');
    expect(user).toContain('Shadow runs and data checks.');

    await playToEnd(page, true);
    await expect(page.getByRole('region', { name: 'Offer letter' })).toBeVisible();
  });

  test('spells and the soft timer', async ({ page }) => {
    await page.clock.install();
    await page.goto('./');
    await startPackRun(page, makePack('spells', 6), {
      mode: 'Choice',
      length: 'Quick battle',
      pacing: 'Interview',
    });
    await expect(page.getByRole('radio', { name: /wrong answer/ })).toHaveCount(2);
    await expect(page.getByTestId('focus')).toHaveAttribute('aria-label', 'Focus 3 of 3');

    // Rubber Duck removes a wrong option and costs a point of Focus.
    await page.getByRole('button', { name: /^Rubber Duck/ }).click();
    await expect(page.getByRole('radio', { name: /wrong answer/, disabled: true })).toHaveCount(1);
    await expect(page.getByRole('radio', { name: /The right answer/ })).toBeEnabled();
    await expect(page.getByTestId('focus')).toHaveAttribute('aria-label', 'Focus 2 of 3');
    // Once per question.
    await expect(page.getByRole('button', { name: /^Rubber Duck/ })).toBeDisabled();

    // The soft timer runs out: the monster gets a free hit, but the question stays open.
    await expect(page.getByTestId('clock')).toBeVisible();
    await expect(page.getByTestId('composure')).toHaveText('50/50');
    await page.clock.runFor(90_000);
    await expect(page.getByTestId('clock')).toContainText('+');
    await expect(page.getByTestId('composure')).not.toHaveText('50/50');
    await expect(page.getByRole('region', { name: 'Battle log' })).toContainText('out of time');
    await answer(page, true);
    await expect(page.getByRole('region', { name: 'Feedback' })).toContainText('Correct');
  });
});
