import { expect, test, type Page } from '@playwright/test';
import { openStudy } from './helpers';

/** Answers every Explain question on screen in Written mode, self-grading all right or all wrong. */
async function answerAll(page: Page, right: boolean) {
  for (let i = 0; i < 30; i++) {
    const next = page.getByRole('button', { name: /Next question|See results/ });
    await page.getByLabel('Your answer').fill('Partition by date and make it idempotent.');
    await page.getByRole('button', { name: 'Check answer' }).click();
    const boxes = page
      .getByRole('group', { name: /Which key points did you cover/ })
      .getByRole('checkbox');
    for (const box of await boxes.all()) await box.setChecked(right);
    await page.getByRole('button', { name: 'Confirm grade' }).click();
    const label = await next.textContent();
    await next.click();
    if (label?.includes('See results')) return;
  }
  throw new Error('The session did not end.');
}

test.describe('Progress', () => {
  test.beforeEach(async ({ page }) => {
    page.on('pageerror', (e) => {
      throw e;
    });
    await page.goto('./');
  });

  test('missed questions come back for review in the Grimoire, and leave once answered', async ({
    page,
  }) => {
    // No progress yet: the menu shows no profile.
    await expect(page.getByRole('group', { name: 'Your profile' })).toHaveCount(0);

    await openStudy(page, ['Explain']);
    await page.getByRole('radio', { name: /Written/ }).click();
    await page.getByRole('button', { name: '5', exact: true }).click();
    await page.getByRole('button', { name: /^▶ Start/ }).click();
    await answerAll(page, false);

    const report = page.getByRole('region', { name: 'Progress' });
    await expect(report).toContainText('Hello, World');
    await expect(report).toContainText(/questions? (is|are) due for review/);

    // The main menu now shows the profile with the questions due.
    await page.getByRole('button', { name: 'Main menu', exact: true }).click();
    const profile = page.getByRole('group', { name: 'Your profile' });
    await expect(profile).toContainText('Lv 1');
    const due = profile.getByRole('button', { name: /due for review/ });
    const count = Number(/(\d+)/.exec((await due.textContent()) ?? '')?.[1]);
    expect(count).toBeGreaterThan(0);
    await due.click();

    // The Grimoire lists the topics and the review.
    await expect(page.getByRole('heading', { name: 'Grimoire' })).toBeVisible();
    const topics = page.getByRole('region', { name: 'Topics' });
    await expect(topics.getByRole('row')).not.toHaveCount(1);
    await expect(page.getByRole('region', { name: 'Achievements' })).toContainText('1 of');
    await page
      .getByRole('region', { name: 'Review' })
      .getByRole('radio', { name: /Written/ })
      .click();
    await page.getByRole('button', { name: /▶ Review \d+ due/ }).click();

    // Right this time: everything leaves the review list, with XP and a spaced review.
    await answerAll(page, true);
    await expect(page.getByRole('region', { name: 'Progress' })).toContainText('XP');
    await page.getByRole('button', { name: 'Grimoire', exact: true }).click();
    await expect(page.getByRole('region', { name: 'Review' })).toContainText(
      'Nothing due right now. Next review tomorrow',
    );

    // Progress survives a reload.
    await page.reload();
    await page.getByRole('button', { name: 'Grimoire', exact: true }).click();
    await expect(page.getByRole('region', { name: 'Profile' })).toContainText(String(count * 2));
  });

  test('export, reset and import progress', async ({ page }) => {
    await openStudy(page, ['Explain']);
    await page.getByRole('radio', { name: /Written/ }).click();
    await page.getByRole('button', { name: '5', exact: true }).click();
    await page.getByRole('button', { name: /^▶ Start/ }).click();
    await answerAll(page, true);
    await page.getByRole('button', { name: 'Grimoire', exact: true }).click();
    const data = page.getByRole('region', { name: 'Your data' });

    const download = page.waitForEvent('download');
    await data.getByRole('button', { name: '⇧ Export progress' }).click();
    const file = await (await download).path();

    await data.getByRole('button', { name: 'Reset progress' }).click();
    await data.getByRole('button', { name: 'Reset everything' }).click();
    await expect(page.getByRole('region', { name: 'Topics' })).toContainText('No topics yet');

    await data.getByLabel('Progress file').setInputFiles(file);
    await expect(data.getByRole('status')).toContainText('Progress imported');
    await expect(page.getByRole('region', { name: 'Topics' })).not.toContainText('No topics yet');
  });
});
