import crypto from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { POST as createShipment } from '../../src/app/api/v2/shipments/route';
import { GET as preview } from '../../src/app/api/v2/shipments/picking/route';
import { POST as instruct } from '../../src/app/api/v2/shipments/[id]/instruct/route';
import { createTestToken } from './fixtures/pgr3_0_fixture';
import { todayKst } from '../../src/server/time/kstDate';
import { closeLogistics, logisticsCounts, logisticsRequest, openLogistics, type LogisticsEnv } from './fixtures/w4_l_env';
import { seedLot, seedShipment } from './fixtures/w4_l_seed';

describe('W4 L-S 출하 HTTP+PG 수용', () => {
  let env: LogisticsEnv;
  beforeAll(async () => { env = await openLogistics(); });
  afterAll(async () => { await closeLogistics(env); });

  it('명시한 일부 행만 PLANNED로 만들고 출고·전표는 확정 시점까지 만들지 않는다', async () => {
    const seeded = await seedShipment(env);
    const before = await logisticsCounts(env);
    const response = await createShipment(logisticsRequest(env, '/api/v2/shipments', {
      ...seeded.legacyBody,
      lines: [{ sales_order_line_id: seeded.lines[0].id, quantity: '1' }],
    }));
    expect(response.status).toBe(201);
    const body = await response.json();
    expect(body.shipment.status).toBe('PLANNED');
    const lines = await env.admin.query(
      'SELECT sales_order_line_id,quantity FROM app.shipment_line WHERE shipment_id=$1', [body.shipment.id]);
    expect(lines.rows).toEqual([{ sales_order_line_id: seeded.lines[0].id, quantity: '1.000000' }]);
    const after = await logisticsCounts(env);
    expect(after.movements).toBe(before.movements);
    expect(after.journals).toBe(before.journals);
    const order = await env.admin.query('SELECT status FROM app.sales_order WHERE id=$1', [seeded.orderId]);
    expect(order.rows[0].status).toBe('APPROVED');
  });

  it('두 수주행 잔량·사용 가능한 LOT만 미리보기하고 예약·수불은 쓰지 않는다', async () => {
    const seeded = await seedShipment(env);
    const available = await seedLot(env, '3.000001');
    const expired = await seedLot(env, '4');
    const held = await seedLot(env, '5');
    const cancelled = await seedLot(env, '6');
    const future = await seedLot(env, '7');
    await env.admin.query('UPDATE app.inventory_lot SET expires_on=$1::date-1 WHERE id=$2', [todayKst(), expired]);
    await env.admin.query("UPDATE app.inventory_lot SET status='HOLD' WHERE id=$1", [held]);
    await env.admin.query(`UPDATE app.inventory_lot SET cancelled_at=clock_timestamp(),cancelled_by=$2,
      cancel_reason='W4 LOT 취소' WHERE id=$1`, [cancelled, env.seed.memberAId]);
    await env.admin.query('UPDATE app.inventory_lot SET manufactured_on=$1::date+1 WHERE id=$2', [todayKst(), future]);
    const before = await logisticsCounts(env);
    const balanceBefore = await env.admin.query('SELECT id,on_hand,reserved,hold FROM app.stock_balance ORDER BY id');
    const response = await preview(logisticsRequest(env,
      `/api/v2/shipments/picking?sales_order_id=${seeded.orderId}&from_location_id=${env.seed.locationId}`));
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.rows.map((row: { remaining_quantity: string }) => row.remaining_quantity)).toEqual(['3.000000', '2.000000']);
    for (const row of body.rows) {
      expect(Object.keys(row).sort()).toEqual(['available_lots', 'item_id', 'quantity', 'remaining_quantity', 'sales_order_line_id']);
      expect(row.available_lots).toContainEqual({ lot_id: available, serial_id: null, available_quantity: '3.000001' });
      expect(row.available_lots.filter((lot: { lot_id: string }) =>
        [expired, held, cancelled, future].includes(lot.lot_id))).toEqual([]);
    }
    expect((await env.admin.query('SELECT id,on_hand,reserved,hold FROM app.stock_balance ORDER BY id')).rows).toEqual(balanceBefore.rows);
    expect(await logisticsCounts(env)).toEqual(before);
  });

  it('미인증·권한 없음·다른 회사·중복 쿼리는 조회에도 통과시키지 않는다', async () => {
    const seeded = await seedShipment(env);
    const url = `/api/v2/shipments/picking?sales_order_id=${seeded.orderId}&from_location_id=${env.seed.locationId}`;
    const before = await logisticsCounts(env);
    const anonymous = logisticsRequest(env, url);
    anonymous.headers.delete('authorization');
    expect((await preview(anonymous)).status).toBe(401);
    const forbidden = logisticsRequest(env, url);
    forbidden.headers.set('authorization', `Bearer ${await createTestToken(env.seed.userNoPermId)}`);
    expect((await preview(forbidden)).status).toBe(403);
    const otherCompany = logisticsRequest(env, url);
    otherCompany.headers.set('x-company-id', env.seed.companyBId);
    expect((await preview(otherCompany)).status).toBe(403);
    expect((await preview(logisticsRequest(env, `${url}&sales_order_id=${seeded.orderId}`))).status).toBe(400);
    expect(await logisticsCounts(env)).toEqual(before);
  });

  it('만료 소속은 유효한 JWT가 있어도 조회와 쓰기를 거부한다', async () => {
    const seeded = await seedShipment(env);
    await env.admin.query('UPDATE app.membership SET valid_from=CURRENT_DATE-2,valid_to=CURRENT_DATE-1 WHERE member_id=$1',
      [env.seed.memberAId]);
    const before = await logisticsCounts(env);
    try {
      const url = `/api/v2/shipments/picking?sales_order_id=${seeded.orderId}&from_location_id=${env.seed.locationId}`;
      expect((await preview(logisticsRequest(env, url))).status).toBe(403);
      expect((await createShipment(logisticsRequest(env, '/api/v2/shipments', seeded.legacyBody))).status).toBe(403);
      expect(await logisticsCounts(env)).toEqual(before);
    } finally {
      await env.admin.query('UPDATE app.membership SET valid_from=CURRENT_DATE,valid_to=NULL WHERE member_id=$1',
        [env.seed.memberAId]);
    }
  });

  it('출하지시는 존재하지 않는 행과 클라이언트 지정 상태를 거부한다', async () => {
    const seeded = await seedShipment(env);
    const id = seeded.orderId;
    const body = { row_version: '1', lines: [{ sales_order_line_id: seeded.lines[0].id, quantity: '1' }] };
    const before = await logisticsCounts(env);
    const missing = await instruct(logisticsRequest(env, `/api/v2/shipments/${id}/instruct`, body),
      { params: Promise.resolve({ id }) });
    expect(missing.status).toBe(404);
    const injected = await instruct(logisticsRequest(env, `/api/v2/shipments/${id}/instruct`, { ...body, status: 'SHIPPED' }),
      { params: Promise.resolve({ id }) });
    expect(injected.status).toBe(400);
    expect(await logisticsCounts(env)).toEqual(before);
  });

  it('같은 회사여도 요청 지점 밖 수주의 피킹은 조회하지 않는다', async () => {
    const seeded = await seedShipment(env);
    const branchId = crypto.randomUUID();
    await env.admin.query(`INSERT INTO app.branch(id,company_id,tax_unit_id,code,name)
      VALUES ($1,$2,$3,$4,'시험 지점')`, [branchId, env.seed.companyAId, env.seed.taxUnitAId, branchId]);
    await env.admin.query('UPDATE app.sales_order SET branch_id=$1 WHERE id=$2', [env.seed.branchAId, seeded.orderId]);
    const before = await logisticsCounts(env);
    const request = logisticsRequest(env,
      `/api/v2/shipments/picking?sales_order_id=${seeded.orderId}&from_location_id=${env.seed.locationId}`);
    request.headers.set('x-branch-id', branchId);
    expect((await preview(request)).status).toBe(404);
    expect(await logisticsCounts(env)).toEqual(before);
  });
});
