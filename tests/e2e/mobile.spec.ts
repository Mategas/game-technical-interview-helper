import { expect, test, type Page } from '@playwright/test';

/** A phone held upright (about an iPhone 13 with the browser's bars). */
const PHONE = { width: 390, height: 664 };

test.use({ viewport: PHONE, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });

/** The page is exactly as wide as the screen: a wider page gets zoomed out on a phone. */
async function expectFitsTheScreen(page: Page, screen: string) {
  const size = await page.evaluate(() => {
    const editor = document.querySelector('.editor')!;
    return {
      window: innerWidth,
      page: document.documentElement.scrollWidth,
      editorOverflow: editor.scrollWidth - editor.clientWidth,
    };
  });
  expect({ screen, ...size }).toEqual({
    screen,
    window: PHONE.width,
    page: PHONE.width,
    editorOverflow: 0,
  });
}

/** The banner's canvas, as drawn on screen. */
async function bannerBox(page: Page) {
  const box = await page.locator('[data-testid="phaser-viewport"] canvas').boundingBox();
  expect(box).not.toBeNull();
  return box!;
}

test.describe('On a phone', () => {
  test('every screen fits the width, with the navigation at the bottom', async ({ page }) => {
    await page.goto('./');
    await expect(page.getByRole('heading', { name: /On-Site/ })).toBeVisible();
    // The tab bar sits at the bottom of the screen, every button in reach.
    const nav = await page.getByRole('navigation', { name: 'Main navigation' }).boundingBox();
    expect(nav!.y + nav!.height).toBeCloseTo(PHONE.height, 0);
    expect(nav!.width).toBeCloseTo(PHONE.width, 0);
    await expectFitsTheScreen(page, 'menu');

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
      await expectFitsTheScreen(page, screen);
    }
    await page.getByRole('button', { name: 'Main menu', exact: true }).click();
    await page.getByRole('button', { name: /New Run/ }).click();
    await expect(page.getByRole('radiogroup', { name: 'Difficulty' })).toBeVisible();
    await expectFitsTheScreen(page, 'character select');
  });

  test('the game banner fills the width, in battle too, and follows a turn of the phone', async ({
    page,
  }) => {
    await page.goto('./');
    // Upright, the scene is drawn narrower than on a desktop, so it fills the banner: no bands.
    await expect.poll(async () => Math.round((await bannerBox(page)).width)).toBe(PHONE.width);
    const upright = await bannerBox(page);
    const box = (await page.getByTestId('phaser-viewport').boundingBox())!;
    expect(Math.abs(upright.height - box.height)).toBeLessThan(2);
    expect(upright.width / upright.height).toBeLessThan(2.5);

    await page.getByRole('button', { name: /New Run/ }).click();
    // A fixed seed, so the same foe and question every time.
    await page.getByLabel('Seed (optional)').fill('phone');
    await page.getByRole('button', { name: '▶ Start the on-site' }).click();
    await page.getByRole('region', { name: 'Where next' }).getByRole('button').first().click();
    await expect(page.getByTestId('foe-hp')).toBeAttached();
    await expect(page.getByRole('toolbar', { name: 'Spells' })).toBeVisible();
    // The spells scroll sideways inside their bar; the page does not get wider.
    await expectFitsTheScreen(page, 'battle');
    expect(Math.round((await bannerBox(page)).width)).toBe(PHONE.width);

    // Turned sideways: the side bar comes back and the scene goes back to the wide strip.
    await page.setViewportSize({ width: PHONE.height, height: PHONE.width });
    const nav = page.getByRole('navigation', { name: 'Main navigation' });
    await expect.poll(async () => Math.round((await nav.boundingBox())!.width)).toBeLessThan(60);
    await expect
      .poll(async () => {
        const b = await bannerBox(page);
        return Math.round((b.width / b.height) * 10) / 10;
      })
      .toBe(3.2);
  });
});
