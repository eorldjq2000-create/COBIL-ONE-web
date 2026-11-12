import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import crypto from 'node:crypto';
import { openLogistics, closeLogistics, logisticsRequest, logisticsCounts, type LogisticsEnv } from './fixtures/w4_l_env';
import { setW4, insertActivation, runBackfill } from './fixtures/pgr65c_env';
import { POST as receive } from '@/app/api/v2/stock-receipts/route';
import { POST as directShipmentPOST } from '@/app/api/v2/shipments/direct/route';

describe('PGR65C-MODLINK: direct shipment (tests/pg/pgr65c_direct_shipment.test.ts)', () => {
  let env: LogisticsEnv;
  let d1ShipmentId = '';

  beforeAll(async () => {
    process.env.CRON_SECRET = crypto.randomUUID();
    env = await openLogistics();
    const receipt = await receive(logisticsRequest(env, '/api/v2/stock-receipts', {
      item_id: env.seed.itemId, to_location_id: env.seed.locationId,
      quantity: 20, unit_price: 1000,
    }));
    expect(receipt.status).toBe(201);
    await setW4(env.admin, env.seed.companyAId, ['S', 'P', 'U', 'F', 'N', 'H', 'A', 'Q'], false);
  });

  afterAll(async () => {
    if (env) {
      await setW4(env.admin, env.seed.companyAId, ['S', 'P', 'U', 'F', 'N', 'H', 'A', 'Q'], true);
      await closeLogistics(env);
    }
  });

  it('D1: SCM only -> direct shipment creates SHIPPED shipment without journal, skippedLinks [L2]', async () => {
    const body0 = {
      party_id: env.seed.partyId,
      from_location_id: env.seed.locationId,
      lines: [{ item_id: env.seed.itemId, quantity: '2', unit_price: 1500 }],
    };
    const beforeBalance = await env.admin.query<{ on_hand: string }>(
      'SELECT on_hand FROM app.stock_balance WHERE company_id=$1 AND item_id=$2 AND location_id=$3 AND lot_id IS NULL',
      [env.seed.companyAId, env.seed.itemId, env.seed.locationId]
    );
    const beforeOrderCount = (await env.admin.query('SELECT count(*)::int AS count FROM app.sales_order')).rows[0].count;

    const res = await directShipmentPOST(logisticsRequest(env, '/api/v2/shipments/direct', body0));
    if (res.status !== 201) console.log('D2 error:', await res.json());
    expect(res.status).toBe(201);
    const body = await res.json();
    d1ShipmentId = body.shipment.id;
    expect(body.shipment.status).toBe('SHIPPED');
    expect(body.shipment.sales_order_id).toBeNull();
    expect(body.shipment.party_id).toBe(env.seed.partyId);
    expect(body.journal_entry).toBeNull();
    expect(body.skippedLinks).toEqual(['L2']);

    const shipRow = (await env.admin.query('SELECT * FROM app.shipment WHERE id=$1', [d1ShipmentId])).rows[0];
    expect(shipRow.sales_order_id).toBeNull();
    expect(shipRow.party_id).toBe(env.seed.partyId);
    expect(shipRow.status).toBe('SHIPPED');
    expect(shipRow.shipped_at).not.toBeNull();

    const lineRow = (await env.admin.query('SELECT * FROM app.shipment_line WHERE shipment_id=$1', [d1ShipmentId])).rows[0];
    expect(lineRow.sales_order_line_id).toBeNull();
    expect(lineRow.quantity).toBe('2.000000');
    expect(lineRow.unit_price).toBe('1500.0000');
    expect(lineRow.supply_amount_krw).toBe('3000');
    expect(lineRow.tax_amount_krw).toBe('300');

    const movRow = (await env.admin.query(
      "SELECT * FROM app.stock_movement WHERE source_type='SHIPMENT' AND source_id=$1", [d1ShipmentId]
    )).rows[0];
    expect(movRow.movement_type).toBe('ISSUE');
    expect(movRow.quantity).toBe('2.000000');
    expect(movRow.amount_krw).toBe('3000');

    const afterBalance = await env.admin.query<{ on_hand: string }>(
      'SELECT on_hand FROM app.stock_balance WHERE company_id=$1 AND item_id=$2 AND location_id=$3 AND lot_id IS NULL',
      [env.seed.companyAId, env.seed.itemId, env.seed.locationId]
    );
    expect(Number(beforeBalance.rows[0].on_hand) - Number(afterBalance.rows[0].on_hand)).toBe(2);

    const afterOrderCount = (await env.admin.query('SELECT count(*)::int AS count FROM app.sales_order')).rows[0].count;
    expect(afterOrderCount).toBe(beforeOrderCount);
  });

  it('D2: F enabled -> direct shipment posts journal entry', async () => {
    await setW4(env.admin, env.seed.companyAId, ['F'], true);
    const body0 = {
      party_id: env.seed.partyId,
      from_location_id: env.seed.locationId,
      tracking_no: crypto.randomUUID(),
      lines: [{ item_id: env.seed.itemId, quantity: '2', unit_price: 1500 }],
    };
    const res = await directShipmentPOST(logisticsRequest(env, '/api/v2/shipments/direct', body0));
    expect(res.status).toBe(201);
    const body = await res.json();
    expect(body.journal_entry?.status).toBe('POSTED');
    expect(body).not.toHaveProperty('skippedLinks');

    const jRes = await env.admin.query(
      "SELECT id FROM app.journal_entry WHERE source_type='SHIPMENT' AND source_id=$1", [body.shipment.id]
    );
    expect(jRes.rows.length).toBe(1);
    const lines = await env.admin.query(
      'SELECT base_debit_amount, base_credit_amount FROM app.journal_line WHERE journal_entry_id=$1',
      [jRes.rows[0].id]
    );
    const debitSum = lines.rows.reduce((sum, l) => sum + Number(l.base_debit_amount), 0);
    const creditSum = lines.rows.reduce((sum, l) => sum + Number(l.base_credit_amount), 0);
    expect(debitSum).toBe(3300);
    expect(creditSum).toBe(3300);
  });

  it('D3: insufficient stock returns 409 INSUFFICIENT_STOCK', async () => {
    const before = await logisticsCounts(env);
    const res = await directShipmentPOST(logisticsRequest(env, '/api/v2/shipments/direct', {
      party_id: env.seed.partyId,
      from_location_id: env.seed.locationId,
      lines: [{ item_id: env.seed.itemId, quantity: '1000', unit_price: 1500 }],
    }));
    expect(res.status).toBe(409);
    expect((await res.json()).error.code).toBe('INSUFFICIENT_STOCK');
    const after = await logisticsCounts(env);
    expect(after.shipments).toBe(before.shipments);
    expect(after.lines).toBe(before.lines);
    expect(after.movements).toBe(before.movements);
    expect(after.journals).toBe(before.journals);
  });

  it('D4: invalid schemas return 400', async () => {
    const before = await logisticsCounts(env);
    const cases = [
      { party_id: env.seed.partyId, from_location_id: env.seed.locationId, lines: [] },
      { party_id: env.seed.partyId, from_location_id: env.seed.locationId, lines: [
        { item_id: env.seed.itemId, quantity: '1', unit_price: 1000 },
        { item_id: env.seed.itemId, quantity: '1', unit_price: 1000 },
      ] },
      { party_id: env.seed.partyId, from_location_id: env.seed.locationId, lines: [{ item_id: env.seed.itemId, quantity: '1', unit_price: 0 }] },
      { party_id: env.seed.partyId, from_location_id: env.seed.locationId, lines: [{ item_id: env.seed.itemId, quantity: '1', unit_price: -1 }] },
      { party_id: env.seed.partyId, from_location_id: env.seed.locationId, sales_order_id: crypto.randomUUID(), lines: [{ item_id: env.seed.itemId, quantity: '1', unit_price: 1000 }] },
    ];
    for (const c of cases) {
      const res = await directShipmentPOST(logisticsRequest(env, '/api/v2/shipments/direct', c));
      expect(res.status).toBe(400);
    }
    const after = await logisticsCounts(env);
    expect(after.shipments).toBe(before.shipments);
  });

  it('D5: invalid party_id returns 409 INVALID_REFERENCE', async () => {
    const before = await logisticsCounts(env);
    const res = await directShipmentPOST(logisticsRequest(env, '/api/v2/shipments/direct', {
      party_id: crypto.randomUUID(),
      from_location_id: env.seed.locationId,
      lines: [{ item_id: env.seed.itemId, quantity: '1', unit_price: 1500 }],
    }));
    expect(res.status).toBe(409);
    expect((await res.json()).error.code).toBe('INVALID_REFERENCE');
    const after = await logisticsCounts(env);
    expect(after.shipments).toBe(before.shipments);
  });

  it('D6: backfill creates retroactive journal for D1 shipment', async () => {
    await setW4(env.admin, env.seed.companyAId, ['F'], true);
    const eventId = await insertActivation(env.admin, env.seed.companyAId, env.seed.memberAId, ['L2']);
    const res = await runBackfill();
    expect(res.status).toBe(200);

    const jRes = await env.admin.query(
      "SELECT id, posting_date::text AS posting_date FROM app.journal_entry WHERE source_type='SHIPMENT' AND source_id=$1", [d1ShipmentId]
    );
    expect(jRes.rows.length).toBe(1);
    const lines = await env.admin.query(
      'SELECT base_debit_amount, base_credit_amount FROM app.journal_line WHERE journal_entry_id=$1',
      [jRes.rows[0].id]
    );
    const debitSum = lines.rows.reduce((sum, l) => sum + Number(l.base_debit_amount), 0);
    expect(debitSum).toBe(3300);

    const shipRes = await env.admin.query<{ shipped_on: string }>(
      "SELECT (shipped_at AT TIME ZONE 'Asia/Seoul')::date::text AS shipped_on FROM app.shipment WHERE id=$1",
      [d1ShipmentId]
    );
    expect(jRes.rows[0].posting_date).toBe(shipRes.rows[0].shipped_on);

    const evRow = (await env.admin.query('SELECT status FROM app.outbox_event WHERE id=$1', [eventId])).rows[0];
    expect(evRow.status).toBe('DELIVERED');
  });
});
