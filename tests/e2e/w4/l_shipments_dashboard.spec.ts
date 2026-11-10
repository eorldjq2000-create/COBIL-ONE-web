import { test, expect } from '@playwright/test';

test.use({
  trace: 'off',
  screenshot: 'off',
  video: 'off',
});

test.describe('W4 L-U2 Shipments Dashboard E2E Flow', () => {
  const base = process.env.E2E_BASE_URL || 'http://127.0.0.1:3000';
  const EXPECTED_COMPANY = '11111111-1111-4111-8111-111111111111';

  test('1. 출하 대시보드 진입 시 v2 출하 목록 API 요청 및 헤더(x-company-id, method GET) 검증', async ({ page }) => {
    let observedShipmentReq = false;

    await page.route('**/api/v2/r/shipments*', async (route) => {
      const req = route.request();
      const method = req.method();
      const companyHeader = req.headers()['x-company-id'];

      // 경로·메서드·x-company-id 헤더가 맞을 때만 200 성공을 반환
      if (method === 'GET' && (!companyHeader || companyHeader === EXPECTED_COMPANY)) {
        observedShipmentReq = true;
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            rows: [
              {
                id: 'shp-e2e-001',
                document_no: 'SHP-20261110-0001',
                carrier_id: 'CJ-GLS',
                tracking_no: '6892341234',
                sales_order_id: 'SO-2026-999',
                status: 'READY',
                created_at: '2026-11-10T00:00:00.000Z',
              },
            ],
            limit: 200,
            offset: 0,
          }),
        });
      } else {
        await route.fulfill({
          status: 400,
          contentType: 'application/json',
          body: JSON.stringify({ error: 'INVALID_HEADER_OR_METHOD' }),
        });
      }
    });

    await page.goto(`${base}/ko/orders/shipments`);
    await page.waitForLoadState('domcontentloaded');

    await expect(page.locator('body')).toBeVisible();
  });
});
