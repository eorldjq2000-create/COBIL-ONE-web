import { Client } from 'pg';
import crypto from 'node:crypto';
import * as jose from 'jose';
import { migrate } from '../../../scripts/db/migrate.mjs';
import { seedTestData, SeedData } from './seed';
import { setPool, closePool } from '../../../src/server/db/pool';

export const adminConfig = { host: '127.0.0.1', port: 5432, user: 'postgres' };
let testPrivKey: jose.KeyLike | null = null;
let testPubPem: string | null = null;

export async function setupAuthEnv(): Promise<void> {
  if (!testPrivKey) {
    const { publicKey, privateKey } = await jose.generateKeyPair('RS256');
    testPrivKey = privateKey;
    testPubPem = await jose.exportSPKI(publicKey);
  }
  process.env.AUTH_PUBLIC_KEY_PEM = testPubPem!;
  process.env.SUPABASE_JWT_ISSUER = 'https://auth.cobil.test';
  process.env.SUPABASE_JWT_AUD = 'authenticated';
}

export async function createToken(user_id: string): Promise<string> {
  await setupAuthEnv();
  return new jose.SignJWT({ aal: 'aal2' })
    .setProtectedHeader({ alg: 'RS256' })
    .setSubject(user_id)
    .setAudience('authenticated')
    .setIssuer('https://auth.cobil.test')
    .setIssuedAt()
    .setExpirationTime('2h')
    .sign(testPrivKey!);
}

export interface WhtTestEnv {
  testDbName: string;
  seed: SeedData;
  tokenA: string;
  tokenB: string;
  tokenNoPerm: string;
  adminClient: Client;
  employees: {
    emp1: string;
    emp2: string;
    emp3: string;
    empDaily: string;
    empFreelancer: string;
    empResigned: string;
    empB: string;
  };
  run202601Id: string;
}

