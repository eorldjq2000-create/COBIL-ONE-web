import { randomUUID } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { initW4, closeW4, counts, seedPending, readApprovalState, type W4Env } from './fixtures/w4_a_db';
import { callW4, decision, submission } from './fixtures/w4_a_api';
import { closePool, setPool } from '../../src/server/db/pool';

describe('W4 A atomicity: real HTTP, transactions and retries', () => {
  let env: W4Env;
  beforeEach(async () => { env = await initW4(); });
  afterEach(async () => { await closeW4(env); });

  it('rolls back final steps, actions, audits, signals and idempotency when completion has not joined', async () => {
    const pending = await seedPending(env, [{ rule: { type: 'MEMBER', member_id: env.memberBId } }]);
    const before = await counts(env);
    const state = await readApprovalState(env, pending.id);
    const order = await env.admin.query('SELECT status,row_version FROM app.purchase_order WHERE id=$1', [env.orderId]);
    const key = randomUUID();
    for (let attempt = 0; attempt < 2; attempt++) {
      const res = await callW4(env, 'act', decision(pending.id), { token: env.tokenB, key });
      expect(res.status).toBe(503);
      expect(res.body.error.code).toBe('APPROVAL_INTEGRATION_REQUIRED');
      expect(await counts(env)).toEqual(before);
      expect(await readApprovalState(env, pending.id)).toEqual(state);
      expect((await env.admin.query('SELECT status,row_version FROM app.purchase_order WHERE id=$1', [env.orderId])).rows).toEqual(order.rows);
    }
  });

  it('replays the same key once, rejects a changed body and prevents another key from repeating rejection', async () => {
    const pending = await seedPending(env);
    const key = randomUUID();
    const body = decision(pending.id, 1, 'REJECT');
    const first = await callW4(env, 'act', body, { token: env.tokenB, key });
    expect(first.status).toBe(200);
    const after = await counts(env);
    expect(await callW4(env, 'act', body, { token: env.tokenB, key })).toEqual(first);
    expect(await counts(env)).toEqual(after);
    const conflict = await callW4(env, 'act', decision(pending.id), { token: env.tokenB, key });
    expect(conflict.status).toBe(409);
    expect(conflict.body.error.code).toBe('CONFLICT');
    expect((await callW4(env, 'act', body, { token: env.tokenB })).status).toBe(409);
    expect(await counts(env)).toEqual(after);
    const state = await readApprovalState(env, pending.id);
    expect(state.actions.map(a => a.action)).toEqual(['REJECT']);
    expect(state.instances[0].status).toBe('REJECTED');
    expect((await env.admin.query('SELECT status FROM app.purchase_order WHERE id=$1', [env.orderId])).rows[0].status).toBe('DRAFT');
  });

  it('serializes simultaneous approvals with the same expected version', async () => {
    const pending = await seedPending(env);
    const responses = await Promise.all([
      callW4(env, 'act', decision(pending.id), { token: env.tokenB }),
      callW4(env, 'act', decision(pending.id), { token: env.tokenB }),
    ]);
    expect(responses.map(r => r.status).sort()).toEqual([200, 409]);
    expect(responses.find(r => r.status === 409)?.body.error.code).toBe('VERSION_CONFLICT');
    const state = await readApprovalState(env, pending.id);
    expect(state.actions.map(a => a.action)).toEqual(['APPROVE']);
    expect(state.instances[0].status).toBe('IN_PROGRESS');
  });

  it('serializes simultaneous final approvals and leaves no success when completion fails', async () => {
    const pending = await seedPending(env, [{ rule: { type: 'MEMBER', member_id: env.memberBId } }]);
    const before = await counts(env);
    const responses = await Promise.all([
      callW4(env, 'act', decision(pending.id), { token: env.tokenB }),
      callW4(env, 'act', decision(pending.id), { token: env.tokenB }),
    ]);
    expect(responses.map(r => r.status)).toEqual([503, 503]);
    expect(await counts(env)).toEqual(before);
    expect((await readApprovalState(env, pending.id)).actions).toHaveLength(0);
  });

  it.each(['APPROVE', 'REJECT'])('serializes %s against requester withdrawal', async action => {
    const pending = await seedPending(env);
    const responses = await Promise.all([
      callW4(env, 'act', decision(pending.id, 1, action), { token: env.tokenB }),
      callW4(env, 'act', decision(pending.id, 1, 'WITHDRAW')),
    ]);
    expect(responses.map(r => r.status).sort()).toEqual([200, 409]);
    const state = await readApprovalState(env, pending.id);
    expect(state.actions).toHaveLength(1);
    expect(state.instances[0].status).toBe(action === 'APPROVE'
      ? (state.actions[0].action === 'WITHDRAW' ? 'WITHDRAWN' : 'IN_PROGRESS')
      : (state.actions[0].action === 'WITHDRAW' ? 'WITHDRAWN' : 'REJECTED'));
    expect((await env.admin.query('SELECT status FROM app.purchase_order WHERE id=$1', [env.orderId])).rows[0].status).toBe('DRAFT');
  });

  it('prevents simultaneous resubmissions using other keys from changing an existing source', async () => {
    await seedPending(env);
    const before = await counts(env);
    const responses = await Promise.all([callW4(env, 'submit', submission(env)), callW4(env, 'submit', submission(env))]);
    expect(responses.map(r => r.status)).toEqual([409, 409]);
    expect(responses.every(r => r.body.error.code === 'INSTANCE_ALREADY_EXISTS')).toBe(true);
    expect(await counts(env)).toEqual(before);
  });

  it('rolls back earlier step/action writes when a later SQL statement fails', async () => {
    const pending = await seedPending(env);
    await env.admin.query(`CREATE FUNCTION app.w4_fail_update() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN RAISE EXCEPTION 'w4 injected failure'; END $$;
      CREATE TRIGGER w4_fail_update BEFORE UPDATE ON app.approval_instance
      FOR EACH ROW EXECUTE FUNCTION app.w4_fail_update()`);
    const before = await counts(env);
    const state = await readApprovalState(env, pending.id);
    const failed = await callW4(env, 'act', decision(pending.id), { token: env.tokenB });
    expect(failed.status).toBe(500);
    expect(failed.body.error.code).toBe('INTERNAL_SERVER_ERROR');
    expect(JSON.stringify(failed.body)).not.toContain('w4 injected failure');
    expect(await counts(env)).toEqual(before);
    expect(await readApprovalState(env, pending.id)).toEqual(state);
  });

  it('fails closed on a real permission query timeout with zero committed DML', async () => {
    const before = await counts(env);
    await closePool();
    setPool({ database: env.testDbName, statement_timeout: 200 });
    await env.admin.query('BEGIN');
    await env.admin.query('LOCK TABLE app.permission_grant IN ACCESS EXCLUSIVE MODE');
    let response;
    try { response = await callW4(env, 'submit', submission(env)); }
    finally { await env.admin.query('ROLLBACK'); }
    expect(response.status).toBe(500);
    expect(response.body.error.code).toBe('INTERNAL_SERVER_ERROR');
    expect(await counts(env)).toEqual(before);
  });
});
