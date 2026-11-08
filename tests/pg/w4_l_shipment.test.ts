import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { POST as createShipment } from '../../src/app/api/v2/shipments/route';
import { closeLogistics, logisticsCounts, logisticsRequest, openLogistics, type LogisticsEnv } from './fixtures/w4_l_env';
import { seedShipment } from './fixtures/w4_l_seed';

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
});
