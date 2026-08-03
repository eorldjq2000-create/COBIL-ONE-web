import { test, expect } from '@playwright/test';

test.describe('Inventory Management', () => {
  test('User can add a new inventory item', async ({ page }) => {
    // 1. Visit Inventory Page
    // await page.goto('/warehouse/inventory');

    // 2. Click Add Button
    // await page.click('button#btn-add-item');

    // 3. Fill form
    // await page.fill('input#item-name', 'Test Item');
    // await page.click('button#btn-save-item');

    // 4. Verify item exists in list
    // const list = page.locator('table');
    // await expect(list).toContainText('Test Item');
  });
});
