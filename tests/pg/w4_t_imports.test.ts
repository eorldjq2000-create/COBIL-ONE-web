import { randomUUID } from 'node:crypto';
import { Client } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  adminConfig, cleanupTestDb, createTestToken, initTestDb, makeReq, type TestEnv,
} from './fixtures/pgr3_0_fixture';
import { POST as allocate } from '../../src/app/api/v2/trade/imports/[id]/allocate/route';
import { POST as settle } from '../../src/app/api/v2/trade/imports/[id]/settle/route';

describe('W4 T-S imports atomicity and guards (real HTTP + PG)', () => {
  let env: TestEnv;
  let db: Client;
  let token: string;
  const shipmentId = randomUUID();
  const landedCostId = randomUUID();
  const poId = randomUUID();
  const poLineId1 = randomUUID();
  const poLineId2 = randomUUID();
  const receiptId = randomUUID();
  const receiptLineId1 = randomUUID();
  const receiptLineId2 = randomUUID();

  beforeAll(async () => {
    env = await initTestDb('w4_t_imports');
    token = await createTestToken(env.seed.userAId);
    db = new Client({ ...adminConfig, database: env.testDbName });
    await db.connect();

    for (const resource of ['import_shipment', 'landed_cost_allocation']) {
      for (const action of ['create', 'update', 'approve', 'read']) {
        await db.query(
          `INSERT INTO app.permission_grant
            (company_id, member_id, action, resource_type, scope_type, valid_from)
            VALUES ($1, $2, $3, $4, 'COMPANY', clock_timestamp() - interval '1 hour')`,
          [env.seed.companyAId, env.seed.memberAId, action, resource],
        );
      }
    }

    await db.query(
      `INSERT INTO app.import_shipment
        (id, company_id, document_no, supplier_id, status, row_version)
        VALUES ($1, $2, 'IMS-TEST-001', $3, 'CUSTOMS_CLEARED', 1)`,
      [shipmentId, env.seed.companyAId, env.seed.partyId],
    );

    await db.query(
      `INSERT INTO app.landed_cost
        (id, company_id, import_shipment_id, cost_type, amount_krw, allocation_method)
        VALUES ($1, $2, $3, 'FREIGHT', 100000, 'WEIGHT')`,
      [landedCostId, env.seed.companyAId, shipmentId],
    );

    await db.query(
      `INSERT INTO app.purchase_order (id, company_id, document_no, supplier_id, order_date)
        VALUES ($1, $2, 'PO-TEST-001', $3, CURRENT_DATE)`,
      [poId, env.seed.companyAId, env.seed.partyId],
    );
    await db.query(
      `INSERT INTO app.purchase_order_line (id, company_id, purchase_order_id, item_id, line_no, quantity, unit_price)
        VALUES ($1, $3, $4, $5, 1, 10, 1000), ($2, $3, $4, $5, 2, 20, 2000)`,
      [poLineId1, poLineId2, env.seed.companyAId, poId, env.seed.itemId],
    );

    await db.query(
      `INSERT INTO app.goods_receipt (id, company_id, document_no, purchase_order_id, received_on, status)
        VALUES ($1, $2, 'GR-TEST-001', $3, CURRENT_DATE, 'PENDING_QC')`,
      [receiptId, env.seed.companyAId, poId],
    );

    await db.query(
      `INSERT INTO app.goods_receipt_line
        (id, company_id, goods_receipt_id, purchase_order_line_id, item_id, received_quantity)
        VALUES ($1, $3, $4, $5, $7, 10), ($2, $3, $4, $6, $7, 20)`,
      [receiptLineId1, receiptLineId2, env.seed.companyAId, receiptId, poLineId1, poLineId2, env.seed.itemId],
    );
  });

  afterAll(async () => {
    if (db) await db.end();
    await cleanupTestDb(env?.testDbName);
  });

  async function postAllocate(body: unknown) {
    return allocate(
      makeReq({ method: 'POST', url: `/api/v2/trade/imports/${shipmentId}/allocate`, token, companyId: env.seed.companyAId, body }),
      { params: Promise.resolve({ id: shipmentId }) },
    );
  }

  async function postSettle(body: unknown) {
    return settle(
      makeReq({ method: 'POST', url: `/api/v2/trade/imports/${shipmentId}/settle`, token, companyId: env.seed.companyAId, body }),
      { params: Promise.resolve({ id: shipmentId }) },
    );
  }

  it('rejects allocation when line total does not match landed cost amount (no partial rows)', async () => {
    const res = await postAllocate({
      row_version: 1,
      landed_cost_id: landedCostId,
      lines: [
        { goods_receipt_line_id: receiptLineId1, weight: '10', allocated_amount_krw: '50000' },
        { goods_receipt_line_id: receiptLineId2, weight: '20', allocated_amount_krw: '40000' },
      ],
    });
    expect(res.status).toBe(409);
    const rows = await db.query('SELECT count(*)::int AS n FROM app.landed_cost_allocation');
    expect(rows.rows[0].n).toBe(0);
  });

  it('rejects allocation when receipt line belongs to another company scope', async () => {
    const foreignLineId = randomUUID();
    const res = await postAllocate({
      row_version: 1,
      landed_cost_id: landedCostId,
      lines: [
        { goods_receipt_line_id: receiptLineId1, weight: '10', allocated_amount_krw: '50000' },
        { goods_receipt_line_id: foreignLineId, weight: '20', allocated_amount_krw: '50000' },
      ],
    });
    expect(res.status).toBe(409);
    const rows = await db.query('SELECT count(*)::int AS n FROM app.landed_cost_allocation');
    expect(rows.rows[0].n).toBe(0);
  });

  it('rejects allocation when receipt lines have accepted status requiring correction', async () => {
    await db.query(`UPDATE app.goods_receipt SET status='ACCEPTED' WHERE id=$1`, [receiptId]);
    const res = await postAllocate({
      row_version: 1,
      landed_cost_id: landedCostId,
      lines: [
        { goods_receipt_line_id: receiptLineId1, weight: '10', allocated_amount_krw: '50000' },
        { goods_receipt_line_id: receiptLineId2, weight: '20', allocated_amount_krw: '50000' },
      ],
    });
    expect(res.status).toBe(409);
    await db.query(`UPDATE app.goods_receipt SET status='PENDING_QC' WHERE id=$1`, [receiptId]);
    const rows = await db.query('SELECT count(*)::int AS n FROM app.landed_cost_allocation');
    expect(rows.rows[0].n).toBe(0);
  });

  it('rejects foreign currency settlement when accounting period is closed (no half-saved journal)', async () => {
    const fyId = randomUUID();
    await db.query(
      `INSERT INTO app.fiscal_year (id, company_id, year_code, starts_on, ends_on, status)
        VALUES ($1, $2, '2026', '2026-01-01', '2026-12-31', 'OPEN')`,
      [fyId, env.seed.companyAId],
    );
    await db.query(
      `INSERT INTO app.accounting_period (company_id, fiscal_year_id, period_no, starts_on, ends_on, status)
        VALUES ($1, $2, 11, '2026-11-01', '2026-11-30', 'CLOSED')`,
      [env.seed.companyAId, fyId],
    );
    await db.query(`UPDATE app.import_shipment SET status='RECEIVED' WHERE id=$1`, [shipmentId]);
    const shipRow = await db.query(`SELECT row_version FROM app.import_shipment WHERE id=$1`, [shipmentId]);

    const res = await postSettle({
      row_version: Number(shipRow.rows[0].row_version),
      currency_code: 'USD',
      amount: '1000.00',
      exchange_rate: '1350.50',
      exchange_rate_source: 'KOREA_EXIM',
      exchange_rate_date: '2026-11-05',
      settled_on: '2026-11-05',
    });
    expect(res.status).toBe(409);

    const journal = await db.query('SELECT count(*)::int AS n FROM app.journal_entry WHERE company_id=$1', [env.seed.companyAId]);
    expect(journal.rows[0].n).toBe(0);
    const stockMove = await db.query('SELECT count(*)::int AS n FROM app.stock_movement WHERE company_id=$1', [env.seed.companyAId]);
    expect(stockMove.rows[0].n).toBe(0);
  });

  it('enforces handoff requirement and ensures no partial allocation rows are saved', async () => {
    await db.query(`UPDATE app.import_shipment SET status='CUSTOMS_CLEARED' WHERE id=$1`, [shipmentId]);
    const shipRow = await db.query(`SELECT row_version FROM app.import_shipment WHERE id=$1`, [shipmentId]);
    const res = await postAllocate({
      row_version: Number(shipRow.rows[0].row_version),
      landed_cost_id: landedCostId,
      lines: [
        { goods_receipt_line_id: receiptLineId1, weight: '10', allocated_amount_krw: '50000' },
        { goods_receipt_line_id: receiptLineId2, weight: '20', allocated_amount_krw: '50000' },
      ],
    });
    expect(res.status).toBe(503);
    const alloc = await db.query('SELECT count(*)::int AS n FROM app.landed_cost_allocation WHERE landed_cost_id=$1', [landedCostId]);
    expect(alloc.rows[0].n).toBe(0);
  });
});
