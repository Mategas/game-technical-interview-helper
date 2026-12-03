import { expect, test } from '@playwright/test';

test('main menu renders with the Phaser viewport and no console errors', async ({ page }) => {
  const errors: string[] = [];
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(msg.text());
  });
  page.on('pageerror', (err) => errors.push(err.message));

  await page.goto('/');
  await expect(page.getByRole('heading', { name: /On-Site/ })).toBeVisible();
  await expect(page.locator('[data-testid="phaser-viewport"] canvas')).toBeVisible();
  await page.getByRole('button', { name: 'Study mode', exact: true }).click();
  await expect(page.locator('[data-testid="phaser-viewport"]')).toBeHidden();
  expect(errors).toEqual([]);
});
