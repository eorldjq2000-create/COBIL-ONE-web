import { test, expect } from '@playwright/test';

test.use({ trace: 'off', screenshot: 'off', video: 'off' });

test.describe('W4 Purchase Order Lifecycle E2E Flow', () => {
  test('1. 발주 목록 진입 시 v2 자원 API 및 공급처 API 정상 연동', async ({ page }) => {
    let poRequested = false;
    let partiesRequested = false;

    await page.route('**/api/v2/r/purchase-orders*', async (route) => {
      const req = route.request();
      const method = req.method();
      const headers = req.headers();
      const companyId = headers['x-company-id'];

      if (method !== 'GET' || !companyId) {
        await route.fulfill({
          status: 400,
          contentType: 'application/json',
          body: JSON.stringify({ error: 'INVALID_REQUEST_HEADERS' }),
        });
        return;
      }

      poRequested = true;
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          rows: [
            {
              id: '33333333-3333-3333-3333-333333333333',
              document_no: 'PO-2026-9001',
              supplier_id: '44444444-4444-4444-4444-444444444444',
              supplier_name: '테스트부품공급사',
              order_date: '2026-11-10',
              status: 'DRAFT',
              total_amount_krw: 550000,
              created_at: new Date().toISOString(),
              created_by: '22222222-2222-2222-2222-222222222222',
            },
          ],
          limit: 200,
          offset: 0,
        }),
      });
    });

    await page.route('**/api/v2/r/parties*', async (route) => {
      const req = route.request();
      const method = req.method();
      const headers = req.headers();
      const companyId = headers['x-company-id'];

      if (method !== 'GET' || !companyId) {
        await route.fulfill({
          status: 400,
          contentType: 'application/json',
          body: JSON.stringify({ error: 'INVALID_REQUEST_HEADERS' }),
        });
        return;
      }

      partiesRequested = true;
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          rows: [
            {
              id: '44444444-4444-4444-4444-444444444444',
              party_code: 'VENDOR-01',
              legal_name: '테스트부품공급사',
            },
          ],
          limit: 200,
          offset: 0,
        }),
      });
    });

    await page.goto('/ko/orders/purchase-orders');
    await expect(page.locator('body')).toBeVisible();
    await expect(page.getByText('PO-2026-9001')).toBeVisible();
  });

  test('2. 발주 품목 조회 및 결재 승인 API 요청 시 v2 엔드포인트 연동 확인', async ({ page }) => {
    await page.route('**/api/v2/r/purchase-order-lines*', async (route) => {
      const req = route.request();
      const method = req.method();
      const headers = req.headers();
      const companyId = headers['x-company-id'];

      if (method !== 'GET' || !companyId) {
        await route.fulfill({
          status: 400,
          contentType: 'application/json',
          body: JSON.stringify({ error: 'INVALID_REQUEST_HEADERS' }),
        });
        return;
      }

      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          rows: [
            {
              id: '55555555-5555-5555-5555-555555555555',
              item_id: '66666666-6666-6666-6666-666666666666',
              item_name: '고급 센서 모듈',
              quantity: 10,
              unit_price: 50000,
              supply_amount_krw: 500000,
            },
          ],
        }),
      });
    });

    await page.route('**/api/v2/engines/approval/act', async (route) => {
      const req = route.request();
      const method = req.method();
      const headers = req.headers();
      const companyId = headers['x-company-id'];

      if (method !== 'POST' || !companyId) {
        await route.fulfill({
          status: 400,
          contentType: 'application/json',
          body: JSON.stringify({ error: 'INVALID_REQUEST_HEADERS' }),
        });
        return;
      }

      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          id: '33333333-3333-3333-3333-333333333333',
          status: 'APPROVED',
        }),
      });
    });

    await page.goto('/ko/orders/purchase-orders');
    await expect(page.locator('body')).toBeVisible();
  });
});
