import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { POST as createResource, GET as getList } from '../../src/app/api/v2/r/[resource]/route';
import { PATCH as updateResource } from '../../src/app/api/v2/r/[resource]/[id]/route';
import { createW4Env, destroyW4Env, hrRequest, type W4Env } from './fixtures/w4_h_env';

describe('W4 departments resource (app.org_unit)', () => {
  let env: W4Env;
  let devDeptId: string;

  beforeAll(async () => {
    env = await createW4Env();
  });

  afterAll(async () => {
    await destroyW4Env(env);
  });

  const countOrgUnits = async (companyId: string) => {
    const res = await env.admin.query(
      `SELECT count(*)::int AS cnt FROM app.org_unit WHERE company_id = $1`,
      [companyId]
    );
    return Number(res.rows[0].cnt);
  };

  it('(a) POST { name: "개발팀" } -> 201, name "개발팀", code starts with "DEPT_"', async () => {
    const res = await createResource(
      hrRequest(env, 'r/departments', { name: '개발팀' }),
      { params: Promise.resolve({ resource: 'departments' }) }
    );

    expect(res.status).toBe(201);
    const body = await res.json();
    expect(body.name).toBe('개발팀');
    expect(body.code).toBeDefined();
    expect(body.code).toMatch(/^DEPT_/);
    devDeptId = body.id;
  });

  it('(b) POST { name: "영업팀", head_member_id: <memberAId> } -> 201 and head_member_id saved', async () => {
    const res = await createResource(
      hrRequest(env, 'r/departments', {
        name: '영업팀',
        head_member_id: env.seed.memberAId,
      }),
      { params: Promise.resolve({ resource: 'departments' }) }
    );

    expect(res.status).toBe(201);
    const body = await res.json();
    expect(body.name).toBe('영업팀');
    expect(body.head_member_id).toBe(env.seed.memberAId);
  });

  it('(c) POST { dept_name: "개발팀" } -> 400 (strict schema, row count invariant)', async () => {
    const beforeCount = await countOrgUnits(env.seed.companyAId);

    const res = await createResource(
      hrRequest(env, 'r/departments', { dept_name: '개발팀' }),
      { params: Promise.resolve({ resource: 'departments' }) }
    );

    expect(res.status).toBe(400);
    const afterCount = await countOrgUnits(env.seed.companyAId);
    expect(afterCount).toBe(beforeCount);
  });

  it('(d) POST {} -> 400 (name is required, row count invariant)', async () => {
    const beforeCount = await countOrgUnits(env.seed.companyAId);

    const res = await createResource(
      hrRequest(env, 'r/departments', {}),
      { params: Promise.resolve({ resource: 'departments' }) }
    );

    expect(res.status).toBe(400);
    const afterCount = await countOrgUnits(env.seed.companyAId);
    expect(afterCount).toBe(beforeCount);
  });

  it('(e) PATCH name change -> 200 and row_version incremented', async () => {
    const res = await updateResource(
      hrRequest(
        env,
        `r/departments/${devDeptId}`,
        { name: '개발운영팀', row_version: 1 },
        { method: 'PATCH' }
      ),
      { params: Promise.resolve({ resource: 'departments', id: devDeptId }) }
    );

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.name).toBe('개발운영팀');
    expect(Number(body.row_version)).toBeGreaterThan(1);
  });

  it('(f) company B user GET list does not contain company A departments', async () => {
    const res = await getList(
      hrRequest(env, 'r/departments', undefined, {
        token: env.tokenB,
        company: env.seed.companyBId,
        method: 'GET',
      }),
      { params: Promise.resolve({ resource: 'departments' }) }
    );

    expect(res.status).toBe(200);
    const body = await res.json();
    const deptIds = (body.rows ?? []).map((r: any) => r.id);
    expect(deptIds).not.toContain(devDeptId);
    for (const row of body.rows ?? []) {
      expect(row.company_id).toBe(env.seed.companyBId);
      expect(row.name).not.toBe('개발운영팀');
      expect(row.name).not.toBe('영업팀');
    }
  });
});
