import { test, expect } from '@playwright/test';

test.describe('Landing Bento & Trust Strip (LANDING-2)', () => {
  test('opens and closes module detail modal with keyboard and restores focus', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/ko');

    const detailBtn = page.locator('#bento button').first();
    await expect(detailBtn).toBeVisible();

    await detailBtn.click();

    const dialog = page.locator('[role="dialog"]');
    await expect(dialog).toBeVisible();

    // Press Escape to close modal
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();

    // Focus restored to the button
    await expect(detailBtn).toBeFocused();
  });

  test('adapts layout gracefully on tablet (768px) and mobile (375px)', async ({ page }) => {
    await page.setViewportSize({ width: 768, height: 1024 });
    await page.goto('/ko');

    const bentoSection = page.locator('#bento');
    await expect(bentoSection).toBeVisible();

    const overflowTablet = await page.evaluate(() => {
      return document.documentElement.scrollWidth > document.documentElement.clientWidth;
    });
    expect(overflowTablet).toBe(false);

    await page.setViewportSize({ width: 375, height: 667 });
    await page.goto('/ko');

    const overflowMobile = await page.evaluate(() => {
      return document.documentElement.scrollWidth > document.documentElement.clientWidth;
    });
    expect(overflowMobile).toBe(false);
  });
});
