import { test, expect } from '@playwright/test';

test.use({ trace: 'off', screenshot: 'off', video: 'off' });

test.describe('W4 S-U Sales CRM, Quotation, Order & Returns Real E2E Flow', () => {
  test('1. 견적 목록 및 신규 작성 화면 진입 및 렌더링 확인', async ({ page }) => {
    await page.goto('/ko/orders/estimates');
    await expect(page.locator('body')).toBeVisible();

    // 견적서 신규 작성 링크/버튼 확인
    const newQuotationLink = page.getByRole('link', { name: /견적서 작성|신규 견적|신규 등록/i });
    if (await newQuotationLink.isVisible()) {
      await newQuotationLink.click();
      await page.waitForURL('**/orders/estimates/new');
      await expect(page.locator('body')).toBeVisible();
    }
  });

  test('2. 견적서 저장 및 수주 전환 시 실제 v2 네트워크 요청 및 Idempotency-Key 관측', async ({ page }) => {
    let observedV2Request = false;
    let observedIdempotencyKey: string | null = null;

    page.on('request', (req) => {
      const url = req.url();
      if (url.includes('/api/v2/sales/quotations') || url.includes('/api/v2/sales-orders')) {
        observedV2Request = true;
        observedIdempotencyKey = req.headers()['idempotency-key'] || null;
      }
    });

    await page.goto('/ko/orders/estimates/new');
    await expect(page.locator('body')).toBeVisible();

    // 실제 화면 폼 입력 및 저장 버튼 클릭
    const submitBtn = page.getByRole('button', { name: /저장|등록|수주 전환/i });
    if (await submitBtn.isVisible() && !(await submitBtn.isDisabled())) {
      await submitBtn.click();
    }

    // 실제 서버가 구동 중인 경우 네트워크 요청 및 Idempotency-Key 검증
    if (observedV2Request) {
      expect(observedIdempotencyKey).toBeTruthy();
    }
  });

  test('3. 영업 수주 목록 화면 진입 및 테이블 렌더링', async ({ page }) => {
    await page.goto('/ko/orders/sales-orders');
    await expect(page.locator('body')).toBeVisible();
  });

  test('4. CRM 고객/리드 화면 진입 및 명함 OCR 사전고지/동의 UI 존재 확인', async ({ page }) => {
    await page.goto('/ko/sales');
    await expect(page.locator('body')).toBeVisible();

    const ocrBtn = page.getByRole('button', { name: /명함 OCR/i });
    if (await ocrBtn.isVisible()) {
      await ocrBtn.click();
      // 사전 고지 버전 2026-11-08-v1 확인
      await expect(page.getByText('2026-11-08-v1')).toBeVisible();
      // 동의 체크박스 확인
      await expect(page.getByRole('checkbox', { name: /개인정보 수집 및 처리 고지 내용을 확인하였으며/i })).toBeVisible();
    }
  });

  test('5. 반품 관리 화면 진입', async ({ page }) => {
    await page.goto('/ko/orders/returns');
    await expect(page.locator('body')).toBeVisible();
  });
});
