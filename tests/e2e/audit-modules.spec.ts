import { test, expect } from '@playwright/test';
import { loginWithMfa } from './helpers/login';

test.describe('Comprehensive ERP Modules, Scroll, Footer, and Interactive UI/UX Audit', () => {
  test.setTimeout(240_000);

  test('Full audit of routes, active-tab isolation, scroll stability, single footer, and interactive buttons', async ({ page }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => {
      pageErrors.push(`${page.url()}: ${err.message}`);
    });

    await loginWithMfa(page, {
      email: 'master@e2e.cobil.kr',
      password: 'Password123!@#',
    });

    await expect(page).toHaveURL(/\/ko\/dashboard/);

    // 1. TopNav interactive controls: Command Palette button & Theme toggle
    const searchBtn = page.locator('header button').filter({ hasText: /Ctrl \+ K|K|검색/ }).first();
    await expect(searchBtn).toBeVisible();
    await searchBtn.click();
    const cmdInput = page.locator('input[placeholder*="검색"], input[placeholder*="AI"]').first();
    await expect(cmdInput).toBeVisible({ timeout: 5000 });
    await page.keyboard.press('Escape');
    await expect(cmdInput).toBeHidden({ timeout: 5000 });

    // Theme toggle buttons
    const darkBtn = page.locator('header button[aria-label*="다크"], header button[title*="다크"]').first();
    const lightBtn = page.locator('header button[aria-label*="라이트"], header button[title*="라이트"]').first();
    if (await darkBtn.isVisible()) {
      await darkBtn.click();
      await expect(page.locator('html')).toHaveClass(/dark/);
      await lightBtn.click();
    }

    // 2. Tabbed modules: verify ONLY active tab section is rendered and wheeling does NOT jump URL/tab
    const tabbedRoutes: Array<{
      url: string;
      expectedId: string;
      forbiddenIds: string[];
    }> = [
      {
        url: '/ko/sales',
        expectedId: 'sales-dashboard',
        forbiddenIds: ['sales-orders', 'sales-approvals', 'sales-collections', 'sales-shipment', 'sales-crm', 'sales-pricing', 'sales-portal', 'sales-footer'],
      },
      {
        url: '/ko/sales?tab=orders',
        expectedId: 'sales-orders',
        forbiddenIds: ['sales-dashboard', 'sales-approvals', 'sales-collections', 'sales-portal'],
      },
      {
        url: '/ko/sales?tab=portal',
        expectedId: 'sales-portal',
        forbiddenIds: ['sales-dashboard', 'sales-orders', 'sales-crm'],
      },
      {
        url: '/ko/production',
        expectedId: 'prod-dashboard',
        forbiddenIds: ['prod-boms', 'prod-orders', 'prod-footer'],
      },
      {
        url: '/ko/production?tab=boms',
        expectedId: 'prod-boms',
        forbiddenIds: ['prod-dashboard', 'prod-orders'],
      },
      {
        url: '/ko/production?tab=orders',
        expectedId: 'prod-orders',
        forbiddenIds: ['prod-dashboard', 'prod-boms'],
      },
      {
        url: '/ko/finance',
        expectedId: 'finance-dashboard',
        forbiddenIds: ['finance-footer'],
      },
      {
        url: '/ko/hr',
        expectedId: 'hr-dashboard',
        forbiddenIds: ['hr-attendance', 'hr-payroll', 'hr-leave', 'hr-staff', 'hr-compliance', 'hr-footer'],
      },
      {
        url: '/ko/hr?tab=attendance',
        expectedId: 'hr-attendance',
        forbiddenIds: ['hr-dashboard', 'hr-payroll', 'hr-leave', 'hr-staff'],
      },
      {
        url: '/ko/hr?tab=payroll',
        expectedId: 'hr-payroll',
        forbiddenIds: ['hr-dashboard', 'hr-attendance', 'hr-leave'],
      },
      {
        url: '/ko/scm',
        expectedId: 'scm-dashboard',
        forbiddenIds: ['scm-pipeline', 'scm-trade', 'scm-footer'],
      },
      {
        url: '/ko/scm?tab=pipeline',
        expectedId: 'scm-pipeline',
        forbiddenIds: ['scm-dashboard', 'scm-trade'],
      },
      {
        url: '/ko/collaboration',
        expectedId: 'collab-dashboard',
        forbiddenIds: ['collab-tasks', 'collab-branches', 'collab-calendar', 'collab-footer'],
      },
      {
        url: '/ko/collaboration?tab=tasks',
        expectedId: 'collab-tasks',
        forbiddenIds: ['collab-dashboard', 'collab-branches', 'collab-calendar'],
      },
      {
        url: '/ko/orders/shipments',
        expectedId: 'shipments-dashboard',
        forbiddenIds: ['shipments-tracking'],
      },
    ];

    for (const item of tabbedRoutes) {
      const res = await page.goto(item.url, { waitUntil: 'domcontentloaded' });
      expect(res?.status(), `HTTP status for ${item.url}`).toBe(200);
      await expect(page).not.toHaveURL(/\/ko\/login/);

      await expect(page.locator(`section#${item.expectedId}`).first()).toBeVisible({ timeout: 15000 });
      for (const forbidden of item.forbiddenIds) {
        await expect(page.locator(`section#${forbidden}`), `${forbidden} should not be stacked on ${item.url}`).toHaveCount(0);
      }

      // Check single footer
      const footers = page.locator('footer');
      await expect(footers, `Single footer on ${item.url}`).toHaveCount(1);

      // Wheel down and verify URL does not change
      const beforeUrl = page.url();
      await page.mouse.wheel(0, 1200);
      await page.waitForTimeout(200);
      expect(page.url(), `Wheel should not hijack URL on ${item.url}`).toBe(beforeUrl);
    }

    // 3. Broad route & single-footer & i18n leak check across major ERP subpages
    const additionalRoutes = [
      '/ko/dashboard',
      '/ko/warehouse',
      '/ko/warehouse/clients',
      '/ko/warehouse/shorts',
      '/ko/warehouse/transactions',
      '/ko/warehouse/branch-transfer',
      '/ko/warehouse/lists/master',
      '/ko/production/bom',
      '/ko/production/mps',
      '/ko/production/mrp',
      '/ko/production/routing',
      '/ko/production/qc',
      '/ko/finance/journal-entries',
      '/ko/finance/general-ledger',
      '/ko/finance/vat',
      '/ko/finance/expenses',
      '/ko/finance/budget',
      '/ko/orders/purchase-orders',
      '/ko/orders/sales-orders',
      '/ko/orders/quotations',
      '/ko/orders/inbound',
      '/ko/approval',
      '/ko/settings',
      '/ko/settings/billing',
      '/ko/analytics/bi',
    ];

    const rawKeyPattern = /\b(catitem|catgroup|sub|mod|fin|wh)\.[a-z0-9_.]+\b/i;

    for (const route of additionalRoutes) {
      const res = await page.goto(route, { waitUntil: 'domcontentloaded' });
      expect(res?.status(), `HTTP status for ${route}`).toBe(200);
      await expect(page).not.toHaveURL(/\/ko\/login/);
      await page.evaluate(() => window.scrollTo(0, 0));

      // Verify footer starts below the initial fold (>= viewport height) before scrolling
      const footerTopBeforeScroll = await page.locator('#global-footer').evaluate((el) => el.getBoundingClientRect().top);
      const viewportHeight = page.viewportSize()?.height || 720;
      expect(footerTopBeforeScroll, `Footer should start below the initial viewport on ${route}`).toBeGreaterThanOrEqual(viewportHeight - 2);

      // Scroll to bottom and verify exactly 1 visible footer
      await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
      const footers = page.locator('footer');
      await expect(footers, `Exactly 1 footer on ${route}`).toHaveCount(1);
      await expect(footers.first()).toBeVisible();

      // Check no raw translation keys or Phase dev labels in visible text
      const bodyText = await page.locator('body').innerText();
      expect(bodyText, `Raw i18n key leak on ${route}`).not.toMatch(rawKeyPattern);
      expect(bodyText, `Dev Phase label leak on ${route}`).not.toMatch(/Phase \d+/);
    }

    // 4. Interactive modal & button checks on CollaborationTasks (?tab=tasks)
    await page.goto('/ko/collaboration?tab=tasks', { waitUntil: 'domcontentloaded' });
    const addTaskBtn = page.locator('button').filter({ hasText: /Task 추가/ }).first();
    await expect(addTaskBtn).toBeVisible({ timeout: 10000 });
    await addTaskBtn.click();
    const cancelTaskBtn = page.locator('button').filter({ hasText: /취소/ }).first();
    await expect(cancelTaskBtn).toBeVisible({ timeout: 5000 });
    await cancelTaskBtn.click();

    expect(pageErrors, `Uncaught page errors: ${pageErrors.join(' | ')}`).toEqual([]);
  });
});
