import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

/** WCAG 2.1 A and AA checks on each screen (the game canvas is decoration and is skipped). */
async function audit(page: Page, screen: string) {
  const { violations } = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .exclude('[data-testid="phaser-viewport"]')
    .analyze();
  const report = violations.map(
    (v) => `${screen}: ${v.id} (${v.nodes.length}) ${v.nodes[0]?.target.join(' ')}`,
  );
  expect(report).toEqual([]);
}

test.describe('Accessibility', () => {
  test('the main screens pass axe', async ({ page }) => {
    test.setTimeout(120_000);
    await page.goto('./');
    await audit(page, 'menu');
    for (const screen of [
      'Study mode',
      'Mock interview',
      'Custom run',
      'Library',
      'Grimoire',
      'AI Link',
      'Settings',
    ]) {
      await page.getByRole('button', { name: screen, exact: true }).click();
      await expect(page.locator('h1').first()).toBeVisible();
      await page.waitForTimeout(300);
      await audit(page, screen);
    }
    await page.getByRole('button', { name: 'Main menu', exact: true }).click();
    await page.getByRole('button', { name: /New Run/ }).click();
    await expect(page.getByRole('radiogroup', { name: 'Difficulty' })).toBeVisible();
    await audit(page, 'character select');
    await page
      .getByRole('radiogroup', { name: 'Length' })
      .getByRole('radio', { name: /Quick battle/ })
      .click();
    await page.getByRole('button', { name: '▶ Start the on-site' }).click();
    await expect(page.getByRole('region', { name: 'Battle log' })).toBeVisible();
    await audit(page, 'battle');
  });

  test('settings: text size and reduced motion apply to the page and stick', async ({ page }) => {
    await page.goto('./');
    await page.getByRole('button', { name: 'Settings', exact: true }).click();
    await page
      .getByRole('radiogroup', { name: 'Text size' })
      .getByRole('radio', { name: 'Larger' })
      .click();
    await page
      .getByRole('radiogroup', { name: 'Motion' })
      .getByRole('radio', { name: /Reduced/ })
      .click();
    const html = page.locator('html');
    await expect(html).toHaveAttribute('data-motion', 'reduce');
    await expect(html).toHaveCSS('font-size', '19.5px');
    await page.getByLabel(/^Music/).fill('0');
    await expect(page.getByText('Music: off')).toBeVisible();

    await page.reload();
    await expect(html).toHaveAttribute('data-motion', 'reduce');
    await expect(html).toHaveCSS('font-size', '19.5px');
    await page.getByRole('button', { name: 'Settings', exact: true }).click();
    await expect(page.getByText('Music: off')).toBeVisible();
  });
});
