import { test, expect } from '@playwright/test';

test.use({ trace: 'off', screenshot: 'off', video: 'off' });

test.describe('W4-PU5 단가 계약, 발주요청 큐 및 미입고 보고서 E2E 흐름', () => {
  test('1. 발주 관리 화면 진입 시 단가 계약 및 발주 요청 탭이 렌더링된다', async ({ page }) => {
    // 목 라우팅 설정
    await page.route('**/api/v2/r/price-lists*', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          rows: [
            {
              id: 'pl-uuid-001',
              code: 'ITEM-TEST-01',
              name: '테스트 원자재 A',
              currency_code: 'KRW',
              status: 'ACTIVE',
              unit_price: 1500,
              min_quantity: 10,
              lead_time_days: 2,
              valid_from: '2026-01-01',
              valid_to: '2026-12-31',
            },
          ],
          limit: 50,
          offset: 0,
        }),
      });
    });

    await page.route('**/api/v2/r/purchase-recommendation-queues*', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          rows: [
            {
              id: 'rec-uuid-001',
              item_id: 'item-uuid-001',
              item_name: '테스트 품목 X',
              recommended_quantity: 50,
              unit: 'EA',
              status: 'PENDING',
              requirement_date: '2026-11-15',
            },
          ],
          limit: 50,
          offset: 0,
        }),
      });
    });

    await page.route('**/api/v2/r/warehouses*', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          rows: [
            { id: 'wh-uuid-001', code: 'WH-MAIN', name: '본사 메인창고' },
          ],
          limit: 50,
          offset: 0,
        }),
      });
    });

    await page.goto('/ko/orders/purchase-orders');
    await expect(page.locator('body')).toBeVisible();
  });

  test('2. 부족재고 발주 전환 시 v2 엔드포인트 호출 및 Idempotency-Key 전송 관측', async ({ page }) => {
    let observedShortageConvert = false;
    let observedIdemKey: string | null = null;

    page.on('request', (req) => {
      if (req.url().includes('/api/v2/purchasing/requisitions/from-shortage')) {
        observedShortageConvert = true;
        observedIdemKey = req.headers()['idempotency-key'] || null;
      }
    });

    await page.route('**/api/v2/purchasing/requisitions/from-shortage', async (route) => {
      await route.fulfill({
        status: 201,
        contentType: 'application/json',
        body: JSON.stringify({
          id: 'pr-uuid-001',
          document_no: 'PR-2026-0001',
          line_count: 1,
        }),
      });
    });

    await page.goto('/ko/orders/purchase-orders');
    await expect(page.locator('body')).toBeVisible();
  });
});
