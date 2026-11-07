import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { POST } from '../../src/app/api/v2/engines/crp/run/route';
import { initCrpEnv, closeCrpEnv, scenario, request, bodyFor, counts, type CrpEnv } from './fixtures/pgr5_crp_env';

describe('PGR5 CRP immutable results and fail-closed inputs', () => {
  let env: CrpEnv;
  beforeAll(async () => { env = await initCrpEnv(); });
  afterAll(async () => { await closeCrpEnv(env); });

  it.each(['FROZEN', 'RELEASED', 'POSTED', 'CLOSED'])('protects %s result and its loads', async (status) => {
    const sc = await scenario(env);
    const res = await POST(request(env, sc, bodyFor(sc)));
    expect(res.status).toBe(201);
    const { id } = await res.json();
    await env.admin.query(`UPDATE app.crp_run SET status=$2 WHERE id=$1`, [id, status]);
    const before = await counts(env);
    expect((await POST(request(env, sc, bodyFor(sc)))).status).toBe(409);
    await expect(env.admin.query(`UPDATE app.crp_run SET input_snapshot=NULL WHERE id=$1`, [id]))
      .rejects.toMatchObject({ code: '23514' });
    await expect(env.admin.query(`UPDATE app.crp_load SET load_minutes=0 WHERE crp_run_id=$1`, [id]))
      .rejects.toMatchObject({ code: '23514' });
    await expect(env.admin.query(`INSERT INTO app.crp_load
      (company_id,branch_id,crp_run_id,work_center_id,bucket_date,capacity_minutes,load_minutes)
      VALUES ($1,$2,$3,$4,'2026-11-09',0,0)`, [env.seed.companyAId, sc.branchId, id, sc.centerId]))
      .rejects.toMatchObject({ code: '23514' });
    expect(await counts(env)).toEqual(before);
  });

  it('does not treat unconfirmed or cancelled MRP as a confirmed source', async () => {
    const sc = await scenario(env);
    await env.admin.query(`UPDATE app.mrp_run SET status='CALCULATED' WHERE id=$1`, [sc.mrpId]);
    const before = await counts(env);
    expect((await POST(request(env, sc, bodyFor(sc)))).status).toBe(409);
    await env.admin.query(`UPDATE app.mrp_run SET status='RELEASED',cancelled_at=now(),
      cancelled_by=$2,cancel_reason='test' WHERE id=$1`, [sc.mrpId, env.seed.memberAId]);
    expect((await POST(request(env, sc, bodyFor(sc)))).status).toBe(404);
    expect(await counts(env)).toEqual(before);
  });

  it('refuses missing routing operations and never writes a zero-load success', async () => {
    const sc = await scenario(env);
    await env.admin.query(`UPDATE app.routing_operation SET cancelled_at=now(),
      cancelled_by=$2,cancel_reason='test' WHERE routing_id=$1`, [sc.routingId, env.seed.memberAId]);
    const before = await counts(env);
    const res = await POST(request(env, sc, bodyFor(sc)));
    expect(res.status).toBe(409);
    expect((await res.json()).error.code).toBe('CRP_INPUT_INVALID');
    expect(await counts(env)).toEqual(before);
  });

  it('refuses unknown production actions and negative quantities instead of silently ignoring them', async () => {
    const sc = await scenario(env);
    const before = await counts(env);
    await env.admin.query(`UPDATE app.mrp_requirement SET proposed_action='UNRECOGNIZED' WHERE id=$1`, [sc.requirementId]);
    expect((await POST(request(env, sc, bodyFor(sc)))).status).toBe(409);
    await env.admin.query(`UPDATE app.mrp_requirement SET proposed_action='PRODUCE',net_quantity=-1 WHERE id=$1`, [sc.requirementId]);
    expect((await POST(request(env, sc, bodyFor(sc)))).status).toBe(409);
    expect(await counts(env)).toEqual(before);
  });

  it('rolls back the run, loads, audit and idempotency record when a load insert fails', async () => {
    const sc = await scenario(env);
    await env.admin.query(`ALTER TABLE app.crp_load ADD CONSTRAINT test_crp_reject
      CHECK(work_center_id <> '${sc.centerId}'::uuid)`);
    try {
      const before = await counts(env);
      const response = await POST(request(env, sc, bodyFor(sc)));
      expect(response.status).toBe(409);
      const text = await response.text();
      expect(text).not.toMatch(/test_crp_reject|INSERT|constraint|postgres/i);
      expect(await counts(env)).toEqual(before);
    } finally {
      await env.admin.query(`ALTER TABLE app.crp_load DROP CONSTRAINT test_crp_reject`);
    }
  });

  it('blocks cached response reuse in another branch', async () => {
    const sc = await scenario(env);
    const other = await scenario(env);
    const key = 'same-key-different-branch';
    expect((await POST(request(env, sc, bodyFor(sc), { key }))).status).toBe(201);
    const before = await counts(env);
    expect((await POST(request(env, other, bodyFor(sc), { key }))).status).toBe(409);
    expect(await counts(env)).toEqual(before);
  });
});
