import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import * as jose from 'jose';
import { Client } from 'pg';
import crypto from 'node:crypto';
import { migrate } from '../../scripts/db/migrate.mjs';
import { seedTestData, SeedData } from './fixtures/seed';
import { setPool, closePool } from '../../src/server/db/pool';
import { initDefaultResources } from '../../src/server/resources';

import { POST as payrollRunPost } from '../../src/app/api/v2/engines/payroll/run/route';
import { POST as withholdingFilingRunPost } from '../../src/app/api/v2/engines/withholding/filing/run/route';
import { POST as bankrecRunPost } from '../../src/app/api/v2/engines/bankrec/run/route';
import { POST as exportsPost } from '../../src/app/api/v2/exports/route';
import { GET as resourceGet, POST as resourcePost } from '../../src/app/api/v2/r/[resource]/route';

describe('tests/pg/aal2_sensitive.test.ts — 민감 API 및 리소스 AAL2(MFA) 강제 검증', () => {
  const testDbName = `cobil_pgtest_aal2_${crypto.randomBytes(4).toString('hex')}`;
  const adminConfig = { host: '127.0.0.1', port: 5432, user: 'postgres' };
  let seed: SeedData;
  let seeder: Client;

  let publicKeyPem: string;
  let privateKey: jose.KeyLike;
  const testIssuer = 'https://auth.cobil.test';
  const testAudience = 'authenticated';

  beforeAll(async () => {
    const { publicKey, privateKey: privKey } = await jose.generateKeyPair('RS256');
    privateKey = privKey;
    publicKeyPem = await jose.exportSPKI(publicKey);

    process.env.AUTH_PUBLIC_KEY_PEM = publicKeyPem;
    process.env.SUPABASE_JWT_ISSUER = testIssuer;
    process.env.SUPABASE_JWT_AUD = testAudience;

    const admin = new Client({ ...adminConfig, database: 'postgres' });
    await admin.connect();
    await admin.query(`DROP DATABASE IF EXISTS ${testDbName} WITH (FORCE)`);
    await admin.query(`CREATE DATABASE ${testDbName}`);
    await admin.end();

    initDefaultResources();
    setPool({ database: testDbName });

    await migrate({ database: testDbName, pgConfig: adminConfig });

    seeder = new Client({ ...adminConfig, database: testDbName });
    await seeder.connect();
    seed = await seedTestData(seeder);
  });

  afterAll(async () => {
    await closePool();
    if (seeder) await seeder.end().catch(() => {});
    const admin = new Client({ ...adminConfig, database: 'postgres' });
    await admin.connect();
    await admin.query(`DROP DATABASE IF EXISTS ${testDbName} WITH (FORCE)`);
    await admin.end();
  });

  async function createToken(aal: 'aal1' | 'aal2', userId = seed.userAId) {
    return new jose.SignJWT({ email: 'userA@example.com', aal })
      .setProtectedHeader({ alg: 'RS256' })
      .setSubject(userId)
      .setAudience(testAudience)
      .setIssuer(testIssuer)
      .setIssuedAt()
      .setExpirationTime('1h')
      .sign(privateKey);
  }

  function makeReq(url: string, method: string, token: string, body?: any) {
    return new Request(url, {
      method,
      headers: {
        authorization: `Bearer ${token}`,
        'x-company-id': seed.companyAId,
        'idempotency-key': crypto.randomUUID(),
        'content-type': 'application/json',
      },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    });
  }

  it('급여 실행(payroll run) API: aal1 토큰은 403 MFA_REQUIRED, aal2 토큰은 통과', async () => {
    const aal1Token = await createToken('aal1');
    const aal2Token = await createToken('aal2');

    const payrollEmpId = crypto.randomUUID();
    const payrollRunId = crypto.randomUUID();
    const baseId = crypto.randomUUID();
    await seeder.query(
      `INSERT INTO app.employee (id, company_id, branch_id, employee_no, name, hired_on, status)
       VALUES ($1::uuid, $2, $3, $1::uuid::text, 'Payroll Emp', '2025-01-01', 'ACTIVE')`,
      [payrollEmpId, seed.companyAId, seed.branchAId]
    );
    await seeder.query(
      `INSERT INTO app.pay_component (id, company_id, branch_id, code, name, component_type, taxable, formula, valid_from)
       VALUES ($1::uuid, $2, $3, $4, $4, 'EARNING', true, $5, '2026-01-01')`,
      [baseId, seed.companyAId, seed.branchAId, `BASE_${payrollEmpId}`, JSON.stringify({ kind: 'FIXED', amount_krw: '3000000', employee_id: payrollEmpId })]
    );
    for (const type of ['PENSION', 'HEALTH', 'EMPLOYMENT']) {
      await seeder.query(
        `INSERT INTO app.insurance_profile (company_id, branch_id, employee_id, insurance_type, acquired_on)
         VALUES ($1, $2, $3, $4, '2025-01-01')`,
        [seed.companyAId, seed.branchAId, payrollEmpId, type]
      );
    }
    await seeder.query(
      `INSERT INTO app.payroll_run (id, company_id, branch_id, document_no, period_start, period_end, formula_version, input_snapshot)
       VALUES ($1::uuid, $2, $3, $1::uuid::text, '2026-02-01', '2026-02-28', 'payroll-2026-v1', $4)`,
      [payrollRunId, seed.companyAId, seed.branchAId, JSON.stringify({ employee_ids: [payrollEmpId] })]
    );

    const body = { payroll_run_id: payrollRunId };

    const res1 = await payrollRunPost(makeReq('http://localhost/api/v2/engines/payroll/run', 'POST', aal1Token, body));
    expect(res1.status).toBe(403);
    const json1 = await res1.json();
    expect(json1.error?.code).toBe('MFA_REQUIRED');

    const res2 = await payrollRunPost(makeReq('http://localhost/api/v2/engines/payroll/run', 'POST', aal2Token, body));
    expect(res2.status).toBe(200);
    const json2 = await res2.json();
    expect(json2.status).toBe('CALCULATED');
    expect(json2.run_id).toBe(payrollRunId);
    expect(json2.rows_written).toBeDefined();
  });

  it('원천징수 신고(withholding filing run) API: aal1 토큰은 403 MFA_REQUIRED, aal2 토큰은 통과', async () => {
    const aal1Token = await createToken('aal1');
    const aal2Token = await createToken('aal2');
    const body = { year_month: '2026-04' };

    const res1 = await withholdingFilingRunPost(makeReq('http://localhost/api/v2/engines/withholding/filing/run', 'POST', aal1Token, body));
    expect(res1.status).toBe(403);
    const json1 = await res1.json();
    expect(json1.error?.code).toBe('MFA_REQUIRED');

    const res2 = await withholdingFilingRunPost(makeReq('http://localhost/api/v2/engines/withholding/filing/run', 'POST', aal2Token, body));
    expect(res2.status).toBe(200);
    const json2 = await res2.json();
    expect(json2.success).toBe(true);
    expect(json2.period_month).toBe('2026-04');
    expect(json2.status).toBe('DRAFT');
    expect(json2.summary).toBeDefined();
  });

  it('은행대사 실행(bankrec run) API: aal1 토큰은 403 MFA_REQUIRED, aal2 토큰은 통과', async () => {
    const aal1Token = await createToken('aal1');
    const aal2Token = await createToken('aal2');

    const bankAccountId = crypto.randomUUID();
    await seeder.query(
      `INSERT INTO app.bank_account
       (id, company_id, branch_id, bank_code, account_ciphertext, account_hmac, masked_account)
       VALUES ($1, $2, $3, 'TEST', decode('01','hex'), decode($4,'hex'), '***')`,
      [bankAccountId, seed.companyAId, seed.branchAId, bankAccountId.replaceAll('-', '')]
    );

    const body = {
      bank_account_id: bankAccountId,
      from_date: '2026-10-01',
      to_date: '2026-10-31',
    };

    const res1 = await bankrecRunPost(makeReq('http://localhost/api/v2/engines/bankrec/run', 'POST', aal1Token, body));
    expect(res1.status).toBe(403);
    const json1 = await res1.json();
    expect(json1.error?.code).toBe('MFA_REQUIRED');

    const res2 = await bankrecRunPost(makeReq('http://localhost/api/v2/engines/bankrec/run', 'POST', aal2Token, body));
    expect(res2.status).toBe(201);
    const json2 = await res2.json();
    expect(json2.written).toBe(0);
    expect(json2.matched).toBe(0);
    expect(Array.isArray(json2.reconciliations)).toBe(true);
  });

  it('내보내기(exports) API: aal1 토큰은 403 MFA_REQUIRED, aal2 토큰은 통과', async () => {
    const aal1Token = await createToken('aal1');
    const aal2Token = await createToken('aal2');
    const body = { scope: { tables: ['party'] } };

    const res1 = await exportsPost(makeReq('http://localhost/api/v2/exports', 'POST', aal1Token, body));
    expect(res1.status).toBe(403);
    const json1 = await res1.json();
    expect(json1.error?.code).toBe('MFA_REQUIRED');

    const res2 = await exportsPost(makeReq('http://localhost/api/v2/exports', 'POST', aal2Token, body));
    expect(res2.status).toBe(201);
    const json2 = await res2.json();
    expect(json2.export_job).toBeDefined();
    expect(json2.export_job.id).toBeDefined();
    expect(json2.export_job.status).toBe('REQUESTED');
  });

  it('민감 리소스(employees) 범용 API: aal1 토큰은 403 MFA_REQUIRED, aal2 토큰은 통과', async () => {
    const aal1Token = await createToken('aal1');
    const aal2Token = await createToken('aal2');

    const ctx = { params: Promise.resolve({ resource: 'employees' }) };
    const res1 = await resourceGet(makeReq('http://localhost/api/v2/r/employees', 'GET', aal1Token), ctx);
    expect(res1.status).toBe(403);
    const json1 = await res1.json();
    expect(json1.error?.code).toBe('MFA_REQUIRED');

    const res2 = await resourceGet(makeReq('http://localhost/api/v2/r/employees', 'GET', aal2Token), ctx);
    expect(res2.status).toBe(200);
    const json2 = await res2.json();
    expect(Array.isArray(json2.rows)).toBe(true);
    expect(json2.offset).toBe(0);
    expect(json2.limit).toBe(50);
  });

  it('일상 업무 리소스(party-contacts) 범용 API: aal1 토큰으로 GET 200 성공 및 민감 열 제외 확인 (무마찰 + 열 보호)', async () => {
    await seeder.query(
      `INSERT INTO app.party_contact (company_id, party_id, name, email_ciphertext, phone_ciphertext, masked_contact, valid_from)
       VALUES ($1, $2, '담당자A', '\\x01020304', '\\x05060708', '010-****-5678', '2026-01-01')`,
      [seed.companyAId, seed.partyId]
    );

    const aal1Token = await createToken('aal1');
    const ctx = { params: Promise.resolve({ resource: 'party-contacts' }) };
    const res = await resourceGet(makeReq('http://localhost/api/v2/r/party-contacts', 'GET', aal1Token), ctx);
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.error?.code).not.toBe('MFA_REQUIRED');
    expect(Array.isArray(json.rows)).toBe(true);
    expect(json.rows.length).toBeGreaterThan(0);
    for (const row of json.rows) {
      expect(row.email_ciphertext).toBeUndefined();
      expect(row.phone_ciphertext).toBeUndefined();
      expect(row.email).toBeUndefined();
      expect(row.phone).toBeUndefined();
    }
  });
});
