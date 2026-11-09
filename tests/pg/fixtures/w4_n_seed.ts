import { randomUUID } from 'node:crypto';
import type { W4Env } from './w4_n_env';

export async function seedExecution(env: W4Env) {
  const bom = randomUUID();
  const order = randomUUID();
  const { companyAId: company, branchAId: branch, itemId: item } = env.seed;
  await env.db.query(`INSERT INTO app.bom
    (id,company_id,branch_id,item_id,revision,valid_from,status)
    VALUES ($1,$2,$3,$4,$1::uuid::text,'2026-01-01','APPROVED')`, [bom, company, branch, item]);
  await env.db.query(`INSERT INTO app.production_order
    (id,company_id,branch_id,document_no,item_id,bom_id,planned_quantity,status)
    VALUES ($1,$2,$3,$1::uuid::text,$4,$5,10,'IN_PROGRESS')`, [order, company, branch, item, bom]);
  return { bom, order, row_version: '1' };
}

export function bomDraft(env: W4Env) {
  return {
    action: 'save_bom', id: randomUUID(), item_id: env.seed.itemId,
    revision: randomUUID(), valid_from: '2026-01-01', yield_rate: '1',
    components: [],
  };
}

export function forecastDraft(env: W4Env) {
  return {
    action: 'save_forecast', id: randomUUID(), version_no: randomUUID(),
    basis_at: '2026-11-01T00:00:00+09:00', algorithm_version: 'manual-v1',
    buckets: [{ id: randomUUID(), item_id: env.seed.itemId, uom_id: env.seed.uomId,
      bucket_date: '2026-11-09', quantity: '10' }],
  };
}
