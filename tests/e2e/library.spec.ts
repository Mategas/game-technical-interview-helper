import { expect, test } from '@playwright/test';
import { fileURLToPath } from 'node:url';
import { EXAMPLE_PACK } from '../../src/core/import/promptBuilder';

test.describe('Library and copy-paste custom packs (no AI)', () => {
  test.beforeEach(async ({ page }) => {
    page.on('pageerror', (e) => {
      throw e;
    });
    await page.goto('./');
  });

  test('import a pack, fix a rejected question, study it, delete it', async ({ page }) => {
    const [good, , explain] = EXAMPLE_PACK.questions;
    const pasted =
      'Here is your pack!\n```json\n' +
      JSON.stringify({ ...EXAMPLE_PACK, questions: [good, { ...explain, modelAnswer: '' }] }) +
      '\n```';

    await page.getByRole('button', { name: 'Library', exact: true }).click();
    await expect(page.getByText('No packs yet.')).toBeVisible();
    await page.getByRole('button', { name: '⇩ Import a pack' }).click();
    await page.getByLabel('Pack JSON or AI answer').fill(pasted);
    await page.getByRole('button', { name: 'Check', exact: true }).click();

    await expect(page.getByText("1 question didn't pass the checks")).toBeVisible();
    await expect(page.getByRole('button', { name: 'Copy fix-up prompt' })).toBeVisible();
    await page.getByLabel('Fixed questions').fill(JSON.stringify({ questions: [explain] }));
    await page.getByRole('button', { name: 'Add fixes' }).click();
    await expect(page.getByText('Added 1 fixed question.')).toBeVisible();

    await page.getByRole('button', { name: /Save 2 questions to the library/ }).click();
    const list = page.getByRole('list', { name: 'Saved packs' });
    await expect(list).toContainText(EXAMPLE_PACK.meta.title);

    // The pack survives a reload (IndexedDB).
    await page.reload();
    await page.getByRole('button', { name: 'Library', exact: true }).click();
    await expect(list).toContainText(EXAMPLE_PACK.meta.title);

    await list.getByRole('button', { name: '✎ Study' }).click();
    await expect(page.getByLabel('Questions from')).toHaveValue(EXAMPLE_PACK.meta.id);
    await page.getByRole('button', { name: /^▶ Start/ }).click();
    await expect(page.locator('[data-question-id]').first()).toBeVisible();

    await page.getByRole('button', { name: 'Library', exact: true }).click();
    await list.getByRole('button', { name: 'Delete' }).click();
    await list.getByRole('button', { name: 'Really delete' }).click();
    await expect(page.getByText('No packs yet.')).toBeVisible();
  });

  test('take-home folder: secrets redacted, credentials left out, prompt ready to copy', async ({
    page,
  }) => {
    await page.getByRole('button', { name: 'Custom run', exact: true }).click();
    await page
      .getByLabel('Project folder')
      .setInputFiles(fileURLToPath(new URL('../fixtures/sample-takehome', import.meta.url)));

    const review = page.getByRole('region', { name: 'What will be sent' });
    await expect(review).toContainText('config.py');
    await expect(review).toContainText('secrets redacted in 1 file');
    await expect(page.getByLabel('Project name')).toHaveValue('sample-takehome');

    await review.getByText(/Not sent/).click();
    await expect(review.getByText('.env')).toBeVisible();
    await expect(review.getByText('credentials file')).toBeVisible();

    // No AI connected: the copy-paste tab is shown, with the files inside the prompt.
    await expect(page.getByRole('tab', { name: /copy a prompt/ })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    // Nothing to copy until the player confirms they may share the take-home.
    await expect(page.getByText(/Check you.re allowed to share this take-home/)).toBeVisible();
    await expect(page.getByRole('button', { name: 'Copy the prompt' })).toBeHidden();
    await page.getByLabel(/allowed to share this take-home/).check();
    await expect(page.getByLabel('Put my selected files into the prompt')).toBeChecked();
    await expect(page.getByRole('button', { name: 'Copy the prompt' })).toBeVisible();
  });
});
