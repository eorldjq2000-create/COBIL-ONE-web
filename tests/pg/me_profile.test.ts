import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Client } from 'pg';
import { randomUUID, randomBytes } from 'node:crypto';
import { migrate } from '../../scripts/db/migrate.mjs';
import { seedTestData, type SeedData } from './fixtures/seed';
import { setupAuthEnv, createTestToken } from './fixtures/pgr2a_seed';
import { setPool, closePool } from '../../src/server/db/pool';
import { GET } from '../../src/app/api/v2/me/route';
import { DELETE as clearSession } from '../../src/app/api/v2/me/session/route';

describe('PGR14 /me: 실제 프로필·구독·최소 공개 열', () => {
  const database = `cobil_pgtest_me_profile_${randomBytes(4).toString('hex')}`;
  const config = { host: '127.0.0.1', port: 5432, user: 'postgres' };
  const originalEnv = { ...process.env };
  let seed: SeedData;
  let admin: Client;
  const grade = randomUUID();
  const subscription = randomUUID();
  const plan = randomUUID();
  const billing = randomUUID();
  const invoice = randomUUID();
  const employee = randomUUID();

  beforeAll(async () => {
    await setupAuthEnv();
    const cluster = new Client({ ...config, database: 'postgres' });
    await cluster.connect();
    await cluster.query(`CREATE DATABASE ${database}`);
    await cluster.end();
    await migrate({ database, pgConfig: config });
    setPool({ database });
    admin = new Client({ ...config, database });
    await admin.connect();
    seed = await seedTestData(admin);
    const company = seed.companyAId;
    await admin.query(`INSERT INTO app.role_grade (id, company_id, code, rank_no, name)
      VALUES ($1,$2,'LEAD',80,'지점장')`, [grade, company]);
    await admin.query(`UPDATE app.permission_grant SET role_grade_id=$1
      WHERE company_id=$2 AND member_id=$3`, [grade, company, seed.memberAId]);
    await admin.query(`INSERT INTO app.employee
      (id,company_id,member_id,branch_id,employee_no,name,hired_on,resident_id_ciphertext,resident_id_hmac)
      VALUES ($1,$2,$3,$4,'ME-001','내 직원','2026-01-01',decode('abcd','hex'),decode('efab','hex'))`,
    [employee, company, seed.memberAId, seed.branchAId]);
    await admin.query(`INSERT INTO app.billing_account (id,company_id) VALUES ($1,$2)`, [billing, company]);
    await admin.query(`INSERT INTO app.plan_version
      (id,company_id,plan_code,version_no,price_krw,features,valid_from)
      VALUES ($1,$2,'COMPANY_10',1,10000,'{"maxStaff":10,"maxLists":500}','2026-01-01')`, [plan, company]);
    await admin.query(`INSERT INTO app.subscription
      (id,company_id,billing_account_id,plan_version_id,starts_on,ends_on,status)
      VALUES ($1,$2,$3,$4,CURRENT_DATE-1,CURRENT_DATE+30,'ACTIVE')`, [subscription, company, billing, plan]);
    await admin.query(`INSERT INTO app.entitlement
      (company_id,subscription_id,feature_code,valid_from,valid_to)
      VALUES ($1,$2,'hr',clock_timestamp()-interval '1 day',clock_timestamp()+interval '30 days')`, [company, subscription]);
    await admin.query(`INSERT INTO app.subscription_invoice
      (id,company_id,invoice_no,subscription_id,billing_period_start,billing_period_end,amount_krw,tax_amount_krw,status)
      VALUES ($1,$2,'ME-INV',$3,CURRENT_DATE-1,CURRENT_DATE+30,10000,1000,'PAID')`, [invoice, company, subscription]);
    await admin.query(`INSERT INTO app.payment
      (company_id,subscription_invoice_id,provider,provider_payment_id,amount_krw,paid_at,status)
      VALUES ($1,$2,'LOCAL','ME-PAY',11000,clock_timestamp(),'PAID')`, [company, invoice]);
    await admin.query(`INSERT INTO app.token_ledger
      (company_id,event_type,amount,source_type,source_id,idempotency_key)
      VALUES ($1,'GRANT',1500,'LOCAL',$2,'me-profile-tokens')`, [company, randomUUID()]);
    await admin.query(`INSERT INTO app.token_hold (company_id,member_id,purpose,amount,status)
      VALUES ($1,$2,'LOCAL',100,'HELD')`, [company, seed.memberAId]);
  });

  afterAll(async () => {
    await admin?.end();
    await closePool();
    process.env = originalEnv;
    const cluster = new Client({ ...config, database: 'postgres' });
    await cluster.connect();
    await cluster.query(`DROP DATABASE IF EXISTS ${database} WITH (FORCE)`);
    await cluster.end();
  });

  async function request(userId: string, headers: Record<string, string> = {}, aal = 'aal2') {
    const token = await createTestToken(userId, { aal });
    return GET(new Request('http://localhost/api/v2/me', {
      headers: { authorization: `Bearer ${token}`, ...headers },
    }));
  }

  it('회사·지점·등급·자신의 권한과 구독·결제·AI 가용잔액을 채운다', async () => {
    const response = await request(seed.userAId);
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.currentCompanyId).toBe(seed.companyAId);
    expect(body.companies).toEqual([expect.objectContaining({ id: seed.companyAId, name: '테스트회사A' })]);
    expect(body.profile.company).toMatchObject({ id: seed.companyAId, name: '테스트회사A' });
    expect(body.profile.company.code).toMatch(/^CO_A_/);
    expect(body.profile.member).toMatchObject({ id: seed.memberAId, name: '담당자A' });
    expect(body.profile.grade).toEqual({ code: 'LEAD', name: '지점장', rank: 80 });
    expect(body.profile.branches).toEqual([expect.objectContaining({ id: seed.branchAId, name: '본점' })]);
    expect(body.profile.permissions).toContainEqual(expect.objectContaining({ action: '*', resource: '*', scope: 'COMPANY' }));
    expect(body.profile.employee).toMatchObject({ id: employee, code: 'ME-001', branchId: seed.branchAId });
    expect(body.profile.subscription).toMatchObject({ status: 'ACTIVE', planCode: 'COMPANY_10', paymentStatus: 'PAID', maxStaff: 10, maxLists: 500 });
    expect(body.profile.subscription.modules.hr.status).toBe('ACTIVE');
    expect(body.profile.aiTokenBalance).toBe(1400);
    expect(body.aal).toBe('aal2');
    expect(body.requiresMfa).toBe(true);
    expect(response.headers.get('cache-control')).toContain('no-store');
    expect(response.headers.get('set-cookie')).toMatch(/cobil_auth_token=.*; Path=\/; HttpOnly; SameSite=Lax; Max-Age=\d+/);
  });

  it('민감 열·다른 회사의 이름·직원은 응답에 없다', async () => {
    const response = await request(seed.userAId);
    const body = await response.text();
    expect(body).not.toMatch(/ciphertext|hmac|password|private_key|billing_email|resident_id/);
    expect(body).not.toContain(seed.companyBId);
    expect(body).not.toContain('테스트회사B');
    expect(body).not.toContain(seed.memberBId);
  });

  it('선택한 회사가 다른 사용자 회사이면 403', async () => {
    expect((await request(seed.userAId, { 'x-company-id': seed.companyBId })).status).toBe(403);
  });

  it.each(['null', ' ', 'bad', `${randomUUID()},${randomUUID()}`])('변형 회사 헤더 %j는 400', async (value) => {
    expect((await request(seed.userAId, { 'x-company-id': value })).status).toBe(400);
  });

  it('aal1도 MFA 안내에 필요한 프로필을 받되 단계는 승급하지 않는다', async () => {
    const response = await request(seed.userAId, {}, 'aal1');
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ aal: 'aal1', requiresMfa: true });
  });

  it('지점 권한자는 허용 지점만 받는다', async () => {
    const response = await request(seed.userNoPermId);
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.profile.companyWide).toBe(false);
    expect(body.profile.branches.map((branch: { id: string }) => branch.id)).toEqual([seed.branchAId]);
    expect(body.profile.permissions).toHaveLength(1);
    expect(body.profile.permissions[0].resource).toBe('placeholder');
  });

  it('여러 회사 소속은 목록과 명시적으로 선택한 회사만 프로필에 반영한다', async () => {
    const member = randomUUID();
    await admin.query(`INSERT INTO app.member (id,company_id,auth_user_id,display_name)
      VALUES ($1,$2,$3,'두 번째 소속')`, [member, seed.companyBId, seed.userAId]);
    await admin.query(`INSERT INTO app.membership (company_id,member_id,valid_from,status)
      VALUES ($1,$2,CURRENT_DATE,'ACTIVE')`, [seed.companyBId, member]);
    const response = await request(seed.userAId, { 'x-company-id': seed.companyBId });
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.companies).toHaveLength(2);
    expect(body.currentCompanyId).toBe(seed.companyBId);
    expect(body.profile.company.id).toBe(seed.companyBId);
    expect(body.profile.member.id).toBe(member);
    expect(body.profile.subscription).toBeNull();
    expect(body.profile.permissions).toEqual([]);
  });

  it('인증 헤더가 없으면 401', async () => {
    expect((await GET(new Request('http://localhost/api/v2/me'))).status).toBe(401);
  });

  it('세션 쿠키 만료에도 인증·출처·멱등성 키가 필요하다', async () => {
    const url = 'http://localhost/api/v2/me/session';
    expect((await clearSession(new Request(url, { method: 'DELETE' }))).status).toBe(401);
    const token = await createTestToken(seed.userAId);
    const headers = { authorization: `Bearer ${token}`, 'x-cobil-session': 'clear', 'idempotency-key': randomUUID() };
    expect((await clearSession(new Request(url, { method: 'DELETE', headers: { ...headers, origin: 'https://other.example.test' } }))).status).toBe(403);
    expect((await clearSession(new Request(url, { method: 'DELETE', headers: { ...headers, 'idempotency-key': '' } }))).status).toBe(400);
    const response = await clearSession(new Request(url, { method: 'DELETE', headers }));
    expect(response.status).toBe(204);
    expect(response.headers.get('set-cookie')).toContain('cobil_auth_token=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0');
  });
});
