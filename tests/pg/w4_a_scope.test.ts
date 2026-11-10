import { randomUUID } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { initW4, closeW4, counts, seedPending, readApprovalState, type W4Env } from './fixtures/w4_a_db';
import { callW4, decision, submission } from './fixtures/w4_a_api';
import { createTestToken } from './fixtures/pgr3_0_fixture';
import { registerHrApproval, callGenericPatch, callGenericTransition } from './fixtures/pgr7_approval_fixtures';

describe('W4 A scope: source, membership, auth and generic bypass', () => {
  let env: W4Env;
  beforeEach(async () => { env = await initW4(); });
  afterEach(async () => { await closeW4(env); });

  it('rejects unauthenticated submit and inbox with no committed writes', async () => {
    const before = await counts(env);
    const res = await callW4(env, 'submit', submission(env), { token: '' });
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('UNAUTHORIZED');
    expect((await callW4(env, 'inbox', undefined, { token: '' })).status).toBe(401);
    expect(await counts(env)).toEqual(before);
  });

  it('rejects another branch even when the member has company-wide permissions', async () => {
    const branchId = randomUUID();
    await env.admin.query('INSERT INTO app.branch (id,company_id,tax_unit_id,code,name) VALUES ($1,$2,$3,$4,$4)',
      [branchId, env.seed.companyAId, env.seed.taxUnitAId, 'OTHER']);
    const before = await counts(env);
    const res = await callW4(env, 'submit', submission(env), { branchId });
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('SOURCE_BRANCH_MISMATCH');
    expect(await counts(env)).toEqual(before);
  });

  it('rejects self approval and unassigned administrators', async () => {
    const pending = await seedPending(env);
    const before = await counts(env);
    const self = await callW4(env, 'act', decision(pending.id));
    expect(self.status).toBe(403);
    expect(self.body.error.code).toBe('SELF_APPROVAL_FORBIDDEN');
    const admin = await callW4(env, 'act', decision(pending.id), { token: env.tokenD });
    expect(admin.status).toBe(403);
    expect(admin.body.error.code).toBe('FORBIDDEN');
    expect(await counts(env)).toEqual(before);
  });

  it('ignores a system role claim and blocks inspection sessions', async () => {
    const pending = await seedPending(env);
    const before = await counts(env);
    const token = await createTestToken(env.seed.userNoPermId, { role: 'SYSTEM_ADMIN' });
    expect((await callW4(env, 'act', decision(pending.id), { token })).status).toBe(403);
    const inspect = await callW4(env, 'act', decision(pending.id), { token: env.tokenB, inspect: true });
    expect(inspect.status).toBe(403);
    expect(inspect.body.error.code).toBe('IMPERSONATION_READ_ONLY');
    expect(await counts(env)).toEqual(before);
  });

  it('rechecks current membership instead of accepting the original assignee snapshot', async () => {
    const pending = await seedPending(env);
    await env.admin.query("UPDATE app.membership SET status='SUSPENDED' WHERE member_id=$1", [env.memberBId]);
    const before = await counts(env);
    const res = await callW4(env, 'act', decision(pending.id), { token: env.tokenB });
    expect(res.status).toBe(403);
    expect(await counts(env)).toEqual(before);
  });

  it('shows assigned safe inbox rows and keeps other-company rows out', async () => {
    const pending = await seedPending(env);
    const assigned = await callW4(env, 'inbox', undefined, { token: env.tokenB });
    expect(assigned.status).toBe(200);
    expect(assigned.body.rows[0].instance_id).toBe(pending.id);
    expect(Object.keys(assigned.body.rows[0]).sort()).toEqual([
      'id', 'instance_id', 'document_type', 'document_id', 'requester_id', 'row_version',
      'step_no', 'parallel_group', 'completion_rule', 'activated_at', 'definition_version', 'document_version',
    ].sort());
    expect((await callW4(env, 'inbox', undefined, { token: env.tokenD })).body.rows).toEqual([]);
    const foreign = await callW4(env, 'inbox', undefined, {
      token: await createTestToken(env.seed.userBId), companyId: env.seed.companyBId, branchId: null,
    });
    expect(foreign.status).toBe(200);
    expect(foreign.body.rows).toEqual([]);
  });

  it('denies changed source versions and still permits an authorized rejection', async () => {
    const pending = await seedPending(env);
    await env.admin.query('UPDATE app.purchase_order SET document_no=$2 WHERE id=$1', [env.orderId, `CHANGED-${randomUUID()}`]);
    const before = await counts(env);
    const res = await callW4(env, 'act', decision(pending.id), { token: env.tokenB });
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('APPROVAL_SOURCE_CHANGED');
    expect(await counts(env)).toEqual(before);
    const reject = await callW4(env, 'act', decision(pending.id, 1, 'REJECT'), { token: env.tokenB });
    expect(reject.status).toBe(200);
    expect(reject.body.status).toBe('REJECTED');
  });

  it('blocks withdrawal after any approved stage and stale versions without extra actions', async () => {
    const pending = await seedPending(env);
    const first = await callW4(env, 'act', decision(pending.id), { token: env.tokenB });
    expect(first.status).toBe(200);
    const before = await counts(env);
    const stale = await callW4(env, 'act', decision(pending.id), { token: env.tokenC });
    expect(stale.status).toBe(409);
    expect(stale.body.error.code).toBe('VERSION_CONFLICT');
    const withdraw = await callW4(env, 'act', decision(pending.id, first.body.row_version, 'WITHDRAW'));
    expect(withdraw.status).toBe(409);
    expect(withdraw.body.error.code).toBe('CANNOT_WITHDRAW_AFTER_APPROVAL');
    expect(await counts(env)).toEqual(before);
  });

  it('keeps the real source unchanged through generic PATCH and transition attempts', async () => {
    registerHrApproval();
    const pending = await seedPending(env);
    const before = await counts(env);
    const state = await readApprovalState(env, pending.id);
    // 계약 근거: PLAN.md:88 기존 범용 PATCH/transition 차단과 승인 후 불변 시험을 유지한다
    const patch = await callGenericPatch(env, pending.id, { row_version: 1, status: 'APPROVED' });
    expect(patch.status).toBe(400);
    expect(patch.body.error.code).toBe('VALIDATION_ERROR');
    const transition = await callGenericTransition(env, pending.id, 'IN_PROGRESS', 'APPROVED');
    expect(transition.status).toBe(400);
    expect(transition.body.error.code).toBe('TRANSITION_NOT_ALLOWED');
    expect(await counts(env)).toEqual(before);
    expect(await readApprovalState(env, pending.id)).toEqual(state);
  });

  it('사유 없는 REJECT는 400 COMMENT_REQUIRED이고 상태와 행 수는 불변이다', async () => {
    const pending = await seedPending(env);
    const before = await counts(env);
    const state = await readApprovalState(env, pending.id);
    const res = await callW4(env, 'act', {
      instance_id: pending.id,
      expected_version: 1,
      action: 'REJECT',
    }, { token: env.tokenB });
    expect(res.status).toBe(400);
    const code = res.body?.error?.code ?? res.body?.code;
    expect(code).toBe('COMMENT_REQUIRED');
    expect(await counts(env)).toEqual(before);
    expect(await readApprovalState(env, pending.id)).toEqual(state);
  });
});
