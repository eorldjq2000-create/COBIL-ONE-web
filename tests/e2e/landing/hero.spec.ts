import { test, expect } from '@playwright/test';

test.describe('Landing Hero (LANDING-1)', () => {
  test('has 0 horizontal overflow at 1280px and 375px', async ({ page }) => {
    // 1280px Desktop
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/ko');

    const hasHorizontalOverflow1280 = await page.evaluate(() => {
      return document.documentElement.scrollWidth > document.documentElement.clientWidth;
    });
    expect(hasHorizontalOverflow1280).toBe(false);

    // 375px Mobile
    await page.setViewportSize({ width: 375, height: 667 });
    await page.goto('/ko');

    const hasHorizontalOverflow375 = await page.evaluate(() => {
      return document.documentElement.scrollWidth > document.documentElement.clientWidth;
    });
    expect(hasHorizontalOverflow375).toBe(false);
  });

  test('hero text is visible under prefers-reduced-motion', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/ko');

    const heroHeading = page.locator('#hero-heading');
    await expect(heroHeading).toBeVisible();

    const opacity = await heroHeading.evaluate((el) => {
      return window.getComputedStyle(el).opacity;
    });
    expect(Number(opacity)).toBeGreaterThan(0.9);
  });
});