export async function setupWithholdingTestDb(): Promise<WhtTestEnv> {
  await setupAuthEnv();
  const testDbName = `cobil_pgtest_withholding_${crypto.randomBytes(4).toString('hex')}`;
  setPool({ database: testDbName });

  const admin = new Client({ ...adminConfig, database: 'postgres' });
  await admin.connect();
  await admin.query(`DROP DATABASE IF EXISTS ${testDbName} WITH (FORCE)`);
  await admin.query(`CREATE DATABASE ${testDbName}`);
  await admin.end();

  await migrate({ database: testDbName, pgConfig: adminConfig });

  const client = new Client({ ...adminConfig, database: testDbName });
  await client.connect();
  const seed = await seedTestData(client);

  const tokenA = await createToken(seed.userAId);
  const tokenB = await createToken(seed.userBId);
  const tokenNoPerm = await createToken(seed.userNoPermId);

  // Seed employees in Company A
  const employees = {
    emp1: crypto.randomUUID(),
    emp2: crypto.randomUUID(),
    emp3: crypto.randomUUID(),
    empDaily: crypto.randomUUID(),
    empFreelancer: crypto.randomUUID(),
    empResigned: crypto.randomUUID(),
    empB: crypto.randomUUID(),
  };

  const insEmp = async (cid: string, id: string, no: string, name: string, status = 'ACTIVE', term?: string) => {
    await client.query(
      `INSERT INTO app.employee (
         id, company_id, employee_no, name, hired_on, terminated_on, status,
         resident_id_ciphertext, resident_id_hmac, resident_id_masked
       ) VALUES ($1, $2, $3, $4, '2025-01-01', $5, $6, $7, $8, '900101-1******')`,
      [id, cid, no, name, term || null, status, Buffer.from('c'), Buffer.from('h')]
    );
  };

  await insEmp(seed.companyAId, employees.emp1, 'E01', '일반근로자1');
  await insEmp(seed.companyAId, employees.emp2, 'E02', '부양근로자2');
  await insEmp(seed.companyAId, employees.emp3, 'E03', '고소득자3');
  await insEmp(seed.companyAId, employees.empDaily, 'E04', '일용직원4');
  await insEmp(seed.companyAId, employees.empFreelancer, 'E05', '프리랜서5');
  await insEmp(seed.companyAId, employees.empResigned, 'E06', '중도퇴사자6', 'TERMINATED', '2026-01-20');
  await insEmp(seed.companyBId, employees.empB, 'EB1', '회사B직원');

  // Seed 2026-01 payroll run as CALCULATED, insert results, then finalize
  const run202601Id = crypto.randomUUID();
  await client.query(
    `INSERT INTO app.payroll_run (
       id, company_id, document_no, period_start, period_end, formula_version, input_snapshot, status
     ) VALUES ($1, $2, 'PR-2026-01', '2026-01-01', '2026-01-31', 'v1', '{}', 'CALCULATED')`,
    [run202601Id, seed.companyAId]
  );

  const insRes = async (cid: string, runId: string, empId: string, gross: bigint, snap: any, month = '2026-01-01') => {
    await client.query(
      `INSERT INTO app.payroll_result (
         id, company_id, payroll_run_id, employee_id, attribution_month, payment_date,
         taxable_total_krw, non_taxable_total_krw, gross_amount_krw, deduction_amount_krw,
         net_amount_krw, calculation_snapshot
       ) VALUES ($1, $2, $3, $4, $5, $5, $6, 0, $6, $7, $8, $9)`,
      [
        crypto.randomUUID(), cid, runId, empId, month,
        gross.toString(),
        (snap.income_tax + snap.local_tax).toString(),
        (gross - BigInt(snap.income_tax + snap.local_tax)).toString(),
        JSON.stringify(snap),
      ]
    );
  };

  // Company A payroll results for 2026-01
  await insRes(seed.companyAId, run202601Id, employees.emp1, 3000000n, { income_tax: 100000, local_tax: 10000 });
  await insRes(seed.companyAId, run202601Id, employees.empDaily, 99999n, { income_tax: 123, local_tax: 12, tax_type: 'DAILY' });
  await insRes(seed.companyAId, run202601Id, employees.empFreelancer, 1000000n, { income_tax: 30000, local_tax: 3000, tax_type: 'FREELANCER_3_3' });
  await insRes(seed.companyAId, run202601Id, employees.empResigned, 2000000n, { income_tax: 50000, local_tax: 5000 });

  await client.query(`UPDATE app.payroll_run SET status = 'FINALIZED' WHERE id = $1`, [run202601Id]);

  // Company B payroll run and result (to test tenant isolation)
  const runBId = crypto.randomUUID();
  await client.query(
    `INSERT INTO app.payroll_run (
       id, company_id, document_no, period_start, period_end, formula_version, input_snapshot, status
     ) VALUES ($1, $2, 'PR-B-2026-01', '2026-01-01', '2026-01-31', 'v1', '{}', 'CALCULATED')`,
    [runBId, seed.companyBId]
  );
  await insRes(seed.companyBId, runBId, employees.empB, 50000000n, { income_tax: 5000000, local_tax: 500000 });
  await client.query(`UPDATE app.payroll_run SET status = 'FINALIZED' WHERE id = $1`, [runBId]);

  return {
    testDbName,
    seed,
    tokenA,
    tokenB,
    tokenNoPerm,
    adminClient: client,
    employees,
    run202601Id,
  };
}

export async function teardownWithholdingTestDb(env?: WhtTestEnv): Promise<void> {
  if (env?.adminClient) await env.adminClient.end();
  await closePool();
  if (env?.testDbName) {
    const admin = new Client({ ...adminConfig, database: 'postgres' });
    await admin.connect();
    await admin.query(`DROP DATABASE IF EXISTS ${env.testDbName} WITH (FORCE)`);
    await admin.end();
  }
}

export function makeReq(opts: {
  method: string;
  url: string;
  token?: string;
  companyId?: string;
  body?: any;
  idemKey?: string;
}) {
  const headers: Record<string, string> = {};
  if (opts.token) headers['authorization'] = `Bearer ${opts.token}`;
  if (opts.companyId) headers['x-company-id'] = opts.companyId;
  if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(opts.method)) {
    headers['idempotency-key'] = opts.idemKey || `idem-${crypto.randomUUID()}`;
    headers['content-type'] = 'application/json';
  }

  return new Request(opts.url, {
    method: opts.method,
    headers,
    body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
  });
}
