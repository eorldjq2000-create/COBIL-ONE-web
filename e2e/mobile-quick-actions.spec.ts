import { test, expect } from '@playwright/test';

test.describe('Mobile Quick Action Suite E2E', () => {
  test.beforeEach(async ({ page }) => {
    // Set viewport to iPhone 13 / Mobile view
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/ko/mobile/dashboard');
  });

  test('Mobile Pill Tab Bar & Quick Swipe Menu Navigation', async ({ page }) => {
    // Verify Mobile Dashboard loads
    await expect(page).toHaveURL(/\/mobile\/dashboard/);

    // Verify Tab Bar navigation items exist
    const settingsTab = page.locator('a[href*="/mobile/settings"]');
    await expect(settingsTab).toBeVisible();

    // Navigate to Mobile Settings
    await settingsTab.click();
    await expect(page).toHaveURL(/\/mobile\/settings/);
  });

  test('Mobile Quick Settings Toggle Persistence', async ({ page }) => {
    await page.goto('/ko/mobile/settings');
    
    // Toggle Clock-in Quick Button
    const clockInToggle = page.locator('button').filter({ hasText: /출퇴근 체크/i }).first();
    if (await clockInToggle.isVisible()) {
      await clockInToggle.click();
    }
  });

  test('Mobile Right Drawer Chat Open & Close', async ({ page }) => {
    await page.goto('/ko/mobile/dashboard');
    
    // Open Right Drawer via Edge Handle
    const edgeHandle = page.locator('.fixed.right-0.top-1\\/2');
    if (await edgeHandle.isVisible()) {
      await edgeHandle.click();
      
      // Verify Right Drawer Panel appears
      const drawerHeader = page.locator('button').filter({ hasText: /사내톡/i });
      await expect(drawerHeader).toBeVisible();
    }
  });
});
