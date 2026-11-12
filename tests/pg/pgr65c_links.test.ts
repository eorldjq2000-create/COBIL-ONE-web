import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import crypto from 'node:crypto';
import { openLogistics, closeLogistics, logisticsRequest, logisticsCounts, type LogisticsEnv } from './fixtures/w4_l_env';
import { seedShipment } from './fixtures/w4_l_seed';
import { setW4, setAccessMode } from './fixtures/pgr65c_env';
import { POST as shipOrder } from '@/app/api/v2/shipments/route';
import { POST as instruct } from '@/app/api/v2/shipments/[id]/instruct/route';
import { POST as confirm } from '@/app/api/v2/shipments/[id]/confirm/route';
import { GET as pickingGET } from '@/app/api/v2/shipments/picking/route';

describe('PGR65C-MODLINK: links (tests/pg/pgr65c_links.test.ts)', () => {
  let env: LogisticsEnv;
  const shipReq = (s: any, extra?: any) =>
    logisticsRequest(env, '/api/v2/shipments', { ...s.legacyBody, tracking_no: crypto.randomUUID(), ...extra });

  beforeAll(async () => { env = await openLogistics(); });
  afterAll(async () => {
    if (env) {
      await setW4(env.admin, env.seed.companyAId, ['S', 'P', 'U', 'F'], true);
      await setAccessMode(env.admin, env.seed.companyAId, ['S', 'P', 'U', 'F'], 'ON');
      await closeLogistics(env);
    }
  });

  it('T3-1: F disabled -> full shipment succeeds, journal entry skipped, skippedLinks [L2]', async () => {
    const seeded = await seedShipment(env);
    await setW4(env.admin, env.seed.companyAId, ['F'], false);
    const before = await logisticsCounts(env);

    const res = await shipOrder(shipReq(seeded));
    expect(res.status).toBe(201);
    const body = await res.json();
    expect(body.shipment.status).toBe('SHIPPED');
    expect(body.journal_entry).toBeNull();
    expect(body.skippedLinks).toEqual(['L2']);

    const jCount = (await env.admin.query("SELECT count(*)::int AS c FROM app.journal_entry WHERE source_type='SHIPMENT' AND source_id=$1", [body.shipment.id])).rows[0].c;
    expect(jCount).toBe(0);

    const after = await logisticsCounts(env);
    expect(after.movements - before.movements).toBe(2);

    const orderRes = await env.admin.query('SELECT status FROM app.sales_order WHERE id=$1', [seeded.orderId]);
    expect(orderRes.rows[0].status).toBe('FULFILLED');
  });

  it('T3-1b: F enabled with READ_ONLY -> full shipment behaves like T3-1', async () => {
    await setW4(env.admin, env.seed.companyAId, ['F'], true);
    await setAccessMode(env.admin, env.seed.companyAId, ['F'], 'READ_ONLY');
    const seeded = await seedShipment(env);

    const res = await shipOrder(shipReq(seeded));
    expect(res.status).toBe(201);
    const body = await res.json();
    expect(body.shipment.status).toBe('SHIPPED');
    expect(body.journal_entry).toBeNull();
    expect(body.skippedLinks).toEqual(['L2']);

    const jCount = (await env.admin.query("SELECT count(*)::int AS c FROM app.journal_entry WHERE source_type='SHIPMENT' AND source_id=$1", [body.shipment.id])).rows[0].c;
    expect(jCount).toBe(0);
  });

  it('T3-1c: F disabled -> partial shipment confirm skips journal, skippedLinks [L2]', async () => {
    await setAccessMode(env.admin, env.seed.companyAId, ['F'], 'ON');
    await setW4(env.admin, env.seed.companyAId, ['F'], false);
    const seeded = await seedShipment(env);

    const createRes = await shipOrder(shipReq(seeded, { lines: [{ sales_order_line_id: seeded.lines[0].id, quantity: '1' }] }));
    expect(createRes.status).toBe(201);
    const id = (await createRes.json()).shipment.id;

    const instRes = await instruct(logisticsRequest(env, `/api/v2/shipments/${id}/instruct`, {
      row_version: '1', lines: [{ sales_order_line_id: seeded.lines[0].id, quantity: '1' }],
    }), { params: Promise.resolve({ id }) });
    expect(instRes.status).toBe(200);

    const confRes = await confirm(logisticsRequest(env, `/api/v2/shipments/${id}/confirm`, {
      row_version: '2', lines: [{ sales_order_line_id: seeded.lines[0].id, quantity: '1' }],
    }), { params: Promise.resolve({ id }) });
    expect(confRes.status).toBe(200);
    const confBody = await confRes.json();
    expect(confBody.shipment.status).toBe('SHIPPED');
    expect(confBody.skippedLinks).toEqual(['L2']);

    const jCount = (await env.admin.query("SELECT count(*)::int AS c FROM app.journal_entry WHERE source_type='SHIPMENT' AND source_id=$1", [id])).rows[0].c;
    expect(jCount).toBe(0);

    const orderRes = await env.admin.query('SELECT status FROM app.sales_order WHERE id=$1', [seeded.orderId]);
    expect(orderRes.rows[0].status).toBe('PARTIALLY_FULFILLED');
  });

  it('T3-2: all enabled -> full shipment creates journal entry', async () => {
    await setW4(env.admin, env.seed.companyAId, ['F'], true);
    await setAccessMode(env.admin, env.seed.companyAId, ['F'], 'ON');
    const seeded = await seedShipment(env);

    const res = await shipOrder(shipReq(seeded));
    expect(res.status).toBe(201);
    const body = await res.json();
    expect(body.journal_entry?.status).toBe('POSTED');
    expect(body).not.toHaveProperty('skippedLinks');

    const jCount = (await env.admin.query("SELECT count(*)::int AS c FROM app.journal_entry WHERE source_type='SHIPMENT' AND source_id=$1", [body.shipment.id])).rows[0].c;
    expect(jCount).toBe(1);
  });

  it('L1-a: S,P,U disabled -> full shipment returns 409 LINK_DISABLED', async () => {
    const seeded = await seedShipment(env);
    await setW4(env.admin, env.seed.companyAId, ['S', 'P', 'U'], false);
    const before = await logisticsCounts(env);

    const res = await shipOrder(shipReq(seeded));
    expect(res.status).toBe(409);
    expect((await res.json()).error.code).toBe('LINK_DISABLED');

    const after = await logisticsCounts(env);
    expect(after.shipments).toBe(before.shipments);
    expect(after.lines).toBe(before.lines);
    expect(after.movements).toBe(before.movements);
    expect(after.journals).toBe(before.journals);

    const orderRes = await env.admin.query('SELECT status FROM app.sales_order WHERE id=$1', [seeded.orderId]);
    expect(orderRes.rows[0].status).toBe('APPROVED');

    // L1-b: 같은 상태, 부분 출하 POST (lines 1행)
    const partRes = await shipOrder(shipReq(seeded, { lines: [{ sales_order_line_id: seeded.lines[0].id, quantity: '1' }] }));
    expect(partRes.status).toBe(409);
    expect((await partRes.json()).error.code).toBe('LINK_DISABLED');
    const afterPart = await logisticsCounts(env);
    expect(afterPart.shipments).toBe(before.shipments);

    // L1-c: 같은 상태, GET picking preview
    const pickRes = await pickingGET(logisticsRequest(
      env, `/api/v2/shipments/picking?sales_order_id=${seeded.orderId}&from_location_id=${env.seed.locationId}`
    ));
    expect(pickRes.status).toBe(409);
    expect((await pickRes.json()).error.code).toBe('LINK_DISABLED');
  });

  it('L1-d: PLANNED created with all on -> S,P,U disabled -> instruct and confirm succeed', async () => {
    await setW4(env.admin, env.seed.companyAId, ['S', 'P', 'U'], true);
    const seeded = await seedShipment(env);

    const createRes = await shipOrder(shipReq(seeded, { lines: [{ sales_order_line_id: seeded.lines[0].id, quantity: '1' }] }));
    expect(createRes.status).toBe(201);
    const id = (await createRes.json()).shipment.id;

    await setW4(env.admin, env.seed.companyAId, ['S', 'P', 'U'], false);

    const instRes = await instruct(logisticsRequest(env, `/api/v2/shipments/${id}/instruct`, {
      row_version: '1', lines: [{ sales_order_line_id: seeded.lines[0].id, quantity: '1' }],
    }), { params: Promise.resolve({ id }) });
    expect(instRes.status).toBe(200);

    const confRes = await confirm(logisticsRequest(env, `/api/v2/shipments/${id}/confirm`, {
      row_version: '2', lines: [{ sales_order_line_id: seeded.lines[0].id, quantity: '1' }],
    }), { params: Promise.resolve({ id }) });
    expect(confRes.status).toBe(200);
    expect((await confRes.json()).shipment.status).toBe('SHIPPED');

    const orderRes = await env.admin.query('SELECT status FROM app.sales_order WHERE id=$1', [seeded.orderId]);
    expect(orderRes.rows[0].status).toBe('PARTIALLY_FULFILLED');
  });
});
