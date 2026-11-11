import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { Client } from 'pg';
import crypto from 'node:crypto';
import {
  initTestDb,
  cleanupTestDb,
  adminConfig,
  createTestToken,
  makeReq,
  TestEnv,
} from './fixtures/pgr3_0_fixture';
import { initDefaultResources } from '../../src/server/resources';
import { GET as resourceGet } from '../../src/app/api/v2/r/[resource]/route';
import { PATCH as profilePatch } from '../../src/app/api/v2/hr/employees/[id]/profile/route';

describe('PGR66-STAFF employee profile and OEE tests', () => {
  let env: TestEnv;
  let empAId: string;
  let empBId: string;
  let aal2Token: string;
  let aal1Token: string;
  let noPermToken: string;
  let seeder: Client;

  beforeAll(async () => {
    initDefaultResources();
    env = await initTestDb('pgr66_emp');
    seeder = new Client({ ...adminConfig, database: env.testDbName });
    await seeder.connect();

    empAId = crypto.randomUUID();
    empBId = crypto.randomUUID();

    await seeder.query(
      `INSERT INTO app.employee (id, company_id, status, employee_no, name, hired_on)
       VALUES ($1, $2, 'ACTIVE', 'E66', '김직원', '2026-01-01')`,
      [empAId, env.seed.companyAId]
    );

    await seeder.query(
      `INSERT INTO app.employee (id, company_id, status, employee_no, name, hired_on)
       VALUES ($1, $2, 'ACTIVE', 'E66_B', '이직원', '2026-01-01')`,
      [empBId, env.seed.companyBId]
    );

    for (const act of ['update', 'read']) {
      await seeder.query(
        `INSERT INTO app.permission_grant (
          id, company_id, member_id, action, resource_type, scope_type, valid_from
        ) VALUES ($1, $2, $3, $4, 'employee', 'COMPANY', clock_timestamp() - interval '1 hour')`,
        [crypto.randomUUID(), env.seed.companyAId, env.seed.memberAId, act]
      );
    }

    aal2Token = await createTestToken(env.seed.userAId, { aal: 'aal2' });
    aal1Token = await createTestToken(env.seed.userAId, { aal: 'aal1' });
    noPermToken = await createTestToken(env.seed.userNoPermId, { aal: 'aal2' });
  });

  afterAll(async () => {
    if (seeder) await seeder.end();
    await cleanupTestDb(env?.testDbName);
  });

  it('P1: aal2, { rank: "과장", work_type: "프리랜서" } -> 200, DB updated', async () => {
    const req = makeReq({
      method: 'PATCH',
      url: `/api/v2/hr/employees/${empAId}/profile`,
      token: aal2Token,
      companyId: env.seed.companyAId,
      body: { rank: '과장', work_type: '프리랜서' },
      idemKey: crypto.randomUUID(),
    });
    const res = await profilePatch(req, { params: Promise.resolve({ id: empAId }) });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body).toMatchObject({ id: empAId, rank: '과장', work_type: '프리랜서' });

    const dbRes = await seeder.query('SELECT rank, work_type FROM app.employee WHERE id = $1', [empAId]);
    expect(dbRes.rows[0]).toEqual({ rank: '과장', work_type: '프리랜서' });
  });

  it('P2: GET /api/v2/r/employees returns rank and work_type', async () => {
    const req = makeReq({
      method: 'GET',
      url: '/api/v2/r/employees',
      token: aal2Token,
      companyId: env.seed.companyAId,
    });
    const res = await resourceGet(req, { params: Promise.resolve({ resource: 'employees' }) });
    expect(res.status).toBe(200);
    const body = await res.json();
    const target = body.rows.find((r: any) => r.id === empAId);
    expect(target).toBeDefined();
    expect(target.rank).toBe('과장');
    expect(target.work_type).toBe('프리랜서');
  });

  it('P3: { work_type: "알바" } only -> 200, rank is kept as "과장"', async () => {
    const req = makeReq({
      method: 'PATCH',
      url: `/api/v2/hr/employees/${empAId}/profile`,
      token: aal2Token,
      companyId: env.seed.companyAId,
      body: { work_type: '알바' },
      idemKey: crypto.randomUUID(),
    });
    const res = await profilePatch(req, { params: Promise.resolve({ id: empAId }) });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.work_type).toBe('알바');
    expect(body.rank).toBe('과장');

    const dbRes = await seeder.query('SELECT rank, work_type FROM app.employee WHERE id = $1', [empAId]);
    expect(dbRes.rows[0]).toEqual({ rank: '과장', work_type: '알바' });
  });

  it('P4: invalid rank/work_type/extra or empty -> 400 VALIDATION_ERROR', async () => {
    const invalidBodies = [
      { rank: '대표' },
      { rank: '회장' },
      { work_type: '정규직' },
      {},
      { rank: '과장', extra: 1 },
    ];
    for (const b of invalidBodies) {
      const req = makeReq({
        method: 'PATCH',
        url: `/api/v2/hr/employees/${empAId}/profile`,
        token: aal2Token,
        companyId: env.seed.companyAId,
        body: b,
        idemKey: crypto.randomUUID(),
      });
      const res = await profilePatch(req, { params: Promise.resolve({ id: empAId }) });
      expect(res.status).toBe(400);
      const data = await res.json();
      expect(data.error?.code || data.code).toBe('VALIDATION_ERROR');
    }
  });

  it('P5: aal1 -> 403 MFA_REQUIRED', async () => {
    const req = makeReq({
      method: 'PATCH',
      url: `/api/v2/hr/employees/${empAId}/profile`,
      token: aal1Token,
      companyId: env.seed.companyAId,
      body: { rank: '대리' },
      idemKey: crypto.randomUUID(),
    });
    const res = await profilePatch(req, { params: Promise.resolve({ id: empAId }) });
    expect(res.status).toBe(403);
    const data = await res.json();
    expect(data.error?.code || data.code).toBe('MFA_REQUIRED');
  });

  it('P6: noPerm -> 403', async () => {
    const req = makeReq({
      method: 'PATCH',
      url: `/api/v2/hr/employees/${empAId}/profile`,
      token: noPermToken,
      companyId: env.seed.companyAId,
      body: { rank: '대리' },
      idemKey: crypto.randomUUID(),
    });
    const res = await profilePatch(req, { params: Promise.resolve({ id: empAId }) });
    expect(res.status).toBe(403);
  });

  it('P7: companyB employee id with companyA header -> 404 EMPLOYEE_NOT_FOUND', async () => {
    const req = makeReq({
      method: 'PATCH',
      url: `/api/v2/hr/employees/${empBId}/profile`,
      token: aal2Token,
      companyId: env.seed.companyAId,
      body: { rank: '대리' },
      idemKey: crypto.randomUUID(),
    });
    const res = await profilePatch(req, { params: Promise.resolve({ id: empBId }) });
    expect(res.status).toBe(404);
    const data = await res.json();
    expect(data.error?.code || data.code).toBe('EMPLOYEE_NOT_FOUND');
  });

  it('P8: Admin UPDATE app.employee SET rank = "회장" -> CHECK constraint violation', async () => {
    await expect(
      seeder.query("UPDATE app.employee SET rank = '회장' WHERE id = $1", [empAId])
    ).rejects.toThrow();
  });
});
