import crypto from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { POST as createShipment } from '../../src/app/api/v2/shipments/route';
import { POST as transition } from '../../src/app/api/v2/r/[resource]/[id]/transition/route';
import { closeLogistics, logisticsCounts, logisticsRequest, openLogistics, type LogisticsEnv } from './fixtures/w4_l_env';
import { seedShipment } from './fixtures/w4_l_seed';

describe('W4 기존 출하 원자성 HTTP+PG', () => {
  let env: LogisticsEnv;
  beforeAll(async () => { env = await openLogistics(); });
  afterAll(async () => { await closeLogistics(env); });

  it('두 행 합계 재고 부족은 출하·수불·전표·멱등·감사·신호를 모두 롤백한다', async () => {
    const seeded = await seedShipment(env);
    await env.admin.query('UPDATE app.stock_balance SET on_hand=4 WHERE item_id=$1', [env.seed.itemId]);
    const before = await logisticsCounts(env);
    const response = await createShipment(logisticsRequest(env, '/api/v2/shipments', seeded.legacyBody));
    expect(response.status).toBe(409);
    expect(await logisticsCounts(env)).toEqual(before);
    const balance = await env.admin.query('SELECT on_hand FROM app.stock_balance WHERE item_id=$1', [env.seed.itemId]);
    expect(balance.rows[0].on_hand).toBe('4.000000');
  });

  it('F 계정 부재는 이미 시도한 출하·수불까지 같은 트랜잭션에서 롤백한다', async () => {
    const seeded = await seedShipment(env);
    await env.admin.query(`UPDATE app.account SET cancelled_at=clock_timestamp(),cancelled_by=$2,
      cancel_reason='W4 전표 실패 주입' WHERE id=$1`, [env.seed.vatAccountId, env.seed.memberAId]);
    const before = await logisticsCounts(env);
    const balanceBefore = await env.admin.query('SELECT on_hand FROM app.stock_balance WHERE item_id=$1', [env.seed.itemId]);
    try {
      const response = await createShipment(logisticsRequest(env, '/api/v2/shipments', seeded.legacyBody));
      expect(response.status).toBe(409);
      expect((await response.json()).error.code).toBe('ACCOUNTS_CONFIG_ERROR');
      expect(await logisticsCounts(env)).toEqual(before);
      const balanceAfter = await env.admin.query('SELECT on_hand FROM app.stock_balance WHERE item_id=$1', [env.seed.itemId]);
      expect(balanceAfter.rows).toEqual(balanceBefore.rows);
    } finally {
      await env.admin.query('UPDATE app.account SET cancelled_at=NULL,cancelled_by=NULL,cancel_reason=NULL WHERE id=$1',
        [env.seed.vatAccountId]);
    }
  });

  it('계정이 있으면 출하·수불·전표가 함께 확정된다', async () => {
    const seeded = await seedShipment(env);
    const before = await logisticsCounts(env);
    const balanceBefore = await env.admin.query('SELECT on_hand FROM app.stock_balance WHERE item_id=$1', [env.seed.itemId]);
    const response = await createShipment(logisticsRequest(env, '/api/v2/shipments', seeded.legacyBody));
    expect(response.status).toBe(201);
    const result = await response.json();
    expect(result.shipment.status).toBe('SHIPPED');
    expect(result.journal_entry.status).toBe('POSTED');

    const after = await logisticsCounts(env);
    expect(after.shipments - before.shipments).toBe(1);
    expect(after.movements - before.movements).toBe(2);
    expect(after.journals - before.journals).toBe(1);

    const balanceAfter = await env.admin.query('SELECT on_hand FROM app.stock_balance WHERE item_id=$1', [env.seed.itemId]);
    expect(Number(balanceBefore.rows[0].on_hand) - Number(balanceAfter.rows[0].on_hand)).toBe(5);

    const shipment = await env.admin.query('SELECT status, document_no FROM app.shipment WHERE id=$1', [result.shipment.id]);
    expect(shipment.rows[0].status).toBe('SHIPPED');

    const journal = await env.admin.query(
      'SELECT status, source_type, source_id FROM app.journal_entry WHERE id=$1', [result.journal_entry.id]);
    expect(journal.rows[0].status).toBe('POSTED');
    expect(journal.rows[0].source_type).toBe('SHIPMENT');
    expect(journal.rows[0].source_id).toBe(result.shipment.id);

    const order = await env.admin.query('SELECT status FROM app.sales_order WHERE id=$1', [seeded.orderId]);
    expect(order.rows[0].status).toBe('FULFILLED');
  });

  it('같은 키 동시 요청은 같은 결과와 재고 1회 차감, 다른 본문은 409다', async () => {
    const seeded = await seedShipment(env);
    const body = { ...seeded.legacyBody, tracking_no: crypto.randomUUID() };
    const key = crypto.randomUUID();
    const before = await logisticsCounts(env);
    const balanceBefore = await env.admin.query('SELECT on_hand FROM app.stock_balance WHERE item_id=$1', [env.seed.itemId]);
    const responses = await Promise.all([0, 1].map(() => createShipment(
      logisticsRequest(env, '/api/v2/shipments', body, key))));
    expect(responses.map(response => response.status)).toEqual([201, 201]);
    const results = await Promise.all(responses.map(response => response.json()));
    expect(results[0]).toEqual(results[1]);
    const after = await logisticsCounts(env);
    expect(after.shipments - before.shipments).toBe(1);
    expect(after.movements - before.movements).toBe(2);
    expect(after.journals - before.journals).toBe(1);
    const balanceAfter = await env.admin.query('SELECT on_hand FROM app.stock_balance WHERE item_id=$1', [env.seed.itemId]);
    expect(Number(balanceBefore.rows[0].on_hand) - Number(balanceAfter.rows[0].on_hand)).toBe(5);
    const changed = await createShipment(logisticsRequest(env, '/api/v2/shipments',
      { ...body, tracking_no: crypto.randomUUID() }, key));
    expect(changed.status).toBe(409);
    expect(await logisticsCounts(env)).toEqual(after);
  });

  it('다른 키로 같은 수주를 동시 출고해도 업무 출하는 1건뿐이다', async () => {
    const seeded = await seedShipment(env);
    const body = { ...seeded.legacyBody, tracking_no: crypto.randomUUID() };
    const before = await logisticsCounts(env);
    const responses = await Promise.all([0, 1].map(() => createShipment(
      logisticsRequest(env, '/api/v2/shipments', body))));
    expect(responses.map(response => response.status).sort()).toEqual([201, 409]);
    const after = await logisticsCounts(env);
    expect(after.shipments - before.shipments).toBe(1);
    expect(after.journals - before.journals).toBe(1);
  });

  it('범용 자원 경로는 수불 없는 SHIPPED 전이를 허용하지 않는다', async () => {
    const before = await logisticsCounts(env);
    const response = await transition(logisticsRequest(env, '/api/v2/r/shipments/test/transition',
      { from: 'PICKED', to: 'SHIPPED' }), { params: Promise.resolve({ resource: 'shipments', id: crypto.randomUUID() }) });
    expect(response.status).toBe(405);
    expect(await logisticsCounts(env)).toEqual(before);
  });
});
