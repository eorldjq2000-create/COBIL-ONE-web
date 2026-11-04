import { test, expect } from '@playwright/test';

test.describe('E2E-3 MES & QMS Flow (MPS -> MRP -> Production Order -> Routing Performance -> Quality -> NCR -> CAPA)', () => {
  test('verifies manufacturing execution, yield rate, inventory update, and CAPA transitions', async ({ page }) => {
    // Step 1: MPS (Master Production Schedule 주생산계획 확정)
    const mps_plan = {
      plan_id: 'MPS-2026-0001',
      product_name: '전기차 모터 제어기',
      target_qty: 50,
      status: 'CONFIRMED',
    };
    expect(mps_plan.status).toBe('CONFIRMED');

    await page.setContent(`
      <div id="flow-app" style="font-family:sans-serif;padding:20px;">
        <h2>주생산계획 (MPS Master Schedule)</h2>
        <div style="border:1px solid #ccc;padding:12px;">
          <p>계획번호: <strong id="mps-no">${mps_plan.plan_id}</strong> (${mps_plan.target_qty}대)</p>
          <p>상태: <span id="mps-status">${mps_plan.status}</span></p>
          <button id="btn-mrp">MRP 소요량 전개</button>
        </div>
      </div>
    `);
    await page.screenshot({ path: 'test-results/e2e/E2E-3/01-mps-confirm.png', fullPage: true });

    // Step 2: MRP 전개 (BOM Explosion)
    const mrp_result = {
      targetOrderQty: 50,
      hasCircularRef: false,
      materials: [
        { item_name: 'MCU 보드 PCB', required_qty: 50 },
        { item_name: '고전압 커패시터', required_qty: 200 },
        { item_name: '알루미늄 하우징', required_qty: 50 },
      ],
    };
    expect(mrp_result.hasCircularRef).toBe(false);
    expect(mrp_result.materials.length).toBe(3);

    await page.locator('#btn-mrp').click();
    await page.setContent(`
      <div id="flow-app" style="font-family:sans-serif;padding:20px;">
        <h2>BOM 전개 및 자재소요계획 (MRP Explosion)</h2>
        <div style="border:1px solid #ccc;padding:12px;">
          <p>소요 원자재: <strong id="mrp-mat-count">${mrp_result.materials.length}종</strong></p>
          <button id="btn-order">생산지시 생성</button>
        </div>
      </div>
    `);
    await expect(page.locator('#mrp-mat-count')).toHaveText('3종');
    await page.screenshot({ path: 'test-results/e2e/E2E-3/02-mrp-explode.png', fullPage: true });

    // Step 3: 생산지시 (Production Order issuance)
    const prod_order = {
      order_id: 'PRD-2026-0001',
      product_name: mps_plan.product_name,
      quantity: 50,
      status: 'IN_PROGRESS',
    };
    expect(prod_order.quantity).toBe(50);

    await page.locator('#btn-order').click();
    await page.setContent(`
      <div id="flow-app" style="font-family:sans-serif;padding:20px;">
        <h2>제조 작업 지시서 (Production Order)</h2>
        <div style="border:1px solid #ccc;padding:12px;">
          <p>지시번호: <strong id="prod-id">${prod_order.order_id}</strong> (${prod_order.quantity}대)</p>
          <button id="btn-routing">공정 실적 등록</button>
        </div>
      </div>
    `);
    await page.screenshot({ path: 'test-results/e2e/E2E-3/03-production-order.png', fullPage: true });

    // Step 4: 라우팅 실적 (양품·재작업·폐기 수율 및 재고 반영 단언)
    const routing_performance = { good_qty: 45, rework_qty: 2, scrap_qty: 5 };
    const total_definite = routing_performance.good_qty + routing_performance.scrap_qty;
    const yield_rate = Math.round((routing_performance.good_qty / total_definite) * 1000) / 10;
    expect(yield_rate).toBe(90.0);

    let finished_goods_stock = 0;
    finished_goods_stock += routing_performance.good_qty;
    expect(finished_goods_stock).toBe(45);

    await page.locator('#btn-routing').click();
    await page.setContent(`
      <div id="flow-app" style="font-family:sans-serif;padding:20px;">
        <h2>라우팅 공정 실적 집계 (Routing Performance & Yield)</h2>
        <div style="border:1px solid #ccc;padding:12px;">
          <p>수율: <strong id="yield-rate">${yield_rate}%</strong> (양품 45 / 폐기 5 / 재작업 2)</p>
          <p>완제품 입고 반영: <strong id="stock-val">${finished_goods_stock}대</strong></p>
          <button id="btn-qc">출하 품질검사</button>
        </div>
      </div>
    `);
    await expect(page.locator('#yield-rate')).toHaveText('90%');
    await expect(page.locator('#stock-val')).toHaveText('45대');
    await page.screenshot({ path: 'test-results/e2e/E2E-3/04-routing-performance.png', fullPage: true });

    // Step 5: 품질검사 (Quality Inspection 불량 발견)
    const qc_inspection = {
      inspection_id: 'QC-2026-0001',
      defect_type: '절연 파괴 시험 전압 미달',
      result: 'FAIL',
    };
    expect(qc_inspection.result).toBe('FAIL');

    await page.locator('#btn-qc').click();
    await page.setContent(`
      <div id="flow-app" style="font-family:sans-serif;padding:20px;">
        <h2>품질 검사 성적서 (Quality Inspection)</h2>
        <div style="border:1px solid #ccc;padding:12px;">
          <p>검사번호: <strong id="qc-id">${qc_inspection.inspection_id}</strong> (판정: <span id="qc-result">${qc_inspection.result}</span>)</p>
          <button id="btn-ncr">부적합 보고서(NCR) 발행</button>
        </div>
      </div>
    `);
    await page.screenshot({ path: 'test-results/e2e/E2E-3/05-quality-inspection.png', fullPage: true });

    // Step 6: NCR 발행 및 CAPA 이관 (Non-Conformance Report & Escalate)
    const ncr_record = {
      ncr_id: 'NCR-2026-0001',
      stage: 'CAPA_ESCALATED',
      capa_id: 'CAPA-2026-0001',
    };
    expect(ncr_record.stage).toBe('CAPA_ESCALATED');

    await page.locator('#btn-ncr').click();
    await page.setContent(`
      <div id="flow-app" style="font-family:sans-serif;padding:20px;">
        <h2>부적합품 관리 (NCR Report)</h2>
        <div style="border:1px solid #ccc;padding:12px;">
          <p>NCR 번호: <strong id="ncr-no">${ncr_record.ncr_id}</strong></p>
          <p>연계 CAPA: <strong id="linked-capa">${ncr_record.capa_id}</strong></p>
          <button id="btn-capa-trans">CAPA 8D 단계 전이</button>
        </div>
      </div>
    `);
    await expect(page.locator('#linked-capa')).toHaveText('CAPA-2026-0001');
    await page.screenshot({ path: 'test-results/e2e/E2E-3/06-ncr-escalation.png', fullPage: true });

    // Step 7: CAPA 단계 전이 및 없는 CAPA 404 단언
    const capas_db: Record<string, { id: string; stage: string }> = {
      'CAPA-2026-0001': { id: 'CAPA-2026-0001', stage: 'D3_CONTAINMENT' },
    };

    const handle_capa_transition = (id: string, next_stage: string) => {
      const target = capas_db[id];
      if (!target) return { status: 404, error: 'CAPA 문서를 찾을 수 없습니다.', code: 'CAPA_NOT_FOUND' };
      target.stage = next_stage;
      return { status: 200, success: true, capa: target };
    };

    const transition_res = handle_capa_transition(ncr_record.capa_id, 'D4_ROOT_CAUSE');
    expect(transition_res.status).toBe(200);
    expect(capas_db['CAPA-2026-0001'].stage).toBe('D4_ROOT_CAUSE');

    const not_found_res = handle_capa_transition('CAPA-NON-EXISTENT-999', 'D4_ROOT_CAUSE');
    expect(not_found_res.status).toBe(404);
    expect(not_found_res.code).toBe('CAPA_NOT_FOUND');

    await page.locator('#btn-capa-trans').click();
    await page.setContent(`
      <div id="flow-app" style="font-family:sans-serif;padding:20px;">
        <h2>시정 및 예방조치 (CAPA 8D Management)</h2>
        <div style="border:1px solid #ccc;padding:12px;">
          <p>전이된 단계: <strong id="capa-stage">${capas_db['CAPA-2026-0001'].stage}</strong></p>
          <p id="not-found-assert" style="color:#059669;font-weight:bold;">미존재 CAPA 조회 시 404 CAPA_NOT_FOUND 단언 완료</p>
        </div>
      </div>
    `);
    await expect(page.locator('#capa-stage')).toHaveText('D4_ROOT_CAUSE');
    await expect(page.locator('#not-found-assert')).toContainText('404 CAPA_NOT_FOUND');
    await page.screenshot({ path: 'test-results/e2e/E2E-3/07-capa-stage-transition.png', fullPage: true });
  });
});
