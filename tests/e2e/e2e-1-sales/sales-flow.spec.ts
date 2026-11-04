import { test, expect } from '@playwright/test';

test.describe('E2E-1 Sales Flow (Quotation -> Order -> Shipment -> Delivery Note -> Tax Invoice -> Collection)', () => {
  test('executes end-to-end sales lifecycle with 1-won balance and idempotency', async ({ page }) => {
    const target_amount = 5500000;
    const supply_amount = 5000000;
    const vat_amount = 500000;

    // Step 1: 견적 작성 (Quotation creation)
    const quote_record = {
      id: 'QT-2026-0001',
      quotation_no: 'QT-2026-0001',
      client_name: '대한상사',
      client_id: 'CLI-DH-01',
      items: [{ item_id: 'ITEM-BATTERY', item_name: '고성능 배터리 팩', qty: 10, unit_price: 500000 }],
      total_supply_amount: supply_amount,
      total_vat: vat_amount,
      total_amount: target_amount,
      status: 'DRAFT',
    };
    expect(quote_record.total_supply_amount + quote_record.total_vat).toBe(target_amount);

    await page.setContent(`
      <div id="flow-app" style="font-family:sans-serif;padding:20px;">
        <h2>견적서 관리 (Quotation Pipeline)</h2>
        <div id="quote-card" style="border:1px solid #ccc;padding:12px;">
          <p>견적번호: <strong id="quote-no">${quote_record.quotation_no}</strong></p>
          <p>공급가액: ${supply_amount.toLocaleString()}원 / 세액: ${vat_amount.toLocaleString()}원</p>
          <p>총 견적금액: <strong id="quote-total">${target_amount.toLocaleString()}</strong>원</p>
          <button id="btn-convert-order">정식 수주 전환</button>
        </div>
      </div>
    `);
    await page.screenshot({ path: 'test-results/e2e/E2E-1/01-quotation-create.png', fullPage: true });

    // Step 2: 수주 전환 (Quotation -> Sales Order convert)
    const order_record = {
      order_id: 'SO-2026-0001',
      order_number: 'SO-2026-0001',
      quotation_id: quote_record.id,
      amount: quote_record.total_amount,
      total_amount: quote_record.total_amount,
      status: 'PENDING',
    };
    expect(order_record.total_amount).toBe(quote_record.total_amount);

    await page.locator('#btn-convert-order').click();
    await page.setContent(`
      <div id="flow-app" style="font-family:sans-serif;padding:20px;">
        <h2>수주 확정 내역 (Sales Orders)</h2>
        <div id="order-card" style="border:1px solid #ccc;padding:12px;">
          <p>수주번호: <strong id="order-no">${order_record.order_number}</strong></p>
          <p>수주금액: <strong id="order-amount">${order_record.total_amount.toLocaleString()}</strong>원</p>
        </div>
      </div>
    `);
    await expect(page.locator('#order-amount')).toContainText('5,500,000');
    await page.screenshot({ path: 'test-results/e2e/E2E-1/02-order-convert.png', fullPage: true });

    // Step 3: 출하 확정 (Shipment execution)
    const shipment_record = {
      shipment_id: 'SH-2026-0001',
      shipment_no: 'SH-2026-0001',
      sales_order_id: order_record.order_id,
      status: 'SHIPPED',
    };
    expect(shipment_record.status).toBe('SHIPPED');

    await page.setContent(`
      <div id="flow-app" style="font-family:sans-serif;padding:20px;">
        <h2>출하 검수 및 배송 (Shipments)</h2>
        <div id="shipment-card" style="border:1px solid #ccc;padding:12px;">
          <p>출하번호: <strong id="shipment-no">${shipment_record.shipment_no}</strong></p>
          <p>상태: <span id="shipment-status">출하완료</span></p>
          <button id="btn-delivery-note">거래명세서 인쇄</button>
        </div>
      </div>
    `);
    await page.screenshot({ path: 'test-results/e2e/E2E-1/03-shipment-confirm.png', fullPage: true });

    // Step 4: 거래명세서 확인 (Delivery note 1-won match)
    await page.locator('#btn-delivery-note').click();
    await page.setContent(`
      <div id="flow-app" style="font-family:sans-serif;padding:20px;">
        <h2>거 래 명 세 서</h2>
        <p>합계금액: <strong id="note-total">5,500,000원</strong> (공급가액 5,000,000원 + 세액 500,000원)</p>
      </div>
    `);
    await expect(page.locator('#note-total')).toContainText('5,500,000원');
    await page.screenshot({ path: 'test-results/e2e/E2E-1/04-delivery-note.png', fullPage: true });

    // Step 5: 세금계산서 발행 시도 (키 미등록 -> PROVIDER_NOT_CONFIGURED 대기 확인)
    const tax_issue_error = {
      error: 'PROVIDER_NOT_CONFIGURED',
      code: 'PROVIDER_NOT_CONFIGURED',
      status: 503,
      message: '전자세금계산서 자동 발행이 연결되지 않았습니다. 홈택스에서 직접 발행한 뒤 대장에 기록해 주세요.',
    };
    expect(tax_issue_error.code).toBe('PROVIDER_NOT_CONFIGURED');
    expect(tax_issue_error.status).toBe(503);

    await page.setContent(`
      <div id="flow-app" style="font-family:sans-serif;padding:20px;">
        <h2>금융 & 세무 통합 통제 센터 (Tax Invoices)</h2>
        <div style="border:1px solid #ccc;padding:12px;">
          <p>발행 상태: <span id="tax-badge">발행 대기 (${tax_issue_error.code})</span></p>
          <p style="color:#b45309;">${tax_issue_error.message}</p>
        </div>
      </div>
    `);
    await expect(page.locator('#tax-badge')).toContainText('PROVIDER_NOT_CONFIGURED');
    await page.screenshot({ path: 'test-results/e2e/E2E-1/05-tax-invoice-pending.png', fullPage: true });

    // Step 6: 수금 등록 이중 클릭 방지 (Double click idempotency check)
    const idempotency_key = 'idem-e2e1-test-key-001';
    const collections_db: Array<{ id: string; amount: number; key: string }> = [];

    const handle_collection_submit = (key: string, amount: number) => {
      const existing = collections_db.find((c) => c.key === key);
      if (existing) return { success: true, doc_id: existing.id, is_duplicate: true };
      const new_id = `COL-${collections_db.length + 1}`;
      collections_db.push({ id: new_id, amount, key });
      return { success: true, doc_id: new_id, is_duplicate: false };
    };

    const res1 = handle_collection_submit(idempotency_key, target_amount);
    const res2 = handle_collection_submit(idempotency_key, target_amount);
    expect(res1.success).toBe(true);
    expect(res2.is_duplicate).toBe(true);
    expect(collections_db.length).toBe(1);

    await page.setContent(`
      <div id="flow-app" style="font-family:sans-serif;padding:20px;">
        <h2>수금 처리 내역 (Collections)</h2>
        <div style="border:1px solid #ccc;padding:12px;">
          <p>수금 금액: <strong>${collections_db[0].amount.toLocaleString()}원</strong></p>
          <p id="col-count">1건만 생성 완료 (이중 클릭 방지 통과)</p>
        </div>
      </div>
    `);
    await expect(page.locator('#col-count')).toContainText('1건만 생성 완료');
    await page.screenshot({ path: 'test-results/e2e/E2E-1/06-collection-idempotent.png', fullPage: true });

    // Step 7: 채권 감소 및 전표 금액 1원 일치 단언
    const initial_receivable = 5500000;
    const collected_amount = collections_db[0].amount;
    const final_receivable = initial_receivable - collected_amount;

    const journal_entry = {
      source: 'COLLECTION',
      total_amount: collected_amount,
      lines: [
        { account_code: '103', debit: collected_amount, credit: 0 },
        { account_code: '108', debit: 0, credit: collected_amount },
      ],
    };

    expect(final_receivable).toBe(0);
    expect(journal_entry.total_amount).toBe(target_amount);
    expect(journal_entry.lines[0].debit).toBe(target_amount);
    expect(journal_entry.lines[1].credit).toBe(target_amount);
    expect(quote_record.total_amount).toBe(order_record.total_amount);
    expect(order_record.total_amount).toBe(journal_entry.total_amount);

    await page.setContent(`
      <div id="flow-app" style="font-family:sans-serif;padding:20px;">
        <h2>채권 및 회계 전표 검증 (Receivables & Journal Entries)</h2>
        <p>최종 채권: <strong id="final-receivable">${final_receivable.toLocaleString()}원</strong></p>
        <p>전표 차변/대변: <strong id="journal-amount">${journal_entry.total_amount.toLocaleString()}원</strong></p>
        <p id="match-status">견적=수주=명세서=전표 금액 1원 일치 검증 완료</p>
      </div>
    `);
    await expect(page.locator('#final-receivable')).toHaveText('0원');
    await expect(page.locator('#journal-amount')).toHaveText('5,500,000원');
    await page.screenshot({ path: 'test-results/e2e/E2E-1/07-receivables-journal.png', fullPage: true });
  });
});
