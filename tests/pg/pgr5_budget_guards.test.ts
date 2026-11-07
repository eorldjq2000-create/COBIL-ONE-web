import crypto from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { getPool } from '../../src/server/db/pool';
import { withRequest } from '../../src/server/db/withRequest';
import { POST } from '../../src/app/api/v2/engines/budget/run/route';
import { makeReq } from './fixtures/pgr3_0_fixture';
import { budget, callBudget, closeBudgetDb, initBudgetDb, snapshotCount, type BudgetEnv } from './fixtures/pgr5_budget_db';
import { card, isolateAccount } from './fixtures/pgr5_budget_sources';

describe('PGR5 database guards and failure atomicity', () => {
  let env: BudgetEnv;
  beforeAll(async () => { env = await initBudgetDb(); });
  afterAll(async () => { await closeBudgetDb(env); });

  it('requires the idempotency key and authenticated approve access', async () => {
    const input = await budget(env), count = await snapshotCount(env);
    const req = makeReq({ method: 'POST', url: '/api/v2/engines/budget/run', token: env.token,
      companyId: env.seed.companyAId, body: { budget_id: input.id, period_no: 5 } });
    req.headers.delete('idempotency-key');
    expect((await POST(req)).status).toBe(400);
    expect((await callBudget(env, { token: 'invalid', body: { budget_id: input.id, period_no: 5 } })).status).toBe(401);
    expect(await snapshotCount(env)).toBe(count);
  });

  it('rejects the same idempotency key with a different body', async () => {
    const first = await budget(env), second = await budget(env), key = crypto.randomUUID();
    const count = await snapshotCount(env);
    expect((await callBudget(env, { key, body: { budget_id: first.id, period_no: 5 } })).status).toBe(201);
    expect((await callBudget(env, { key, body: { budget_id: second.id, period_no: 5 } })).status).toBe(409);
    expect(await snapshotCount(env)).toBe(count + 1);
  });

  it('protects the finalized snapshot from DML and hides it without begin_request', async () => {
    const input = await budget(env);
    const result = await callBudget(env, { body: { budget_id: input.id, period_no: 5 } });
    expect(result.status).toBe(201);
    const id = result.body.snapshot.id;
    await expect(env.admin.query('UPDATE app.budget_snapshot SET actual_amount_krw=1 WHERE id=$1', [id])).rejects.toMatchObject({ code: 'P0001' });
    await expect(withRequest({ user_id: env.seed.userAId, companyId: env.seed.companyAId }, client =>
      client.query('UPDATE app.budget_snapshot SET actual_amount_krw=1 WHERE id=$1', [id]))).rejects.toMatchObject({ code: '42501' });
    expect((await getPool().query('SELECT id FROM app.budget_snapshot')).rows).toHaveLength(0);
    const row = await env.admin.query('SELECT actual_amount_krw FROM app.budget_snapshot WHERE id=$1', [id]);
    expect(row.rows[0].actual_amount_krw).toBe('0');
  });

  it('rolls back result, idempotency row, and document sequence when auditing fails', async () => {
    const input = await budget(env), key = crypto.randomUUID(), count = await snapshotCount(env);
    const before = await env.admin.query("SELECT next_value FROM app.document_sequence WHERE document_type='BGT' AND company_id=$1", [env.seed.companyAId]);
    await env.admin.query(`CREATE FUNCTION app.pgr5_budget_fail_audit() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN IF new.resource_type='budget_snapshot' THEN RAISE check_violation USING MESSAGE='private audit failure detail'; END IF; RETURN new; END; $$`);
    await env.admin.query(`CREATE TRIGGER pgr5_budget_fail_audit BEFORE INSERT ON app.audit_event
      FOR EACH ROW EXECUTE FUNCTION app.pgr5_budget_fail_audit()`);
    try {
      const result = await callBudget(env, { key, body: { budget_id: input.id, period_no: 5 } });
      expect(result.status).toBe(409);
      expect(JSON.stringify(result.body)).not.toContain('private audit failure detail');
      expect(await snapshotCount(env)).toBe(count);
      const pending = await env.admin.query("SELECT count(*)::int AS count FROM app.outbox_event WHERE topic='idempotency' AND status='PENDING'");
      expect(pending.rows[0].count).toBe(0);
      const after = await env.admin.query("SELECT next_value FROM app.document_sequence WHERE document_type='BGT' AND company_id=$1", [env.seed.companyAId]);
      expect(after.rows).toEqual(before.rows);
    } finally {
      await env.admin.query('DROP TRIGGER pgr5_budget_fail_audit ON app.audit_event');
      await env.admin.query('DROP FUNCTION app.pgr5_budget_fail_audit()');
    }
  });

  it('rejects a closed accounting period and an accounting module lock without writes', async () => {
    const input = await budget(env), count = await snapshotCount(env);
    await env.admin.query("UPDATE app.accounting_period SET status='CLOSED' WHERE id=$1", [env.period]);
    expect((await callBudget(env, { body: { budget_id: input.id, period_no: 5 } })).status).toBe(409);
    await env.admin.query("UPDATE app.accounting_period SET status='OPEN' WHERE id=$1", [env.period]);
    const lock = await env.admin.query(`INSERT INTO app.module_closing_lock
      (company_id,module_type,lock_year_month) VALUES ($1,'ACCOUNTING','2026-05-01') RETURNING id`, [env.seed.companyAId]);
    try {
      expect((await callBudget(env, { body: { budget_id: input.id, period_no: 5 } })).status).toBe(409);
      expect(await snapshotCount(env)).toBe(count);
    } finally { await env.admin.query('UPDATE app.module_closing_lock SET is_locked=false WHERE id=$1', [lock.rows[0].id]); }
  });

  it('rejects malformed company policy rather than disabling control', async () => {
    const input = await budget(env), count = await snapshotCount(env);
    const setting = await env.admin.query(`INSERT INTO app.company_setting
      (company_id,setting_key,value,effective_from)
      VALUES ($1,'budget_control','false',clock_timestamp()-interval '1 hour') RETURNING id`, [env.seed.companyAId]);
    try {
      const result = await callBudget(env, { body: { budget_id: input.id, period_no: 5 } });
      expect(result.status).toBe(409);
      expect(result.body.error.code).toBe('INVALID_BUDGET_POLICY');
      expect(await snapshotCount(env)).toBe(count);
    } finally { await env.admin.query('UPDATE app.company_setting SET effective_to=clock_timestamp() WHERE id=$1', [setting.rows[0].id]); }
  });

  it('fails closed for unclassified spending and does not expose SQL or raw errors', async () => {
    const local = await isolateAccount(env), input = await budget(local), count = await snapshotCount(env);
    const tx = await card(local, '100');
    await env.admin.query('UPDATE app.card_transaction SET account_id=NULL WHERE id=$1', [tx]);
    const result = await callBudget(env, { body: { budget_id: input.id, period_no: 5 } });
    expect(result.status).toBe(409);
    expect(result.body.error.code).toBe('UNMAPPED_SPENDING');
    expect(JSON.stringify(result.body)).not.toMatch(/SELECT|INSERT|postgres|merchant_name|card_token|provider_transaction/);
    expect(await snapshotCount(env)).toBe(count);
  });
});
