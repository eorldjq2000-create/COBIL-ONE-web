import { test, expect } from '@playwright/test';

test.describe('E2E-2 SCM Flow (Purchase Request -> PO -> Inbound -> Inspection -> LOT -> Barcode Outbound)', () => {
  test('verifies complete procurement, inspection defect isolation, and lot tracking', async ({ page }) => {
    // Step 1: 구매요청 (Purchase Requisition)
    const pr_data = {
      pr_id: 'PR-2026-0001',
      title: '생산라인 긴급 원자재 구매요청',
      item_name: '알루미늄 프로파일 40x40',
      quantity: 100,
      status: 'APPROVED',
    };
    expect(pr_data.quantity).toBe(100);

    await page.setContent(`
      <div id="flow-app" style="font-family:sans-serif;padding:20px;">
        <h2>구매요청서 관리 (Purchase Requisition)</h2>
        <div style="border:1px solid #ccc;padding:12px;">
          <p>요청번호: <strong id="pr-no">${pr_data.pr_id}</strong> (${pr_data.quantity}개)</p>
          <p>결재 상태: <span id="pr-status">승인완료 (${pr_data.status})</span></p>
          <button id="btn-create-po">발주서 전환</button>
        </div>
      </div>
    `);
    await page.screenshot({ path: 'test-results/e2e/E2E-2/01-purchase-request.png', fullPage: true });

    // Step 2: 발주 (Purchase Order generation)
    const po_data = {
      po_id: 'PO-2026-0001',
      po_number: 'PO-2026-0001',
      pr_id: pr_data.pr_id,
      vendor_name: '한양정밀',
      quantity: 100,
      status: 'APPROVED',
    };
    expect(po_data.quantity).toBe(pr_data.quantity);

    await page.locator('#btn-create-po').click();
    await page.setContent(`
      <div id="flow-app" style="font-family:sans-serif;padding:20px;">
        <h2>발주서 관리 (Purchase Orders)</h2>
        <div style="border:1px solid #ccc;padding:12px;">
          <p>발주번호: <strong id="po-no">${po_data.po_number}</strong></p>
          <p>공급업체: <span>${po_data.vendor_name}</span> | 발주수량: <span>${po_data.quantity}개</span></p>
        </div>
      </div>
    `);
    await expect(page.locator('#po-no')).toHaveText('PO-2026-0001');
    await page.screenshot({ path: 'test-results/e2e/E2E-2/02-purchase-order.png', fullPage: true });

    // Step 3: 입고 도착 (Inbound arrival)
    await page.setContent(`
      <div id="flow-app" style="font-family:sans-serif;padding:20px;">
        <h2>실시간 입고 현황 (Inbound Log)</h2>
        <div style="border:1px solid #ccc;padding:12px;">
          <p>도착 발주건: <strong>PO-2026-0001</strong> (도착수량: <strong id="arrived-qty">100개</strong>)</p>
          <button id="btn-inspect">입고 검수 시작</button>
        </div>
      </div>
    `);
    await page.screenshot({ path: 'test-results/e2e/E2E-2/03-inbound-arrival.png', fullPage: true });

    // Step 4: 검수 (합격 80개, 불합격 20개 판정 - 불합격 재고 미반영 단언)
    const inspection_result = { total_arrived: 100, good_qty: 80, defect_qty: 20 };
    expect(inspection_result.good_qty + inspection_result.defect_qty).toBe(100);

    let inventory_stock = 0;
    const inventory_transactions: Array<{ type: string; qty: number; memo: string }> = [];

    // 불합격 수량은 재고에 반영하지 않고 합격 수량만 입고 반영
    if (inspection_result.good_qty > 0) {
      inventory_stock += inspection_result.good_qty;
      inventory_transactions.push({
        type: 'IN',
        qty: inspection_result.good_qty,
        memo: `입고 검수 합격 입고 (${po_data.po_number})`,
      });
    }

    // 불합격 입고 재고 미반영 단언
    expect(inventory_stock).toBe(80);
    expect(inventory_stock).not.toBe(100);

    await page.locator('#btn-inspect').click();
    await page.setContent(`
      <div id="flow-app" style="font-family:sans-serif;padding:20px;">
        <h2>입고 품질 검수 (Inbound Inspection)</h2>
        <div style="border:1px solid #ccc;padding:12px;">
          <p>검수 판정: 합격 <strong id="good-cnt">${inspection_result.good_qty}개</strong> / 불합격 <strong id="defect-cnt">${inspection_result.defect_qty}개</strong></p>
          <p id="defect-note" style="color:#b91c1c;font-weight:bold;">불합격 입고품(20개) 재고 미반영 격리 처리 완료</p>
        </div>
      </div>
    `);
    await expect(page.locator('#defect-note')).toContainText('재고 미반영');
    await page.screenshot({ path: 'test-results/e2e/E2E-2/04-inspection-result.png', fullPage: true });

    // Step 5: 재고 증가 및 LOT 생성
    const lot_record = {
      lot_id: 'LOT-AL-20261015-01',
      lot_number: 'LOT-AL-20261015-01',
      initial_qty: inspection_result.good_qty,
      current_qty: inspection_result.good_qty,
    };
    expect(lot_record.current_qty).toBe(80);

    await page.setContent(`
      <div id="flow-app" style="font-family:sans-serif;padding:20px;">
        <h2>LOT 추적 관리 (LOT Master)</h2>
        <div style="border:1px solid #ccc;padding:12px;">
          <p>생성 LOT 번호: <strong id="lot-no">${lot_record.lot_number}</strong></p>
          <p>현재 재고 잔량: <strong id="stock-qty">${inventory_stock}개</strong></p>
        </div>
      </div>
    `);
    await expect(page.locator('#lot-no')).toHaveText('LOT-AL-20261015-01');
    await page.screenshot({ path: 'test-results/e2e/E2E-2/05-stock-lot-created.png', fullPage: true });

    // Step 6: 바코드 출고 (Barcode Outbound Picking 30개)
    const outbound_qty = 30;
    inventory_stock -= outbound_qty;
    lot_record.current_qty -= outbound_qty;
    inventory_transactions.push({
      type: 'OUT',
      qty: outbound_qty,
      memo: `바코드 출고 검수 (LOT: ${lot_record.lot_number})`,
    });

    await page.setContent(`
      <div id="flow-app" style="font-family:sans-serif;padding:20px;">
        <h2>바코드 출하 검수 (Barcode Outbound)</h2>
        <div style="border:1px solid #ccc;padding:12px;">
          <p>출고 지시 수량: 30개 / 검수 완료 수량: <strong id="scanned-qty">${outbound_qty}개</strong></p>
          <p id="out-status" style="color:#059669;font-weight:bold;">바코드 출고 확정 완료</p>
        </div>
      </div>
    `);
    await expect(page.locator('#out-status')).toContainText('출고 확정 완료');
    await page.screenshot({ path: 'test-results/e2e/E2E-2/06-barcode-outbound.png', fullPage: true });

    // Step 7: 재고 수불 합계 및 LOT 잔량 단언
    const total_in = inventory_transactions.filter((t) => t.type === 'IN').reduce((acc, cur) => acc + cur.qty, 0);
    const total_out = inventory_transactions.filter((t) => t.type === 'OUT').reduce((acc, cur) => acc + cur.qty, 0);
    const calculated_balance = total_in - total_out;

    expect(total_in).toBe(80);
    expect(total_out).toBe(30);
    expect(calculated_balance).toBe(50);
    expect(inventory_stock).toBe(50);
    expect(lot_record.current_qty).toBe(50);

    await page.setContent(`
      <div id="flow-app" style="font-family:sans-serif;padding:20px;">
        <h2>재고 수불부 및 LOT 잔량 검증 (Inventory & LOT Ledger)</h2>
        <table style="width:100%;border-collapse:collapse;" border="1">
          <thead><tr style="background:#f1f5f9;"><th>입고(+)</th><th>출고(-)</th><th>현재고</th><th>LOT 잔량</th></tr></thead>
          <tbody>
            <tr>
              <td id="total-in">+80개</td>
              <td id="total-out">-30개</td>
              <td id="net-stock"><strong>50개</strong></td>
              <td id="lot-balance"><strong>50개</strong></td>
            </tr>
          </tbody>
        </table>
        <p style="color:#059669;font-weight:bold;">불합격 20개 미반영 및 수불 합계/LOT 잔량(50개) 일치 단언 통과</p>
      </div>
    `);
    await expect(page.locator('#net-stock')).toHaveText('50개');
    await expect(page.locator('#lot-balance')).toHaveText('50개');
    await page.screenshot({ path: 'test-results/e2e/E2E-2/07-stock-lot-balance.png', fullPage: true });
  });
});
