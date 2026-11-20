import crypto from 'node:crypto';
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { initSalesTestDb, cleanupSalesTestDb, withSalesAdmin, seedShippedLine, type SalesTestEnv } from './fixtures/w4_s_db';
import {
  callCreateSalesOrder,
  callConfirmSalesOrder,
  callCreateReturn,
  callActReturn,
} from './fixtures/w4_s_api';

describe('W4 S-S: 반품 누적 수량 초과 차단 및 반품 라이프사이클 전이', () => {
  let env: SalesTestEnv;
  let orderId: string;
  let lineId: string;

  beforeAll(async () => {
    env = await initSalesTestDb('w4_s_ret');

    // 기본 수주 10개 생성 및 확정
    const orderRes = await callCreateSalesOrder({
      token: env.tokenA,
      companyId: env.seed.companyAId,
      branchId: env.seed.branchAId,
      body: {
        party_id: env.seed.partyId,
        lines: [{ item_id: env.seed.itemId, quantity: 10, unit_price: 15000 }],
      },
    });
    orderId = orderRes.body.order.id;
    lineId = orderRes.body.order.lines[0].id;

    await callConfirmSalesOrder(orderId, {
      token: env.tokenA,
      companyId: env.seed.companyAId,
      branchId: env.seed.branchAId,
      body: {},
    });
    await seedShippedLine(env, orderId, lineId, 10);
  });

  afterAll(async () => {
    await cleanupSalesTestDb(env);
  });

  const optA = () => ({
    token: env.tokenA,
    companyId: env.seed.companyAId,
    branchId: env.seed.branchAId,
  });

  it('수주 수량을 초과하는 반품 요청 시 400 거부', async () => {
    const excessiveRes = await callCreateReturn({
      ...optA(),
      body: {
        sales_order_id: orderId,
        lines: [{ sales_order_line_id: lineId, quantity: 11, reason: '과다 반품' }],
      },
    });
    expect(excessiveRes.status).toBe(400);
  });

  it('타 수주의 품목 행으로 반품 요청 시 400 거부', async () => {
    const otherOrderRes = await callCreateSalesOrder({
      ...optA(),
      body: {
        party_id: env.seed.partyId,
        lines: [{ item_id: env.seed.itemId, quantity: 5, unit_price: 10000 }],
      },
    });
    const otherLineId = otherOrderRes.body.order.lines[0].id;

    const mismatchRes = await callCreateReturn({
      ...optA(),
      body: {
        sales_order_id: orderId,
        lines: [{ sales_order_line_id: otherLineId, quantity: 2, reason: '행 불일치' }],
      },
    });
    expect(mismatchRes.status).toBe(400);
  });

  it('정상 분할 반품 (4개 반품 후 6개 반품 가능, 총 10개 도달 후 추가 반품 400)', async () => {
    // 1차 반품: 4개
    const ret1 = await callCreateReturn({
      ...optA(),
      body: {
        sales_order_id: orderId,
        lines: [{ sales_order_line_id: lineId, quantity: 4, reason: '1차 분할 반품' }],
      },
    });
    expect(ret1.status).toBe(201);

    // 2차 반품: 6개 (합계 10개, 허용)
    const ret2 = await callCreateReturn({
      ...optA(),
      body: {
        sales_order_id: orderId,
        lines: [{ sales_order_line_id: lineId, quantity: 6, reason: '2차 잔여 반품' }],
      },
    });
    expect(ret2.status).toBe(201);

    // 3차 반품: 1개 추가 시 누적 초과(11개)로 거부 (400)
    const ret3 = await callCreateReturn({
      ...optA(),
      body: {
        sales_order_id: orderId,
        lines: [{ sales_order_line_id: lineId, quantity: 1, reason: '초과 반품' }],
      },
    });
    expect(ret3.status).toBe(400);
  });

  it('반품 단계별 상태 전이 (REQUESTED -> APPROVED -> RECEIVED -> REFUNDED -> CLOSED)', async () => {
    // 새로운 수주 생성
    const newOrder = await callCreateSalesOrder({
      ...optA(),
      body: {
        party_id: env.seed.partyId,
        lines: [{ item_id: env.seed.itemId, quantity: 5, unit_price: 20000 }],
      },
    });
    const nOrderId = newOrder.body.order.id;
    const nLineId = newOrder.body.order.lines[0].id;
    await callConfirmSalesOrder(nOrderId, { ...optA(), body: {} });
    await seedShippedLine(env, nOrderId, nLineId, 5);

    const ret = await callCreateReturn({
      ...optA(),
      body: {
        sales_order_id: nOrderId,
        lines: [{ sales_order_line_id: nLineId, quantity: 2, reason: '단순 변심' }],
      },
    });
    const retId = ret.body.sales_return.id;

    // APPROVED
    const appRes = await callActReturn(retId, { ...optA(), body: { action: 'APPROVE' } });
    expect(appRes.status).toBe(200);
    expect(appRes.body.sales_return.status).toBe('APPROVED');

    // RECEIVED
    const recRes = await callActReturn(retId, { ...optA(), body: { action: 'RECEIVE' } });
    expect(recRes.status).toBe(200);
    expect(recRes.body.sales_return.status).toBe('RECEIVED');

    // REFUNDED
    const refRes = await callActReturn(retId, { ...optA(), body: { action: 'REFUND' } });
    expect(refRes.status).toBe(200);
    expect(refRes.body.sales_return.status).toBe('REFUNDED');

    // CLOSED
    const cloRes = await callActReturn(retId, { ...optA(), body: { action: 'CLOSE' } });
    expect(cloRes.status).toBe(200);
    expect(cloRes.body.sales_return.status).toBe('CLOSED');
  });

  const newConfirmedOrder = async (quantity: number) => {
    const res = await callCreateSalesOrder({
      ...optA(),
      body: { party_id: env.seed.partyId, lines: [{ item_id: env.seed.itemId, quantity, unit_price: 10000 }] },
    });
    const id = res.body.order.id as string;
    await callConfirmSalesOrder(id, { ...optA(), body: {} });
    return { id, lineId: res.body.order.lines[0].id as string };
  };
  const returnQty = (order: { id: string; lineId: string }, quantity: number) =>
    callCreateReturn({
      ...optA(),
      body: { sales_order_id: order.id, lines: [{ sales_order_line_id: order.lineId, quantity, reason: 'PGR143 시험' }] },
    });

  it('PGR143 출하 전 수주는 1개도 반품할 수 없다 (400 EXCESSIVE_RETURN_QUANTITY)', async () => {
    const order = await newConfirmedOrder(5);
    const res = await returnQty(order, 1);
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('EXCESSIVE_RETURN_QUANTITY');
  });

  it('PGR143 부분 출하분까지만 반품된다 (10개 중 3개 출하 → 3개 201, 1개 더 400)', async () => {
    const order = await newConfirmedOrder(10);
    await seedShippedLine(env, order.id, order.lineId, 3);
    expect((await returnQty(order, 3)).status).toBe(201);
    const over = await returnQty(order, 1);
    expect(over.status).toBe(400);
    expect(over.body.error.code).toBe('EXCESSIVE_RETURN_QUANTITY');
  });

  it('PGR143 취소된 출하는 기출하량에서 빠진다', async () => {
    const order = await newConfirmedOrder(4);
    const shipmentId = await seedShippedLine(env, order.id, order.lineId, 4);
    await withSalesAdmin(env, (c) => c.query(
      `UPDATE app.shipment SET cancelled_at = clock_timestamp(), cancelled_by = $2, cancel_reason = '시험 취소' WHERE id = $1`,
      [shipmentId, crypto.randomUUID()]
    ));
    const res = await returnQty(order, 1);
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('EXCESSIVE_RETURN_QUANTITY');
  });
});
