import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import crypto from 'node:crypto';
import { POST } from '../../src/app/api/v2/engines/crp/run/route';
import { GET } from '../../src/app/api/v2/engines/crp/[id]/route';
import { initCrpEnv, closeCrpEnv, scenario, request, bodyFor, counts, type CrpEnv } from './fixtures/pgr5_crp_env';

describe('PGR5 CRP atomic API', () => {
  let env: CrpEnv;
  beforeAll(async () => { env = await initCrpEnv(); });
  afterAll(async () => { await closeCrpEnv(env); });

  it('calculates the legacy 1600/2040/78 vector and snapshots inputs without double counting converted proposals', async () => {
    const sc = await scenario(env);
    const res = await POST(request(env, sc, bodyFor(sc)));
    expect(res.status).toBe(201);
    const data = await res.json();
    expect(data).toMatchObject({ status: 'CALCULATED', rows_written: { crp_run: 1, crp_load: 1 },
      summary: { load_minutes: '1600', capacity_minutes: '2040', overloaded_buckets: 0 } });
    const row = (await env.admin.query(`SELECT * FROM app.crp_load WHERE crp_run_id=$1`, [data.id])).rows[0];
    expect(row).toMatchObject({ work_center_id: sc.centerId, load_minutes: '1600.0000',
      capacity_minutes: '2040.0000', overloaded: false });
    const run = (await env.admin.query(`SELECT * FROM app.crp_run WHERE id=$1`, [data.id])).rows[0];
    expect(run.algorithm_version).toBe('crp-pg-v1');
    expect(run.basis_at).toBeInstanceOf(Date);
    expect(run.input_snapshot.source.input_snapshot).toEqual({ bom_version: 'R1' });
    expect(run.input_snapshot.plans.map((p: { quantity: string }) => p.quantity)).toEqual(['600.000000', '200.000000']);
    const detail = await GET(request(env, sc, undefined, { method: 'GET', path: data.id }),
      { params: Promise.resolve({ id: data.id }) });
    expect(detail.status).toBe(200);
    const read = await detail.json();
    expect(read.loads[0]).toMatchObject({ utilization_pct: '78', bucket_date: '2026-11-02' });
    expect(read.input_snapshot).toBeUndefined();
    expect((await env.admin.query(`SELECT count(*)::int AS n FROM app.audit_event
      WHERE resource_type IN ('crp_run','crp_load') AND resource_id IN ($1,$2)`, [data.id, row.id])).rows[0].n).toBe(3);
  });

  it('returns 409 on a repeated key, with exactly one result set', async () => {
    const sc = await scenario(env);
    const key = crypto.randomUUID();
    expect((await POST(request(env, sc, bodyFor(sc), { key }))).status).toBe(201);
    const before = await counts(env);
    expect((await POST(request(env, sc, bodyFor(sc), { key }))).status).toBe(409);
    expect(await counts(env)).toEqual(before);
  });

  it('serializes two different keys for the same source and period', async () => {
    const sc = await scenario(env);
    const before = await counts(env);
    const replies = await Promise.all([POST(request(env, sc, bodyFor(sc))), POST(request(env, sc, bodyFor(sc)))]);
    expect(replies.map((r) => r.status).sort()).toEqual([201, 409]);
    const after = await counts(env);
    expect(after.runs - before.runs).toBe(1);
    expect(after.loads - before.loads).toBe(1);
    expect(after.idem - before.idem).toBe(1);
  });

  it('denies members without approve permission with no writes', async () => {
    const sc = await scenario(env);
    await env.admin.query(
      `INSERT INTO app.permission_grant (id, company_id, member_id, action, resource_type, scope_type, scope_id, valid_from)
       VALUES ($1, $2, $3, 'read', 'placeholder', 'BRANCH', $4, clock_timestamp() - interval '1 hour')`,
      [crypto.randomUUID(), env.seed.companyAId, env.seed.memberNoPermId, sc.branchId]
    );
    const before = await counts(env);
    expect((await POST(request(env, sc, bodyFor(sc), { token: env.noPermToken }))).status).toBe(403);
    expect(await counts(env)).toEqual(before);
  });

  it('hides foreign-company sources and results', async () => {
    const sc = await scenario(env);
    const created = await POST(request(env, sc, bodyFor(sc)));
    const { id } = await created.json();
    const foreign = { ...sc, branchId: '' };
    const options = { companyId: env.seed.companyBId, token: env.otherToken };
    const before = await counts(env);
    expect((await POST(request(env, foreign, bodyFor(sc), options))).status).toBe(404);
    expect((await GET(request(env, foreign, undefined, { ...options, method: 'GET', path: id }),
      { params: Promise.resolve({ id }) })).status).toBe(404);
    expect(await counts(env)).toEqual(before);
  });

  it('rejects a source from a different branch even for a company administrator', async () => {
    const sc = await scenario(env);
    const other = await scenario(env);
    const before = await counts(env);
    expect((await POST(request(env, other, bodyFor(sc)))).status).toBe(404);
    expect(await counts(env)).toEqual(before);
  });
});
