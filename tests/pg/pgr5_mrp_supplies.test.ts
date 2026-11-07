import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';
import { POST } from '../../src/app/api/v2/engines/mrp/run/route';
import { initMrpEnv, closeMrpEnv, type MrpEnv } from './fixtures/pgr5_mrp_env';
import { seedMrpPlan } from './fixtures/pgr5_mrp_seed';
import { mrpRequest } from './fixtures/pgr5_mrp_request';

describe('PGR5 MRP real inventory and scheduled supply', () => {
  let env: MrpEnv;
  beforeAll(async () => { env = await initMrpEnv(); });
  afterAll(async () => { await closeMrpEnv(env); });

  async function requirements(plan: string) {
    const response = await POST(mrpRequest(env, { mps_plan_id: plan }));
    expect(response.status).toBe(201);
    const body = await response.json();
    return (await env.db.query(
      `SELECT item_id,gross_quantity::text,net_quantity::text,order_quantity::text,
         scheduled_receipt_quantity::text,estimated_cost_krw::text,order_date::text
       FROM app.mrp_requirement WHERE mrp_run_id=$1`, [body.run.id])).rows;
  }

  it('deducts reserved and held stock and excludes receipts after the need date', async () => {
    const data = await seedMrpPlan(env);
    await env.db.query('UPDATE app.stock_balance SET reserved=1,hold=1 WHERE item_id=$1', [data.root]);
    await env.db.query("UPDATE app.purchase_order SET expected_receipt_date='2026-01-03' WHERE id=$1",
      [data.order]);
    const rows = await requirements(data.plan);
    expect(rows.find((r) => r.item_id === data.root)).toMatchObject({ net_quantity: '6.000000' });
    expect(rows.find((r) => r.item_id === data.part)).toMatchObject({
      gross_quantity: '18.000000', net_quantity: '18.000000', scheduled_receipt_quantity: '0.000000' });
  });

  it('deducts accepted partial receipts instead of counting the original order again', async () => {
    const data = await seedMrpPlan(env);
    const receipt = randomUUID();
    await env.db.query('UPDATE app.purchase_order_line SET quantity=5 WHERE id=$1', [data.line]);
    await env.db.query("UPDATE app.purchase_order SET status='PARTIALLY_RECEIVED' WHERE id=$1", [data.order]);
    await env.db.query(
      `INSERT INTO app.goods_receipt(id,company_id,document_no,purchase_order_id,received_on,status)
       VALUES($1,$2,$1::uuid::text,$3,'2025-12-29','ACCEPTED')`,
      [receipt,env.seed.companyAId,data.order]);
    await env.db.query(
      `INSERT INTO app.goods_receipt_line(company_id,goods_receipt_id,purchase_order_line_id,
        item_id,received_quantity,accepted_quantity) VALUES($1,$2,$3,$4,2,2)`,
      [env.seed.companyAId,receipt,data.line,data.part]);
    const rows = await requirements(data.plan);
    expect(rows.find((r) => r.item_id === data.part)).toMatchObject({
      scheduled_receipt_quantity: '3.000000', net_quantity: '9.000000' });
  });

  it('includes a released production order without treating a planned order as firm supply', async () => {
    const data = await seedMrpPlan(env);
    const production = randomUUID();
    await env.db.query(
      `INSERT INTO app.production_order(id,company_id,document_no,item_id,bom_id,
        planned_quantity,due_date,status) VALUES($1,$2,$1::uuid::text,$3,$4,1,'2026-01-02','RELEASED'),
        ($5,$2,$5::uuid::text,$3,$4,100,'2026-01-02','PLANNED')`,
      [production,env.seed.companyAId,data.root,data.bom,randomUUID()]);
    const rows = await requirements(data.plan);
    expect(rows.find((r) => r.item_id === data.root)).toMatchObject({
      scheduled_receipt_quantity: '1.000000', net_quantity: '3.000000' });
    expect(rows.find((r) => r.item_id === data.part)).toMatchObject({
      gross_quantity: '9.000000', net_quantity: '7.000000' });
  });

  it('writes a valid empty result for zero demand', async () => {
    const data = await seedMrpPlan(env);
    await env.db.query('UPDATE app.mps_item SET planned_quantity=0 WHERE mps_plan_id=$1', [data.plan]);
    const response = await POST(mrpRequest(env, { mps_plan_id: data.plan }));
    expect(response.status).toBe(201);
    expect(await response.json()).toMatchObject({ written: { runs: 1,requirements: 0 },
      summary: { requirement_count: 0,total_estimated_cost_krw: '0' } });
  });

  it('subtracts posted production output already reflected in stock', async () => {
    const data = await seedMrpPlan(env);
    const production = randomUUID(), movement = randomUUID();
    await env.db.query(
      `INSERT INTO app.production_order(id,company_id,document_no,item_id,bom_id,
        planned_quantity,due_date,status) VALUES($1,$2,$1::uuid::text,$3,$4,3,'2026-01-02','IN_PROGRESS')`,
      [production,env.seed.companyAId,data.root,data.bom]);
    await env.db.query(
      `INSERT INTO app.stock_movement(id,company_id,movement_no,item_id,to_location_id,quantity,
        movement_date,movement_type,source_type,source_id,idempotency_key)
       VALUES($1,$2,$1::uuid::text,$3,$4,1,'2025-12-29','PRODUCTION_RECEIPT',
         'production_order',$5,$1::uuid::text)`,
      [movement,env.seed.companyAId,data.root,env.seed.locationId,production]);
    await env.db.query("UPDATE app.stock_movement SET status='POSTED' WHERE id=$1", [movement]);
    await env.db.query(
      `INSERT INTO app.production_output(company_id,production_order_id,item_id,output_type,
        quantity,stock_movement_id) VALUES($1,$2,$3,'PRODUCT',1,$4)`,
      [env.seed.companyAId,production,data.root,movement]);
    const rows = await requirements(data.plan);
    expect(rows.find((r) => r.item_id === data.root)).toMatchObject({
      scheduled_receipt_quantity: '2.000000',net_quantity: '1.000000' });
  });

  it('preserves maximum quantity and fractional won rounding through Postgres', async () => {
    const data = await seedMrpPlan(env);
    await env.db.query(
      'UPDATE app.mps_item SET item_id=$2,planned_quantity=99999999999999.999999 WHERE mps_plan_id=$1',
      [data.plan,data.part]);
    await env.db.query(
      `UPDATE app.item SET safety_stock=0,order_multiple=0.000001,min_order_quantity=0,
        mrp_unit_cost_krw=0.0001 WHERE id=$1`, [data.part]);
    const rows = await requirements(data.plan);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ gross_quantity: '99999999999999.999999',
      net_quantity: '99999999999996.999999', estimated_cost_krw: '10000000000' });
  });

  it('includes the last horizon day and offsets the release into the prior year', async () => {
    const data = await seedMrpPlan(env);
    await env.db.query("UPDATE app.mps_item SET bucket_date='2026-01-31' WHERE mps_plan_id=$1", [data.plan]);
    await env.db.query('UPDATE app.item SET lead_time_days=32 WHERE id=$1', [data.root]);
    const rows = await requirements(data.plan);
    expect(rows.find((r) => r.item_id === data.root)?.order_date).toBe('2025-12-30');
    expect(rows.find((r) => r.item_id === data.part)?.order_date).toBe('2025-12-28');
  });

  it('ignores an unrelated order with no expected date', async () => {
    const unrelated = await seedMrpPlan(env);
    await env.db.query('UPDATE app.purchase_order SET expected_receipt_date=NULL WHERE id=$1',
      [unrelated.order]);
    const data = await seedMrpPlan(env);
    const rows = await requirements(data.plan);
    expect(rows.find((r) => r.item_id === data.part)?.net_quantity).toBe('10.000000');
  });
});
