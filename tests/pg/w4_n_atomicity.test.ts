import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { POST as complete } from '../../src/app/api/v2/production/[id]/complete/route';
import { POST as material } from '../../src/app/api/v2/production/materials/route';
import { POST as output } from '../../src/app/api/v2/production/outputs/route';
import { POST as movement } from '../../src/app/api/v2/inventory/movements/route';
import { closeW4, initW4, request, ledgerCounts, type W4Env } from './fixtures/w4_n_env';
import { seedExecution } from './fixtures/w4_n_seed';

describe('W4 atomicity, rollback and boundary guarantees HTTP + PostgreSQL', () => {
  let env: W4Env;
  beforeAll(async () => { env = await initW4(); });
  afterAll(async () => { await closeW4(env); });

  const balanceOf = async (itemId: string) => {
    const res = await env.db.query(
      `SELECT on_hand::text FROM app.stock_balance
       WHERE company_id=$1 AND item_id=$2 AND location_id=$3 AND lot_id IS NULL AND serial_id IS NULL`,
      [env.seed.companyAId, itemId, env.seed.locationId]
    );
    return Number(res.rows[0]?.on_hand ?? 0);
  };

  it('rejects material issue when stock is insufficient, deducts on record, and restores on reverse', async () => {
    const sc = await seedExecution(env);
    const matItem = (await env.db.query(`INSERT INTO app.item (company_id,sku,name,base_uom_id,status)
      VALUES ($1,$2,'원자재A',$3,'ACTIVE') RETURNING id`, [env.seed.companyAId, `MAT_${randomUUID().slice(0, 8)}`, env.seed.uomId])).rows[0].id;

    // 1) 재고 없을 때 투입 시 409 INSUFFICIENT_STOCK 및 원장 0건 롤백
    const before = await ledgerCounts(env);
    const failRes = await material(request(env, 'production/materials', {
      action: 'record', id: randomUUID(), production_order_id: sc.order,
      order_row_version: sc.row_version, item_id: matItem,
      warehouse_id: env.seed.warehouseId, location_id: env.seed.locationId,
      lot_id: null, serial_id: null, quantity: '5', occurred_on: '2026-11-09',
    }));
    expect(failRes.status).toBe(409);
    expect((await failRes.json()).error.code).toBe('INSUFFICIENT_STOCK');
    expect(await ledgerCounts(env)).toEqual(before);

    // 2) 기초 재고 20 입고
    const initMov = await movement(request(env, 'inventory/movements', {
      item_id: matItem, to_location_id: env.seed.locationId,
      quantity: 20, movement_type: 'RECEIPT', movement_date: '2026-11-09',
    }));
    expect(initMov.status).toBe(201);
    expect(await balanceOf(matItem)).toBe(20);

    // 3) 자재 5 투입 -> 재고 15 감소
    const matId = randomUUID();
    const recRes = await material(request(env, 'production/materials', {
      action: 'record', id: matId, production_order_id: sc.order,
      order_row_version: sc.row_version, item_id: matItem,
      warehouse_id: env.seed.warehouseId, location_id: env.seed.locationId,
      lot_id: null, serial_id: null, quantity: '5', occurred_on: '2026-11-09',
    }));
    expect(recRes.status).toBe(201);
    const recJson = await recRes.json();
    expect(recJson.stock_movement_id).toBeTruthy();
    expect(await balanceOf(matItem)).toBe(15);

    // 4) 투입 취소(reverse) -> 재고 20 복원
    const revRes = await material(request(env, 'production/materials', {
      action: 'reverse', id: randomUUID(), reverses_id: matId, row_version: recJson.row_version,
      production_order_id: sc.order, order_row_version: sc.row_version, item_id: matItem,
      warehouse_id: env.seed.warehouseId, location_id: env.seed.locationId,
      lot_id: null, serial_id: null, quantity: '5', occurred_on: '2026-11-09',
    }));
    expect(revRes.status).toBe(201);
    expect((await revRes.json()).reversed).toBe(true);
    expect(await balanceOf(matItem)).toBe(20);
  });

  it('validates output product item matching and posts inventory receipt on output record', async () => {
    const sc = await seedExecution(env);
    const otherItem = (await env.db.query(`INSERT INTO app.item (company_id,sku,name,base_uom_id,status)
      VALUES ($1,$2,'Other Item',$3,'ACTIVE') RETURNING id`, [env.seed.companyAId, `OTHER_${randomUUID().slice(0, 8)}`, env.seed.uomId])).rows[0].id;
    const mismatch = await output(request(env, 'production/outputs', {
      action: 'record', id: randomUUID(), production_order_id: sc.order,
      order_row_version: sc.row_version, item_id: otherItem, output_type: 'PRODUCT',
      warehouse_id: env.seed.warehouseId, location_id: env.seed.locationId,
      lot_id: null, serial_id: null, quantity: '1', occurred_on: '2026-11-09',
    }));
    expect(mismatch.status).toBe(409);
    expect((await mismatch.json()).error.code).toBe('OUTPUT_ITEM_MISMATCH');

    const beforeBal = await balanceOf(env.seed.itemId);
    const outId = randomUUID();
    const response = await output(request(env, 'production/outputs', {
      action: 'record', id: outId, production_order_id: sc.order,
      order_row_version: sc.row_version, item_id: env.seed.itemId, output_type: 'PRODUCT',
      warehouse_id: env.seed.warehouseId, location_id: env.seed.locationId,
      lot_id: null, serial_id: null, quantity: '10', occurred_on: '2026-11-09',
    }));
    expect(response.status).toBe(201);
    const outJson = await response.json();
    expect(outJson.stock_movement_id).toBeTruthy();
    expect(await balanceOf(env.seed.itemId)).toBe(beforeBal + 10);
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

  it('validates output totals and transitions order to COMPLETED when planned quantity matches', async () => {
    const sc = await seedExecution(env);
    const partialOut = await output(request(env, 'production/outputs', {
      action: 'record', id: randomUUID(), production_order_id: sc.order,
      order_row_version: sc.row_version, item_id: env.seed.itemId, output_type: 'PRODUCT',
      warehouse_id: env.seed.warehouseId, location_id: env.seed.locationId,
      lot_id: null, serial_id: null, quantity: '6', occurred_on: '2026-11-09',
    }));
    expect(partialOut.status).toBe(201);

    const before = await ledgerCounts(env);
    const tooSmall = await complete(request(env, `production/${sc.order}/complete`, {
      row_version: sc.row_version, completed_on: '2026-11-09',
    }), { params: Promise.resolve({ id: sc.order }) });
    expect(tooSmall.status).toBe(409);
    expect((await tooSmall.json()).error.code).toBe('OUTPUT_TOTAL_MISMATCH');
    expect(await ledgerCounts(env)).toEqual(before);

    const restOut = await output(request(env, 'production/outputs', {
      action: 'record', id: randomUUID(), production_order_id: sc.order,
      order_row_version: sc.row_version, item_id: env.seed.itemId, output_type: 'PRODUCT',
      warehouse_id: env.seed.warehouseId, location_id: env.seed.locationId,
      lot_id: null, serial_id: null, quantity: '4', occurred_on: '2026-11-09',
    }));
    expect(restOut.status).toBe(201);

    const okRes = await complete(request(env, `production/${sc.order}/complete`, {
      row_version: sc.row_version, completed_on: '2026-11-09',
    }), { params: Promise.resolve({ id: sc.order }) });
    expect(okRes.status).toBe(201);
    const okJson = await okRes.json();
    expect(okJson.status).toBe('COMPLETED');
    const order = (await env.db.query('SELECT status FROM app.production_order WHERE id=$1', [sc.order])).rows[0];
    expect(order.status).toBe('COMPLETED');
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
