import crypto from 'node:crypto';
import { Client } from 'pg';
import { migrate } from '../../../scripts/db/migrate.mjs';
import { seedTestData, type SeedData } from './seed';
import { adminConfig, createTestToken } from './pgr3_0_fixture';
import { closePool, setPool } from '../../../src/server/db/pool';

export interface VatEnv {
  testDbName: string;
  admin: Client;
  seed: SeedData;
  taxCodeId: string;
  taxUnitBId: string;
  token: string;
  tokenB: string;
  deniedToken: string;
}

export async function initVatDb(): Promise<VatEnv> {
  const testDbName = `cobil_pgtest_vat_${crypto.randomBytes(6).toString('hex')}`;
  const bootstrap = new Client({ ...adminConfig, database: 'postgres' });
  await bootstrap.connect();
  try { await bootstrap.query(`CREATE DATABASE ${testDbName}`); }
  finally { await bootstrap.end(); }
  await migrate({ database: testDbName, pgConfig: adminConfig });
  const admin = new Client({ ...adminConfig, database: testDbName });
  await admin.connect();
  const seed = await seedTestData(admin);
  const taxCodeId = crypto.randomUUID();
  const taxUnitBId = crypto.randomUUID();
  await admin.query(
    `INSERT INTO app.tax_code (id, company_id, code, name, rate, valid_from, source)
     VALUES ($1,$2,'VAT10','VAT',0.1,'2020-01-01','test')`, [taxCodeId, seed.companyAId]);
  await admin.query(
    `INSERT INTO app.tax_unit (id, company_id, code, name, business_number)
     VALUES ($1,$2,'B','B','0000000000')`, [taxUnitBId, seed.companyBId]);
  setPool({ database: testDbName });
  return { testDbName, admin, seed, taxCodeId, taxUnitBId,
    token: await createTestToken(seed.userAId), tokenB: await createTestToken(seed.userBId),
    deniedToken: await createTestToken(seed.userNoPermId) };
}

export async function closeVatDb(env?: VatEnv) {
  await closePool();
  await env?.admin.end();
  if (!env) return;
  // Only this fixture's random, newly created database is removed.
  if (!/^cobil_pgtest_vat_[0-9a-f]{12}$/.test(env.testDbName)) throw new Error('Invalid test database');
  const admin = new Client({ ...adminConfig, database: 'postgres' });
  await admin.connect();
  try { await admin.query(`DROP DATABASE ${env.testDbName} WITH (FORCE)`); }
  finally { await admin.end(); }
}

export interface InvoiceOptions {
  direction?: string | null;
  taxType?: string | null;
  deductible?: boolean | null;
  supply?: string;
  tax?: string;
  date?: string;
  status?: string;
  companyId?: string;
  taxUnitId?: string;
  branchId?: string | null;
  originalId?: string;
}

export async function invoice(env: VatEnv, opts: InvoiceOptions = {}) {
  const id = crypto.randomUUID();
  const companyId = opts.companyId ?? env.seed.companyAId;
  const taxUnitId = opts.taxUnitId ?? env.seed.taxUnitAId;
  const code = companyId === env.seed.companyAId ? env.taxCodeId : null;
  await env.admin.query(
    `INSERT INTO app.tax_invoice
     (id, company_id, tax_unit_id, branch_id, document_no, supplier_party_id, customer_party_id,
      counterparty_biz_reg_no, counterparty_company_name, counterparty_representative_name,
      legal_snapshot, issue_date, supply_amount_krw, tax_amount_krw, approval_no, status,
      original_invoice_id, modification_reason, vat_direction, vat_tax_type, vat_deductible, vat_tax_code_id)
     VALUES ($1::uuid,$2,$3,$4,$1::text,$5,$5,'1234567890','test','test','{"test":true}',
       $6,$7,$8,$1::text,$9,$10,$11,$12,$13,$14,$15)`,
    [id, companyId, taxUnitId, opts.branchId ?? null, env.seed.partyId,
      opts.date ?? '2026-01-15', opts.supply ?? '1000', opts.tax ?? '100',
      opts.status ?? 'ISSUED', opts.originalId ?? null, opts.originalId ? 'RETURN' : null,
      opts.direction === undefined ? 'SALES' : opts.direction,
      opts.taxType === undefined ? 'TAXABLE' : opts.taxType,
      opts.deductible === undefined ? true : opts.deductible, code]);
  return id;
}

export async function counts(env: VatEnv) {
  const res = await env.admin.query(
    `SELECT (SELECT count(*)::int FROM app.vat_return) AS headers,
            (SELECT count(*)::int FROM app.vat_return_line) AS lines`);
  return res.rows[0] as { headers: number; lines: number };
}
