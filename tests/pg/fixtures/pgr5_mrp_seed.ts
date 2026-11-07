import { randomUUID } from 'node:crypto';
import type { MrpEnv } from './pgr5_mrp_env';

export async function seedMrpPlan(env: MrpEnv, branchId: string | null = null) {
  const { db, seed: s } = env;
  const root = randomUUID(), part = randomUUID(), bom = randomUUID(), plan = randomUUID();
  await db.query(
    `INSERT INTO app.item (id, company_id, sku, name, base_uom_id, status,
      safety_stock, lead_time_days, min_order_quantity, order_multiple, mrp_unit_cost_krw)
     VALUES ($1,$3,$1::uuid::text,'MRP root',$4,'ACTIVE',0,0,1,1,0),
            ($2,$3,$2::uuid::text,'MRP part',$4,'ACTIVE',1,2,1,1,50)`,
    [root, part, s.companyAId, s.uomId]);
  await db.query(
    `INSERT INTO app.bom (id,company_id,item_id,revision,valid_from,status)
     VALUES ($1,$2,$3,'R1','2020-01-01','APPROVED')`, [bom,s.companyAId,root]);
  await db.query(
    `INSERT INTO app.bom_component (company_id,bom_id,component_item_id,quantity)
     VALUES ($1,$2,$3,3)`, [s.companyAId,bom,part]);
  await db.query(
    `INSERT INTO app.mps_plan (id,company_id,branch_id,version_no,horizon_start,horizon_end,status)
     VALUES ($1,$2,$3,$1::uuid::text,'2026-01-01','2026-01-31','FROZEN')`, [plan,s.companyAId,branchId]);
  await db.query(
    `INSERT INTO app.mps_item (company_id,branch_id,mps_plan_id,item_id,bucket_date,planned_quantity)
     VALUES ($1,$2,$3,$4,'2026-01-02',6)`, [s.companyAId,branchId,plan,root]);
  await db.query(
    `INSERT INTO app.stock_balance (company_id,branch_id,item_id,location_id,on_hand)
     VALUES ($1,$2,$3,$5,2),($1,$2,$4,$5,1)`, [s.companyAId,branchId,root,part,s.locationId]);
  const order = randomUUID(), line = randomUUID();
  await db.query(
    `INSERT INTO app.purchase_order (id,company_id,branch_id,document_no,supplier_id,
      order_date,expected_receipt_date,status)
     VALUES ($1,$2,$3,$1::uuid::text,$4,'2025-12-01','2025-12-30','ISSUED')`,
    [order,s.companyAId,branchId,s.partyId]);
  await db.query(
    `INSERT INTO app.purchase_order_line (id,company_id,branch_id,purchase_order_id,
      line_no,item_id,quantity,unit_price)
     VALUES ($1,$2,$3,$4,1,$5,2,50)`, [line,s.companyAId,branchId,order,part]);
  return { root, part, bom, plan, order, line, branchId };
}

export async function resultCounts(env: MrpEnv) {
  const result = await env.db.query(
    `SELECT (SELECT count(*)::int FROM app.mrp_run) AS runs,
      (SELECT count(*)::int FROM app.mrp_requirement) AS requirements,
      (SELECT count(*)::int FROM app.outbox_event WHERE topic='idempotency') AS idempotency,
      (SELECT count(*)::int FROM app.audit_event WHERE resource_type IN
        ('mrp_run','mrp_requirement')) AS audits`);
  return result.rows[0];
}
