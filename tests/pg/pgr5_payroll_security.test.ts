import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';
import { POST } from '../../src/app/api/v2/engines/payroll/run/route';
import { GET } from '../../src/app/api/v2/engines/payroll/[id]/route';
import { makeReq } from './fixtures/pgr3_0_fixture';
import { setupPayroll, closePayroll, type PayrollEnv } from './fixtures/pgr5_payroll_env';
import { seedPayroll } from './fixtures/pgr5_payroll_seed';

describe('PGR5 payroll concurrency and trust boundaries', () => {
  let env: PayrollEnv;
  beforeAll(async () => { env = await setupPayroll(); });
  afterAll(async () => { await closePayroll(env); });
  const run = (id: string, key = randomUUID()) => POST(makeReq({
    method: 'POST', url: '/api/v2/engines/payroll/run', token: env.token,
    companyId: env.seed.companyAId, idemKey: key, body: { payroll_run_id: id },
  }));
  const count = async (id: string) => (await env.admin.query(
    `SELECT count(*) FROM app.payroll_result WHERE payroll_run_id = $1`, [id]
  )).rows[0].count;

  it.each(['CALCULATED', 'REVIEWED', 'FINALIZED', 'PAID', 'CANCELLED'])('rejects %s runs without writing', async (status) => {
    const seeded = await seedPayroll(env);
    await env.admin.query(`UPDATE app.payroll_run SET status = $2 WHERE id = $1`, [seeded.run, status]);
    expect((await run(seeded.run)).status).toBe(409);
    expect(await count(seeded.run)).toBe('0');
    expect((await env.admin.query(`SELECT status FROM app.payroll_run WHERE id = $1`, [seeded.run])).rows[0].status).toBe(status);
  });

  it('preserves existing finalized result rows and database immutability', async () => {
    const seeded = await seedPayroll(env);
    expect((await run(seeded.run)).status).toBe(200);
    await env.admin.query(`UPDATE app.payroll_run SET status = 'FINALIZED' WHERE id = $1`, [seeded.run]);
    const before = (await env.admin.query(`SELECT * FROM app.payroll_result WHERE payroll_run_id = $1`, [seeded.run])).rows;
    expect((await run(seeded.run)).status).toBe(409);
    expect((await env.admin.query(`SELECT * FROM app.payroll_result WHERE payroll_run_id = $1`, [seeded.run])).rows).toEqual(before);
    await expect(env.admin.query(`UPDATE app.payroll_result SET net_amount_krw = 1 WHERE id = $1`, [before[0].id])).rejects.toThrow();
  });

  it('rejects a closed month before any result is written', async () => {
    const seeded = await seedPayroll(env, { start: '2026-04-01', end: '2026-04-30' });
    await env.admin.query(`INSERT INTO app.module_closing_lock
      (company_id, module_type, lock_year_month) VALUES ($1, 'PAYROLL', '2026-04-01')`, [env.seed.companyAId]);
    expect((await run(seeded.run)).status).toBe(409);
    expect(await count(seeded.run)).toBe('0');
  });

  it('serializes different-key concurrent runs into one result set and one conflict', async () => {
    const seeded = await seedPayroll(env);
    const responses = await Promise.all([run(seeded.run), run(seeded.run)]);
    expect(responses.map((response) => response.status).sort()).toEqual([200, 409]);
    expect(await count(seeded.run)).toBe('1');
    const lines = await env.admin.query(`SELECT count(*) FROM app.payroll_result_line l
      JOIN app.payroll_result p ON p.id = l.payroll_result_id WHERE p.payroll_run_id = $1`, [seeded.run]);
    expect(lines.rows[0].count).toBe('12');
  });

  it('replays concurrent identical keys and rejects key reuse with a different run', async () => {
    const seeded = await seedPayroll(env);
    const key = randomUUID();
    const responses = await Promise.all([run(seeded.run, key), run(seeded.run, key)]);
    expect(responses.map((response) => response.status)).toEqual([200, 200]);
    expect(await responses[0].json()).toEqual(await responses[1].json());
    expect(await count(seeded.run)).toBe('1');
    const other = await seedPayroll(env);
    expect((await run(other.run, key)).status).toBe(409);
    expect(await count(other.run)).toBe('0');
  });

  it('never mixes another company run or employee into a calculation or read', async () => {
    const other = await seedPayroll(env, { company: env.seed.companyBId, branch: null });
    expect((await run(other.run)).status).toBe(404);
    const read = await GET(makeReq({ method: 'GET', url: `/api/v2/engines/payroll/${other.run}`,
      token: env.token, companyId: env.seed.companyAId }), { params: Promise.resolve({ id: other.run }) });
    expect(read.status).toBe(404);
    const own = await seedPayroll(env, { snapshot: { employee_ids: [other.employee] } });
    expect((await run(own.run)).status).toBe(400);
    expect(await count(other.run)).toBe('0');
    expect(await count(own.run)).toBe('0');
  });

  it('uses the actual run branch when checking branch-scoped permissions', async () => {
    const secondBranch = randomUUID();
    await env.admin.query(`INSERT INTO app.branch (id, company_id, code, name)
      VALUES ($1, $2, $1::uuid::text, 'Synthetic branch')`, [secondBranch, env.seed.companyAId]);
    await env.admin.query(`INSERT INTO app.permission_grant
      (company_id, member_id, action, resource_type, scope_type, scope_id, valid_from)
      VALUES ($1, $2, 'approve', 'payroll_result', 'BRANCH', $3, clock_timestamp() - interval '1 hour')`,
    [env.seed.companyAId, env.seed.memberNoPermId, env.seed.branchAId]);
    const other = await seedPayroll(env, { branch: secondBranch });
    const request = makeReq({ method: 'POST', url: '/api/v2/engines/payroll/run',
      token: env.noPermToken, companyId: env.seed.companyAId, body: { payroll_run_id: other.run } });
    request.headers.set('x-branch-id', env.seed.branchAId);
    expect((await POST(request)).status).toBe(404);
    expect(await count(other.run)).toBe('0');
    const own = await seedPayroll(env);
    const ownRequest = makeReq({ method: 'POST', url: '/api/v2/engines/payroll/run',
      token: env.noPermToken, companyId: env.seed.companyAId, body: { payroll_run_id: own.run } });
    ownRequest.headers.set('x-branch-id', env.seed.branchAId);
    expect((await POST(ownRequest)).status).toBe(200);
  });

  it('rolls back result headers, lines, audit and idempotency on an actual database write failure', async () => {
    const seeded = await seedPayroll(env);
    const key = randomUUID();
    const before = (await env.admin.query(`SELECT count(*) FROM app.audit_event`)).rows[0].count;
    await env.admin.query(`CREATE FUNCTION app.pgr5_payroll_reject_line() RETURNS trigger
      LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'synthetic database write rejection'; END $$`);
    await env.admin.query(`CREATE TRIGGER pgr5_payroll_reject_line BEFORE INSERT ON app.payroll_result_line
      FOR EACH ROW WHEN (NEW.basis_snapshot->>'code' = 'incomeTax')
      EXECUTE FUNCTION app.pgr5_payroll_reject_line()`);
    try {
      const response = await run(seeded.run, key);
      expect(response.status).toBe(500);
      expect(JSON.stringify(await response.json())).not.toMatch(/synthetic|rejection|P0001|INSERT|stack/);
      expect(await count(seeded.run)).toBe('0');
      expect((await env.admin.query(`SELECT count(*) FROM app.audit_event`)).rows[0].count).toBe(before);
      expect((await env.admin.query(`SELECT count(*) FROM app.outbox_event WHERE dedupe_key = $1`, [key])).rows[0].count).toBe('0');
      expect((await env.admin.query(`SELECT status FROM app.payroll_run WHERE id = $1`, [seeded.run])).rows[0].status).toBe('DRAFT');
    } finally {
      await env.admin.query(`DROP TRIGGER pgr5_payroll_reject_line ON app.payroll_result_line`);
      await env.admin.query(`DROP FUNCTION app.pgr5_payroll_reject_line()`);
    }
  });
});
