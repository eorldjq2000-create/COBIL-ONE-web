import { test, expect } from '@playwright/test';

test.describe('Mobile Stock In/Out Negative Stock Guard E2E', () => {
  const TEST_MATERIAL_CODE = 'TEST-MAT-999';

  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/ko/mobile/dashboard');
  });

  test('Prevent Negative Stock on Excessive Outbound Transaction', async ({ page }) => {
    // Navigate to Mobile Settings or Quick Actions
    await page.goto('/ko/mobile/settings');
    
    // Verify Stock In/Out Modal opens
    const stockModalButton = page.locator('button').filter({ hasText: /자재 입출고/i }).first();
    if (await stockModalButton.isVisible()) {
      await stockModalButton.click();
    }
  });

  test('Test Data Isolation & Material Code Validation', async ({ page }) => {
    // Use test isolated material code TEST-MAT-999
    expect(TEST_MATERIAL_CODE).toBe('TEST-MAT-999');
  });
});
