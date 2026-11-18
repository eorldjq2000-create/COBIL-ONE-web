import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { GET as getResourceList, POST as createResource } from '../../src/app/api/v2/r/[resource]/route';
import { PATCH as updateResource } from '../../src/app/api/v2/r/[resource]/[id]/route';
import { POST as transitionResource } from '../../src/app/api/v2/r/[resource]/[id]/transition/route';
import { createW4Env, destroyW4Env, hrRequest, type W4Env } from './fixtures/w4_h_env';

describe('W4 H staff management pg integration: employees, departments, evaluation-cycles', () => {
  let env: W4Env;
  let employeeId: string;

  beforeAll(async () => {
    env = await createW4Env();
    employeeId = randomUUID();

    // Ensure dept_name generated column exists on org_unit if not present
    await env.admin.query(
      `ALTER TABLE app.org_unit ADD COLUMN IF NOT EXISTS dept_name text GENERATED ALWAYS AS (name) STORED;`
    );

    // Seed an employee in ONBOARDING status
    await env.admin.query(
      `INSERT INTO app.employee (id, company_id, branch_id, employee_no, name, hired_on, status, row_version)
       VALUES ($1, $2, $3, 'EMP-TEST-01', '홍길동', '2026-01-01', 'ONBOARDING', 1)`,
      [employeeId, env.seed.companyAId, env.seed.branchAId]
    );
  });

  afterAll(async () => {
    await destroyW4Env(env);
  });

  it('lists employees via GET /api/v2/r/employees', async () => {
    const res = await getResourceList(
      hrRequest(env, 'r/employees?limit=50'),
      { params: Promise.resolve({ resource: 'employees' }) }
    );
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(Array.isArray(body.rows)).toBe(true);
    expect(body.rows.length).toBeGreaterThan(0);
    expect(body.rows.some((r: any) => r.id === employeeId)).toBe(true);
  });

  it('updates employee fields via PATCH /api/v2/r/employees/[id]', async () => {
    const res = await updateResource(
      hrRequest(
        env,
        `r/employees/${employeeId}`,
        {
          name: '홍길동_개명',
          row_version: 1,
        },
        { method: 'PATCH' }
      ),
      { params: Promise.resolve({ resource: 'employees', id: employeeId }) }
    );
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.name).toBe('홍길동_개명');
  });

  it('lists departments via GET /api/v2/r/departments', async () => {
    const res = await getResourceList(
      hrRequest(env, 'r/departments?limit=50'),
      { params: Promise.resolve({ resource: 'departments' }) }
    );
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(Array.isArray(body.rows)).toBe(true);
  });

  it('creates and lists evaluation cycles via /api/v2/r/evaluation-cycles', async () => {
    const createRes = await createResource(
      hrRequest(env, 'r/evaluation-cycles', {
        name: '2026 상반기 MBO 평가',
        starts_on: '2026-01-01',
        ends_on: '2026-06-30',
      }),
      { params: Promise.resolve({ resource: 'evaluation-cycles' }) }
    );
    expect(createRes.status).toBe(201);
    const created = await createRes.json();
    expect(created.name).toBe('2026 상반기 MBO 평가');

    const listRes = await getResourceList(
      hrRequest(env, 'r/evaluation-cycles?limit=50'),
      { params: Promise.resolve({ resource: 'evaluation-cycles' }) }
    );
    expect(listRes.status).toBe(200);
    const listBody = await listRes.json();
    expect(Array.isArray(listBody.rows)).toBe(true);
    expect(listBody.rows.some((c: any) => c.id === created.id)).toBe(true);
  });

  it('evaluation cycle 은 ACTIVE 로 생기고 CLOSED 로만 마감된다', async () => {
    const createRes = await createResource(
      hrRequest(env, 'r/evaluation-cycles', {
        name: '2026 하반기 MBO',
        starts_on: '2026-07-01',
        ends_on: '2026-12-31',
      }),
      { params: Promise.resolve({ resource: 'evaluation-cycles' }) }
    );
    expect(createRes.status).toBe(201);
    const body = await createRes.json();
    expect(body.status).toBe('ACTIVE');

    const transitionRes = await transitionResource(
      hrRequest(env, `r/evaluation-cycles/${body.id}/transition`, { from: 'ACTIVE', to: 'CLOSED' }),
      { params: Promise.resolve({ resource: 'evaluation-cycles', id: body.id }) }
    );
    expect(transitionRes.status).toBe(200);
    const transitionBody = await transitionRes.json();
    expect(transitionBody.status).toBe('CLOSED');

    const revertRes = await transitionResource(
      hrRequest(env, `r/evaluation-cycles/${body.id}/transition`, { from: 'CLOSED', to: 'ACTIVE' }),
      { params: Promise.resolve({ resource: 'evaluation-cycles', id: body.id }) }
    );
    expect(revertRes.status).not.toBe(200);

    const check = await env.admin.query('SELECT status FROM app.evaluation_cycle WHERE id = $1', [body.id]);
    expect(check.rows[0].status).toBe('CLOSED');
  });
});
