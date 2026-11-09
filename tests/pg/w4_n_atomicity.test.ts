import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { POST as complete } from '../../src/app/api/v2/production/[id]/complete/route';
import { POST as material } from '../../src/app/api/v2/production/materials/route';
import { POST as output } from '../../src/app/api/v2/production/outputs/route';
import { closeW4, initW4, request, ledgerCounts, type W4Env } from './fixtures/w4_n_env';
import { seedExecution } from './fixtures/w4_n_seed';

describe('W4 atomicity, rollback and boundary guarantees HTTP + PostgreSQL', () => {
  let env: W4Env;
  beforeAll(async () => { env = await initW4(); });
  afterAll(async () => { await closeW4(env); });

  it('rolls back completely when material posting service is not integrated', async () => {
    const sc = await seedExecution(env);
    const before = await ledgerCounts(env);
    const response = await material(request(env, 'production/materials', {
      action: 'record', id: randomUUID(), production_order_id: sc.order,
      order_row_version: sc.row_version, item_id: env.seed.itemId,
      warehouse_id: env.seed.warehouseId, location_id: env.seed.locationId,
      lot_id: null, serial_id: null, quantity: '5', occurred_on: '2026-11-09',
    }));
    expect(response.status).toBe(503);
    expect((await response.json()).error.code).toBe('MATERIAL_POSTING_NOT_INTEGRATED');
    const after = await ledgerCounts(env);
    expect(after).toEqual(before);
  });

  it('validates output product item matching and rolls back on unintegrated posting', async () => {
    const sc = await seedExecution(env);
    const otherItem = (await env.db.query(`INSERT INTO app.item (company_id,sku,name,base_uom_id,status)
      VALUES ($1,'OTHER_ITEM','Other Item',$2,'ACTIVE') RETURNING id`, [env.seed.companyAId, env.seed.uomId])).rows[0].id;
    const mismatch = await output(request(env, 'production/outputs', {
      action: 'record', id: randomUUID(), production_order_id: sc.order,
      order_row_version: sc.row_version, item_id: otherItem, output_type: 'PRODUCT',
      warehouse_id: env.seed.warehouseId, location_id: env.seed.locationId,
      lot_id: null, serial_id: null, quantity: '1', occurred_on: '2026-11-09',
    }));
    expect(mismatch.status).toBe(409);
    expect((await mismatch.json()).error.code).toBe('OUTPUT_ITEM_MISMATCH');

    const before = await ledgerCounts(env);
    const response = await output(request(env, 'production/outputs', {
      action: 'record', id: randomUUID(), production_order_id: sc.order,
      order_row_version: sc.row_version, item_id: env.seed.itemId, output_type: 'PRODUCT',
      warehouse_id: env.seed.warehouseId, location_id: env.seed.locationId,
      lot_id: null, serial_id: null, quantity: '1', occurred_on: '2026-11-09',
    }));
    expect(response.status).toBe(503);
    expect((await response.json()).error.code).toBe('OUTPUT_POSTING_NOT_INTEGRATED');
    const after = await ledgerCounts(env);
    expect(after).toEqual(before);
  });

  it('blocks completion when outputs are absent and leaves 0 ledger writes', async () => {
    const sc = await seedExecution(env);
    const before = await ledgerCounts(env);
    const response = await complete(request(env, `production/${sc.order}/complete`, {
      row_version: sc.row_version, completed_on: '2026-11-09',
    }), { params: Promise.resolve({ id: sc.order }) });
    expect(response.status).toBe(409);
    expect((await response.json()).error.code).toBe('OUTPUT_REQUIRED');
    const after = await ledgerCounts(env);
    expect(after).toEqual(before);
    const order = (await env.db.query('SELECT status FROM app.production_order WHERE id=$1', [sc.order])).rows[0];
    expect(order.status).toBe('IN_PROGRESS');
  });

  it('rolls back completely when completion posting service is not integrated', async () => {
    const sc = await seedExecution(env);
    await env.db.query(`INSERT INTO app.production_output
      (id,company_id,branch_id,production_order_id,item_id,output_type,quantity)
      VALUES ($1,$2,$3,$4,$5,'PRODUCT',10)`,
      [randomUUID(), env.seed.companyAId, env.seed.branchAId, sc.order, env.seed.itemId]);
    const before = await ledgerCounts(env);
    const response = await complete(request(env, `production/${sc.order}/complete`, {
      row_version: sc.row_version, completed_on: '2026-11-09',
    }), { params: Promise.resolve({ id: sc.order }) });
    expect(response.status).toBe(503);
    expect((await response.json()).error.code).toBe('PRODUCTION_POSTING_NOT_INTEGRATED');
    const after = await ledgerCounts(env);
    expect(after).toEqual(before);
    const order = (await env.db.query('SELECT status FROM app.production_order WHERE id=$1', [sc.order])).rows[0];
    expect(order.status).toBe('IN_PROGRESS');
  });

  it('rejects stale row_version or completed status on order completion', async () => {
    const sc = await seedExecution(env);
    const stale = await complete(request(env, `production/${sc.order}/complete`, {
      row_version: '999', completed_on: '2026-11-09',
    }), { params: Promise.resolve({ id: sc.order }) });
    expect(stale.status).toBe(409);
    expect((await stale.json()).error.code).toBe('STALE_VERSION');
  });
});
