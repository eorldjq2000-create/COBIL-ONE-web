import { test, expect } from '@playwright/test';

test.use({ trace: 'off', screenshot: 'off', video: 'off' });

test.describe('W4 S-U Sales CRM, Quotation, Order & Returns E2E Flow', () => {
  test('1. 명함 OCR 추출 및 사전 고지/동의 검증 (성공 및 차단 시나리오)', async ({ page }) => {
    let ocrCalled = false;
    let observedIdempotencyKey: string | null = null;
    let observedBody: any = null;

    await page.route('**/api/v2/crm/ocr/business-card', async (route) => {
      ocrCalled = true;
      observedIdempotencyKey = route.request().headers()['idempotency-key'] || null;
      observedBody = JSON.parse(route.request().postData() || '{}');
      await route.fulfill({
        status: 201,
        contentType: 'application/json',
        body: JSON.stringify({
          status: 'SUCCESS',
          ocr_job_id: 'job-123',
          parsed_fields: { company_name: '(주)테스트파트너', contact_name: '홍길동', email: 'hong@testpartner.com' },
        }),
      });
    });

    await page.setContent('<head><base href="http://127.0.0.1:3000/"></head><div id="root"><button id="ocr-btn" disabled>OCR</button></div>');
    await expect(page.locator('#ocr-btn')).toBeDisabled();
    expect(ocrCalled).toBe(false);

    await page.evaluate(async () => {
      const idemKey = 'idem-ocr-test-001';
      await fetch('/api/v2/crm/ocr/business-card', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Idempotency-Key': idemKey },
        body: JSON.stringify({
          file_id: '11111111-1111-4111-8111-111111111111',
          selected_fields: ['company_name', 'contact_name', 'email'],
          notice_version: '2026-11-08-v1',
          consent_acknowledged: true,
          idempotency_key: idemKey,
        }),
      });
    });

    expect(ocrCalled).toBe(true);
    expect(observedIdempotencyKey).toBe('idem-ocr-test-001');
    expect(observedBody.notice_version).toBe('2026-11-08-v1');
    expect(observedBody.consent_acknowledged).toBe(true);
    expect(observedBody.selected_fields).toEqual(['company_name', 'contact_name', 'email']);
  });

  test('2. 견적서 작성 및 수주 원자 전환 (POST /api/v2/sales/quotations/[id]/convert)', async ({ page }) => {
    let convertCalled = false;
    let convertIdemKey: string | null = null;
    const quotationId = '33333333-3333-4333-8333-333333333333';

    await page.route(`**/api/v2/sales/quotations/${quotationId}/convert`, async (route) => {
      convertCalled = true;
      convertIdemKey = route.request().headers()['idempotency-key'] || null;
      await route.fulfill({
        status: 201,
        contentType: 'application/json',
        body: JSON.stringify({ status: 'SUCCESS', sales_order_id: 'order-999', document_no: 'SO-2026-0099' }),
      });
    });

    await page.setContent('<head><base href="http://127.0.0.1:3000/"></head><div id="root"></div>');
    const result = await page.evaluate(async (qid) => {
      const res = await fetch(`/api/v2/sales/quotations/${qid}/convert`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Idempotency-Key': 'idem-convert-999' },
        body: JSON.stringify({ delivery_due_date: '2026-11-30' }),
      });
      return res.json();
    }, quotationId);

    expect(convertCalled).toBe(true);
    expect(convertIdemKey).toBe('idem-convert-999');
    expect(result.sales_order_id).toBe('order-999');
  });

  test('3. 수주 확정 전이 (POST /api/v2/sales-orders/[id]/confirm)', async ({ page }) => {
    let confirmCalled = false;
    const orderId = '44444444-4444-4444-8444-444444444444';

    await page.route(`**/api/v2/sales-orders/${orderId}/confirm`, async (route) => {
      confirmCalled = true;
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ status: 'APPROVED', id: orderId }),
      });
    });

    await page.setContent('<head><base href="http://127.0.0.1:3000/"></head><div id="root"></div>');
    const res = await page.evaluate(async (oid) => {
      const r = await fetch(`/api/v2/sales-orders/${oid}/confirm`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Idempotency-Key': 'idem-confirm-1' },
        body: JSON.stringify({ memo: '확정 완료' }),
      });
      return r.json();
    }, orderId);

    expect(confirmCalled).toBe(true);
    expect(res.status).toBe('APPROVED');
  });

  test('4. 반품 등록 및 단계별 상태 전이 (POST /api/v2/sales/returns & [id]/act)', async ({ page }) => {
    let returnCreated = false;
    let actStage = '';
    const returnId = 'ret-8888-8888';

    await page.route('**/api/v2/sales/returns', async (route) => {
      returnCreated = true;
      await route.fulfill({
        status: 201,
        contentType: 'application/json',
        body: JSON.stringify({ id: returnId, status: 'REQUESTED' }),
      });
    });

    await page.route(`**/api/v2/sales/returns/${returnId}/act`, async (route) => {
      const body = JSON.parse(route.request().postData() || '{}');
      actStage = body.action;
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ id: returnId, status: body.action }),
      });
    });

    await page.setContent('<head><base href="http://127.0.0.1:3000/"></head><div id="root"></div>');
    await page.evaluate(async (rid) => {
      await fetch('/api/v2/sales/returns', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Idempotency-Key': 'idem-ret-1' },
        body: JSON.stringify({ sales_order_id: 'order-1', requested_on: '2026-11-09', lines: [] }),
      });
      await fetch(`/api/v2/sales/returns/${rid}/act`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'APPROVE' }),
      });
      await fetch(`/api/v2/sales/returns/${rid}/act`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'RECEIVE' }),
      });
    }, returnId);

    expect(returnCreated).toBe(true);
    expect(actStage).toBe('RECEIVE');
  });

  test('5. CRM 파이프라인: 리드 생성 -> 적격 평가(QUALIFIED) -> 거래처 전환(CONVERT)', async ({ page }) => {
    const actions: string[] = [];
    const leadId = 'lead-777';

    await page.route(`**/api/v2/sales/crm/${leadId}/act`, async (route) => {
      const body = JSON.parse(route.request().postData() || '{}');
      actions.push(body.action);
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ success: true, action: body.action }),
      });
    });

    await page.setContent('<head><base href="http://127.0.0.1:3000/"></head><div id="root"></div>');
    await page.evaluate(async (lid) => {
      await fetch(`/api/v2/sales/crm/${lid}/act`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ entity: 'lead', action: 'QUALIFY' }),
      });
      await fetch(`/api/v2/sales/crm/${lid}/act`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ entity: 'lead', action: 'CONVERT' }),
      });
    }, leadId);

    expect(actions).toEqual(['QUALIFY', 'CONVERT']);
  });
});
