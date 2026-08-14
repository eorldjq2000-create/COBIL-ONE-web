import { expect, test } from '@playwright/test';

test.describe('Authentication smoke flow', () => {
  test('renders a usable localized login form', async ({ page }) => {
    await page.goto('/ko/login');

    await expect(page).toHaveURL(/\/ko\/login/);
    await expect(page.locator('input[type="email"]')).toBeVisible();
    await expect(page.locator('input[type="password"]')).toBeVisible();
    await expect(page.locator('button[type="submit"]')).toBeVisible();
  });
});
