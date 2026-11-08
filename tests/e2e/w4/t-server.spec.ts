import { test, expect } from '@playwright/test';

test.describe('W4 T-S Server Live HTTP & Auth Security Boundaries', () => {
  test.use({
    trace: 'off',
    video: 'off',
    screenshot: 'off',
  });

  test('enforces 401 on unauthenticated /api/v2 trade import endpoints', async ({ request }) => {
    const res = await request.post('/api/v2/trade/imports', {
      data: { supplier_id: '00000000-0000-0000-0000-000000000000' },
      headers: {
        'content-type': 'application/json',
      },
    });
    expect(res.status()).toBe(401);
  });

  test('enforces 401 on unauthenticated /api/v2 EDI receive endpoint', async ({ request }) => {
    const res = await request.post('/api/v2/edi/documents/receive', {
      data: {
        edi_partner_id: '00000000-0000-0000-0000-000000000000',
        direction: 'IN',
        message_type: 'ORDER',
        partner_message_id: 'TEST-001',
        schema_version: '1',
        raw_file_id: '00000000-0000-0000-0000-000000000000',
      },
      headers: {
        'content-type': 'application/json',
      },
    });
    expect(res.status()).toBe(401);
  });

  test('enforces 401 on unauthenticated generic EDI resources', async ({ request }) => {
    const res = await request.post('/api/v2/r/edi-partners', {
      data: { partner_code: 'TEST' },
      headers: {
        'content-type': 'application/json',
      },
    });
    expect(res.status()).toBe(401);
  });

  test('verifies login entrypoint is available and functional', async ({ page }) => {
    await page.goto('/ko/login');
    await expect(page).toHaveURL(/\/ko\/login/);
    await expect(page.locator('input[type="email"]')).toBeVisible();
    await expect(page.locator('button[type="submit"]')).toBeVisible();
  });
});
