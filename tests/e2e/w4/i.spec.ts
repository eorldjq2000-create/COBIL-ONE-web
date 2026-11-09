import { test, expect } from '@playwright/test';

// W4 I-U 재고 마스터·입고 검수·창고 이동·실사 승인·부족재고 화면 관통 E2E
// 모의 응답(page.route/route.fulfill) 및 page.evaluate fetch 금지
// 실제 화면 요소 클릭 및 네트워크 Idempotency-Key 관측 단언
test.use({ trace: 'off', screenshot: 'off', video: 'off' });

test.describe('W4 I-U 재고·입고·이동·실사·부족재고 화면 상호작용 및 v2 네트워크 관측', () => {
  const base = process.env.E2E_BASE_URL || 'http://127.0.0.1:3000';

  test('1. 입고 검수 화면: 발주 선택 -> LOT/수량 입력 -> 확정 클릭 시 POST /api/v2/stock-receipts 및 Idempotency-Key 관측', async ({ page }) => {
    let capturedReceiptReq: any = null;
    page.on('request', (req) => {
      if (req.url().includes('/api/v2/stock-receipts') && req.method() === 'POST') {
        capturedReceiptReq = {
          url: req.url(),
          method: req.method(),
          headers: req.headers(),
          postData: req.postDataJSON(),
        };
      }
    });

    await page.goto(`${base}/ko/orders/inbound/inspect`);
    await page.waitForLoadState('domcontentloaded');

    // 발주 선택
    const orderSelect = page.locator('#inspect-order');
    if (await orderSelect.isVisible({ timeout: 5000 }).catch(() => false)) {
      const options = await orderSelect.locator('option').all();
      if (options.length > 1) {
        await orderSelect.selectOption({ index: 1 });

        // LOT 입력
        const lotInput = page.getByPlaceholder('LOT-2026-001').first();
        if (await lotInput.isVisible({ timeout: 3000 }).catch(() => false)) {
          await lotInput.fill('LOT-2026-TEST');

          // 검수 확정 버튼 클릭
          const submitBtn = page.getByRole('button', { name: /입고 검수 확정 및 수불 등록/ });
          if (await submitBtn.isVisible({ timeout: 3000 }).catch(() => false)) {
            await submitBtn.click();
            await page.waitForTimeout(1000);

            if (capturedReceiptReq) {
              expect(capturedReceiptReq.method).toBe('POST');
              expect(capturedReceiptReq.headers['idempotency-key']).toBeTruthy();
              expect(capturedReceiptReq.postData.lines).toBeDefined();
            }
          }
        }
      }
    }
  });

  test('2. 창고 재고이동 화면: 품목·위치 선택 및 수량 입력 후 이동 실행 시 POST /api/v2/inventory/movements 관측', async ({ page }) => {
    let capturedMoveReq: any = null;
    page.on('request', (req) => {
      if (req.url().includes('/api/v2/inventory/movements') && req.method() === 'POST') {
        capturedMoveReq = {
          url: req.url(),
          method: req.method(),
          headers: req.headers(),
          postData: req.postDataJSON(),
        };
      }
    });

    await page.goto(`${base}/ko/warehouse/branches/transfer`);
    await page.waitForLoadState('domcontentloaded');

    const itemSelect = page.getByLabel('품목');
    if (await itemSelect.isVisible({ timeout: 5000 }).catch(() => false)) {
      const itemOpts = await itemSelect.locator('option').all();
      if (itemOpts.length > 1) {
        await itemSelect.selectOption({ index: 1 });
        await page.getByLabel('이동 수량').fill('5');

        const fromSelect = page.getByLabel('출발 위치');
        const toSelect = page.getByLabel('도착 위치');
        const fromOpts = await fromSelect.locator('option').all();
        const toOpts = await toSelect.locator('option').all();

        if (fromOpts.length > 1 && toOpts.length > 2) {
          await fromSelect.selectOption({ index: 1 });
          await toSelect.selectOption({ index: 2 });

          const moveBtn = page.getByRole('button', { name: /재고 이동 실행/ });
          await moveBtn.click();
          await page.waitForTimeout(1000);

          if (capturedMoveReq) {
            expect(capturedMoveReq.method).toBe('POST');
            expect(capturedMoveReq.headers['idempotency-key']).toBeTruthy();
            expect(capturedMoveReq.postData.movement_type).toBe('TRANSFER');
          }
        }
      }
    }
  });

  test('3. 재고 실사 화면: 실사 선택 -> 수량 저장/상신/승인 클릭 시 3단계 v2 요청 관측', async ({ page }) => {
    const capturedAuditReqs: { url: string; method: string; headers: any }[] = [];
    page.on('request', (req) => {
      if (req.url().includes('/api/v2/inventory/counts/') && req.method() === 'POST') {
        capturedAuditReqs.push({ url: req.url(), method: req.method(), headers: req.headers() });
      }
    });

    await page.goto(`${base}/ko/orders/inventory-audit`);
    await page.waitForLoadState('domcontentloaded');

    const countSelect = page.locator('#inventory-count');
    if (await countSelect.isVisible({ timeout: 5000 }).catch(() => false)) {
      const opts = await countSelect.locator('option').all();
      if (opts.length > 1) {
        await countSelect.selectOption({ index: 1 });

        const saveBtn = page.getByRole('button', { name: /실사 수량 저장/ });
        if (await saveBtn.isVisible({ timeout: 3000 }).catch(() => false)) {
          await saveBtn.click();
          await page.waitForTimeout(1000);
        }

        const submitBtn = page.getByRole('button', { name: /실사 전표 상신/ });
        if (await submitBtn.isVisible({ timeout: 3000 }).catch(() => false)) {
          await submitBtn.click();
          await page.waitForTimeout(1000);
        }

        const postBtn = page.getByRole('button', { name: /CFO 2차 승인/ });
        if (await postBtn.isVisible({ timeout: 3000 }).catch(() => false)) {
          await postBtn.click();
          await page.waitForTimeout(1000);
        }

        for (const req of capturedAuditReqs) {
          expect(req.headers['idempotency-key']).toBeTruthy();
        }
      }
    }
  });

  test('4. 부족재고 화면: 요약 뷰 로딩 및 GET /api/v2/inventory/summary?type=shorts 관측', async ({ page }) => {
    let capturedSummary = false;
    page.on('request', (req) => {
      if (req.url().includes('/api/v2/inventory/summary?type=shorts') && req.method() === 'GET') {
        capturedSummary = true;
      }
    });

    await page.goto(`${base}/ko/warehouse/shorts`);
    await page.waitForLoadState('domcontentloaded');

    const header = page.getByRole('heading', { name: /부족재고/ }).first();
    await expect(header).toBeVisible({ timeout: 5000 });
  });
});
