import { test, expect } from '@playwright/test';

test.describe('Landing Flow, Pricing, and Footer (LANDING-3)', () => {
  test('renders all 5 flow steps and navigates to pricing and registration', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/ko');

    // 1. Flow section check
    const flowSection = page.locator('#flow');
    await expect(flowSection).toBeVisible();

    const flowCards = page.locator('.flow-step-card');
    await expect(flowCards).toHaveCount(5);

    // 2. Security section check
    const securitySection = page.locator('#security');
    await expect(securitySection).toBeVisible();

    // 3. Pricing section check
    const pricingSection = page.locator('#pricing');
    await expect(pricingSection).toBeVisible();

    // Pricing value formatted cleanly (10,000)
    await expect(pricingSection).toContainText('10,000');

    // 4. Footer & Wordmark check
    const footer = page.locator('#footer');
    await expect(footer).toBeVisible();
    await expect(footer).toContainText('COBIL-ONE');

    // 5. Free start CTA button links to register
    const registerLink = footer.locator('a[href="/ko/register"]').first();
    await expect(registerLink).toBeVisible();
  });

  test('has 0 horizontal overflow across entire page at 1280px and 375px', async ({ page }) => {
    // 1280px Desktop
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/ko');

    const overflow1280 = await page.evaluate(() => {
      return document.documentElement.scrollWidth > document.documentElement.clientWidth;
    });
    expect(overflow1280).toBe(false);

    // 375px Mobile
    await page.setViewportSize({ width: 375, height: 667 });
    await page.goto('/ko');

    const overflow375 = await page.evaluate(() => {
      return document.documentElement.scrollWidth > document.documentElement.clientWidth;
    });
    expect(overflow375).toBe(false);
  });
});
