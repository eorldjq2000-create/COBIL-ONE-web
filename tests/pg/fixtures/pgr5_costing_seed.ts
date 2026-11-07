import crypto from 'node:crypto';
import { type CostEnv } from './pgr5_costing_env';

export async function seedCostOrder(env: CostEnv, month: string, options: {
  material?: string; minutes?: string; overhead?: string; expense?: string;
  planned?: string; output?: string; branch?: string | null;
} = {}) {
  const order = crypto.randomUUID();
  const branch = options.branch === undefined ? env.seed.branchAId : options.branch;
  const output = options.output ?? '100';
  const planned = options.planned ?? '100';
  await env.admin.query(`INSERT INTO app.production_order
    (id,company_id,branch_id,document_no,item_id,bom_id,planned_quantity,status)
    VALUES ($1::uuid,$2,$3,$1::text,$4,$5,$6,'IN_PROGRESS')`,
  [order, env.seed.companyAId, branch, env.seed.itemId, env.bom, planned]);
  const material = await movement(env, order, `${month}-15`, '100', options.material ?? '350000', false, branch);
  await env.admin.query(`INSERT INTO app.production_material
    (company_id,branch_id,production_order_id,item_id,planned_quantity,actual_quantity,stock_movement_id)
    VALUES ($1,$2,$3,$4,100,100,$5)`, [env.seed.companyAId, branch, order, env.seed.itemId, material]);
  const operation = crypto.randomUUID();
  await env.admin.query(`INSERT INTO app.production_operation
    (id,company_id,branch_id,production_order_id,operation_no,started_at,ended_at,labor_minutes,status)
    VALUES ($1,$2,$3,$4,1,$5,$5,$6,'COMPLETED')`,
  [operation, env.seed.companyAId, branch, order, `${month}-15T12:00:00+09:00`, options.minutes ?? '240']);
  if (output !== '0') await addOutput(env, order, month, output, branch);
  for (const [type, amount] of [['OVERHEAD', options.overhead ?? '50000'], ['EXPENSE', options.expense ?? '0']]) {
    await env.admin.query(`INSERT INTO app.wip_event
      (company_id,branch_id,production_order_id,event_type,amount_krw,occurred_at,source_type,source_id)
      VALUES ($1,$2,$3,$4,$5,$6,'COST_SOURCE',$7)`,
    [env.seed.companyAId, branch, order, type, amount, `${month}-15T12:00:00+09:00`, crypto.randomUUID()]);
  }
  return { order, material, operation };
}

export async function movement(env: CostEnv, order: string, date: string, quantity: string,
  amount: string, inbound: boolean, branch: string | null = env.seed.branchAId) {
  const id = crypto.randomUUID();
  await env.admin.query(`INSERT INTO app.stock_movement
    (id,company_id,branch_id,movement_no,item_id,from_location_id,to_location_id,quantity,
     amount_krw,movement_date,movement_type,source_type,source_id,status,idempotency_key)
    VALUES ($1::uuid,$2,$3,$1::text,$4,$5,$6,$7,$8,$9,'PRODUCTION','production_order',$10,'POSTED',$1::text)`,
  [id, env.seed.companyAId, branch, env.seed.itemId, inbound ? null : env.seed.locationId,
    inbound ? env.seed.locationId : null, quantity, amount, date, order]);
  return id;
}

export async function addOutput(env: CostEnv, order: string, month: string, quantity: string,
  branch: string | null = env.seed.branchAId) {
  const move = await movement(env, order, `${month}-15`, quantity, '0', true, branch);
  await env.admin.query(`INSERT INTO app.production_output
    (company_id,branch_id,production_order_id,item_id,output_type,quantity,stock_movement_id)
    VALUES ($1,$2,$3,$4,'PRODUCT',$5,$6)`, [env.seed.companyAId, branch, order, env.seed.itemId, quantity, move]);
}
