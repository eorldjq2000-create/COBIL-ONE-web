import crypto from 'node:crypto';
import type { ValuationEnv } from './pgr5_valuation_env';

export async function scope(env: ValuationEnv, companyId = env.seed.companyAId): Promise<ValuationEnv> {
  const ids = Array.from({ length: 6 }, () => crypto.randomUUID());
  const [taxUnitAId, branchAId, uomId, itemId, warehouseId, locationId] = ids;
  await env.admin.query(
    `INSERT INTO app.tax_unit (id,company_id,code,name,business_number) VALUES ($1::uuid,$2,$1::text,'scope','000-00-00000')`,
    [taxUnitAId, companyId]);
  await env.admin.query(
    `INSERT INTO app.branch (id,company_id,tax_unit_id,code,name) VALUES ($1::uuid,$2,$3,$1::text,'scope')`,
    [branchAId, companyId, taxUnitAId]);
  await env.admin.query(
    `INSERT INTO app.uom (id,company_id,code,name,dimension) VALUES ($1::uuid,$2,$1::text,'EA','QUANTITY')`,
    [uomId, companyId]);
  await env.admin.query(
    `INSERT INTO app.item (id,company_id,sku,name,base_uom_id) VALUES ($1::uuid,$2,$1::text,'scope',$3)`,
    [itemId, companyId, uomId]);
  await env.admin.query(
    `INSERT INTO app.warehouse (id,company_id,code,name) VALUES ($1::uuid,$2,$1::text,'scope')`,
    [warehouseId, companyId]);
  await env.admin.query(
    `INSERT INTO app.stock_location (id,company_id,warehouse_id,code,name,location_type)
     VALUES ($1::uuid,$2,$3,$1::text,'scope','INTERNAL')`, [locationId, companyId, warehouseId]);
  return { ...env, token: companyId === env.seed.companyBId ? env.otherToken : env.token,
    seed: { ...env.seed, companyAId: companyId, taxUnitAId, branchAId, uomId, itemId, warehouseId, locationId } };
}

export async function closeMonth(env: ValuationEnv, month = '2026-11-01') {
  await env.admin.query(
    `INSERT INTO app.module_closing_lock (company_id,branch_id,tax_unit_id,module_type,lock_year_month)
     VALUES ($1,$2,$3,'INVENTORY',$4)`,
    [env.seed.companyAId, env.seed.branchAId, env.seed.taxUnitAId, month]);
}

export async function counts(env: ValuationEnv) {
  return (await env.admin.query(`SELECT
    (SELECT count(*)::int FROM app.inventory_valuation_run) runs,
    (SELECT count(*)::int FROM app.inventory_valuation_layer) layers,
    (SELECT count(*)::int FROM app.audit_event) audit`)).rows[0];
}
