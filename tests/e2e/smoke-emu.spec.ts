import { test, expect } from '@playwright/test';
import { loginWithMfa } from './helpers/login';

const ROLES = [
  { name: 'master', email: 'master@e2e.cobil.kr' },
  { name: 'admin', email: 'admin@e2e.cobil.kr' },
  { name: 'staff_sales', email: 'sales@e2e.cobil.kr' },
  { name: 'staff_warehouse', email: 'warehouse@e2e.cobil.kr' },
  { name: 'branch_staff', email: 'branch@e2e.cobil.kr' },
  { name: 'portal_user', email: 'portal@e2e.cobil.kr' },
];

test.describe('E2E-0 Smoke Emulator Auth Tests', () => {
  for (const account of ROLES) {
    test(`account ${account.name} logs in successfully with MFA and views dashboard`, async ({ page }) => {
      await loginWithMfa(page, {
        email: account.email,
        password: 'Password123!@#',
      });

      await expect(page).toHaveURL(/\/(ko|en|ja|zh|vi)\/(dashboard|portal)/);
      await expect(page.locator('body')).toBeVisible();

      await page.screenshot({
        path: `test-results/e2e/E2E-0/login-${account.name}.png`,
        fullPage: false,
      });
    });
  }
});
