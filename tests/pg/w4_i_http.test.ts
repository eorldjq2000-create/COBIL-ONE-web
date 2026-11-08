import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import crypto from 'node:crypto';
import { setupInventoryTestDb, teardownInventoryTestDb, InventoryTestFixture } from './fixtures/w4_i_db';
import { createTestToken, callStockReceipt, callSaveCountLines, callSubmitCount, callPostCountAdjustment } from './fixtures/w4_i_api';

describe('W4-I-S HTTP: 마스터·입고·수불·실사 통합 엔드포인트 검증', () => {
  let fix: InventoryTestFixture;
  let tokenA: string;
  let tokenB: string;

  beforeAll(async () => {
    fix = await setupInventoryTestDb('w4_i_http');
    tokenA = await createTestToken(fix.env.seed.userAId, { aal: 'aal2' });
    tokenB = await createTestToken(fix.userBId, { aal: 'aal2' });
  });

  afterAll(async () => {
    await teardownInventoryTestDb(fix);
  });

  it('발주 2행 입고: 두 번째 행 LOT 누락 시 전체 롤백 및 DML 0 불변 검증', async () => {
    const payload = {
      purchase_order_id: fix.poId,
      movement_date: '2026-11-09',
      lines: [
        {
          purchase_order_line_id: fix.poLine1Id,
          item_id: fix.itemPlainId,
          location_id: fix.locMainId,
          received_quantity: 10,
          accepted_quantity: 10,
          rejected_quantity: 0,
        },
        {
          purchase_order_line_id: fix.poLine2Id,
          item_id: fix.itemLotId, // LOT 관리 품목인데 lot_id/lot_no 누락
          location_id: fix.locMainId,
          received_quantity: 5,
          accepted_quantity: 5,
          rejected_quantity: 0,
        },
      ],
    };

    const res = await callStockReceipt({ token: tokenA, companyId: fix.env.seed.companyAId, body: payload });
    expect(res.status).toBe(400);

    // DML 0 검증: 롤백되어 어떠한 행도 DB에 잔류하지 않아야 함
    const grCount = await fix.client.query(`SELECT count(*)::int as c FROM app.goods_receipt WHERE company_id = $1`, [fix.env.seed.companyAId]);
    expect(grCount.rows[0].c).toBe(0);

    const smCount = await fix.client.query(`SELECT count(*)::int as c FROM app.stock_movement WHERE company_id = $1`, [fix.env.seed.companyAId]);
    expect(smCount.rows[0].c).toBe(0);
  });

  it('정상 입고 검수 및 멱등키 재전송/충돌 검증', async () => {
    const idemKey = `idem-receipt-${crypto.randomUUID()}`;
    const payload = {
      purchase_order_id: fix.poId,
      movement_date: '2026-11-09',
      lines: [
        {
          purchase_order_line_id: fix.poLine1Id,
          item_id: fix.itemPlainId,
          location_id: fix.locMainId,
          received_quantity: 10,
          accepted_quantity: 10,
          rejected_quantity: 0,
        },
        {
          purchase_order_line_id: fix.poLine2Id,
          item_id: fix.itemLotId,
          location_id: fix.locMainId,
          received_quantity: 5,
          accepted_quantity: 5,
          rejected_quantity: 0,
          lot_no: 'LOT-SUCCESS-01',
        },
      ],
    };

    const res1 = await callStockReceipt({ token: tokenA, companyId: fix.env.seed.companyAId, body: payload, idemKey });
    expect(res1.status).toBe(201);
    const body1 = await res1.json();
    expect(body1.result.status).toBe('ACCEPTED');
    expect(body1.result.lines).toHaveLength(2);

    // 동일 키 재전송: 멱등 성공 확인
    const resReplay = await callStockReceipt({ token: tokenA, companyId: fix.env.seed.companyAId, body: payload, idemKey });
    expect(resReplay.status).toBe(201);

    // 동일 키 다른 본문: 409 충돌
    const resConflict = await callStockReceipt({ token: tokenA, companyId: fix.env.seed.companyAId, body: { ...payload, movement_date: '2026-11-10' }, idemKey });
    expect(resConflict.status).toBe(409);
  });

  it('실사 행 저장 -> 상신 -> CFO 2차 승인 전 조정 거부 -> 승인 후 반영 검증', async () => {
    const countId = crypto.randomUUID();
    await fix.client.query(
      `INSERT INTO app.inventory_count (id, company_id, branch_id, document_no, warehouse_id, count_date, status)
       VALUES ($1, $2, $3, 'CNT-2026-001', $4, CURRENT_DATE, 'DRAFT')`,
      [countId, fix.env.seed.companyAId, fix.env.seed.branchAId, fix.warehouseId]
    );

    // 1. 실사 행 저장
    const saveRes = await callSaveCountLines(countId, {
      token: tokenA, companyId: fix.env.seed.companyAId,
      body: { lines: [{ item_id: fix.itemPlainId, location_id: fix.locMainId, counted_quantity: 15 }] },
    });
    expect(saveRes.status).toBe(200);

    // 2. 실사 상신
    const subRes = await callSubmitCount(countId, { token: tokenA, companyId: fix.env.seed.companyAId, body: {} });
    expect(subRes.status).toBe(200);

    // 3. CFO 승인 없이 재고 조정 게시 시도 -> 403 거부
    const rejectPostRes = await callPostCountAdjustment(countId, { token: tokenA, companyId: fix.env.seed.companyAId, body: {} });
    expect(rejectPostRes.status).toBe(403);

    // 4. CFO 승인 결재 인스턴스 생성 및 최종 반영
    const appId = crypto.randomUUID();
    const cfoMemberId = crypto.randomUUID();
    await fix.client.query(`INSERT INTO app.member (id, company_id, auth_user_id, display_name) VALUES ($1, $2, $3, 'CFO임원')`, [cfoMemberId, fix.env.seed.companyAId, crypto.randomUUID()]);
    const defId = crypto.randomUUID();
    await fix.client.query(`INSERT INTO app.approval_definition (id, company_id, code, version_no, document_type) VALUES ($1, $2, 'DEF-01', 1, 'inventory_count')`, [defId, fix.env.seed.companyAId]);
    await fix.client.query(`INSERT INTO app.approval_instance (id, company_id, definition_id, document_type, document_id, requester_id, organization_snapshot, condition_snapshot, status) VALUES ($1, $2, $3, 'inventory_count', $4, $5, '{}', '{}', 'APPROVED')`, [appId, fix.env.seed.companyAId, defId, countId, fix.env.seed.memberAId]);
    await fix.client.query(`INSERT INTO app.approval_action (id, company_id, approval_instance_id, actor_id, action, channel) VALUES ($1, $2, $3, $4, 'APPROVE', 'API')`, [crypto.randomUUID(), fix.env.seed.companyAId, appId, cfoMemberId]);

    const postRes = await callPostCountAdjustment(countId, { token: tokenA, companyId: fix.env.seed.companyAId, body: { approval_instance_id: appId } });
    expect(postRes.status).toBe(200);
    const postBody = await postRes.json();
    expect(postBody.post.status).toBe('POSTED');
    expect(postBody.post.adjustments_count).toBe(1);
  });

  it('타 테넌트 품목/위치 침범 차단 및 엄격한 Zod 스키마 검증', async () => {
    // 회사 B가 회사 A의 품목/위치로 입고 요청 시 404 차단
    const crossRes = await callStockReceipt({
      token: tokenB, companyId: fix.companyBId,
      body: { item_id: fix.itemPlainId, to_location_id: fix.locMainId, quantity: 10 },
    });
    expect(crossRes.status).toBe(404);

    // 0 수량 또는 음수 수량 검증 실패 400
    const zeroRes = await callStockReceipt({
      token: tokenA, companyId: fix.env.seed.companyAId,
      body: { item_id: fix.itemPlainId, to_location_id: fix.locMainId, quantity: 0 },
    });
    expect(zeroRes.status).toBe(400);
  });
});
