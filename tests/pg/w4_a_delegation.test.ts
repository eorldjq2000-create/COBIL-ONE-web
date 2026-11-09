import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { initW4, closeW4, counts, seedPending, delegate, grantRole, readApprovalState, type W4Env } from './fixtures/w4_a_db';
import { callW4, decision } from './fixtures/w4_a_api';

describe('W4 A delegation: live scope, expiry, withdrawal and rank', () => {
  let env: W4Env;
  beforeEach(async () => { env = await initW4(); });
  afterEach(async () => { await closeW4(env); });
  async function pending(allow = true) {
    return seedPending(env, [
      { rule: { type: 'MEMBER', member_id: env.memberBId }, allow_counter_approval: allow },
      { rule: { type: 'MEMBER', member_id: env.memberCId } },
    ]);
  }

  it('records the original approver and actual delegate separately and offers a safe inbox DTO', async () => {
    const instance = await pending();
    await delegate(env, env.memberBId, env.memberDId, { document_type: 'PURCHASE_ORDER', document_id: env.orderId });
    const inbox = await callW4(env, 'inbox', undefined, { token: env.tokenD });
    expect(inbox.status).toBe(200);
    expect(inbox.body.rows.map((r: { instance_id: string }) => r.instance_id)).toEqual([instance.id]);
    expect(inbox.body.rows[0]).not.toHaveProperty('condition_snapshot');
    expect(inbox.body.rows[0]).not.toHaveProperty('form_data');
    const res = await callW4(env, 'act', decision(instance.id), { token: env.tokenD });
    expect(res.status).toBe(200);
    const state = await readApprovalState(env, instance.id);
    expect(state.actions[0].actor_id).toBe(env.memberDId);
    expect(state.steps.find(s => s.status === 'APPROVED')).toMatchObject({ assignee_id: env.memberDId, delegated_from_id: env.memberBId });
  });

  it.each(['expired', 'future', 'revoked', 'wrong-document', 'wrong-branch', 'not-allowed'])('blocks %s delegation with zero DML', async kind => {
    const instance = await pending(kind !== 'not-allowed');
    const id = await delegate(env, env.memberBId, env.memberDId, kind === 'wrong-document' ? { document_id: env.orgUnitHeadId } : {});
    if (kind === 'expired') await env.admin.query(`UPDATE app.approval_delegation SET starts_at=clock_timestamp()-interval '2 hours',ends_at=clock_timestamp()-interval '1 hour' WHERE id=$1`, [id]);
    if (kind === 'future') await env.admin.query(`UPDATE app.approval_delegation SET starts_at=clock_timestamp()+interval '1 hour',ends_at=clock_timestamp()+interval '2 hours' WHERE id=$1`, [id]);
    if (kind === 'revoked') await env.admin.query(`UPDATE app.approval_delegation SET cancelled_at=clock_timestamp(),cancelled_by=$2,cancel_reason='test' WHERE id=$1`, [id, env.seed.memberAId]);
    if (kind === 'wrong-branch') await env.admin.query('UPDATE app.approval_delegation SET resource_filter=$2 WHERE id=$1', [id, JSON.stringify({ branch_id: env.orgUnitHeadId })]);
    const before = await counts(env);
    const res = await callW4(env, 'act', decision(instance.id), { token: env.tokenD });
    expect(res.status).toBe(403);
    expect(await counts(env)).toEqual(before);
    const inbox = await callW4(env, 'inbox', undefined, { token: env.tokenD });
    expect(inbox.status).toBe(200);
    expect(inbox.body.rows).toEqual([]);
  });

  it('blocks cycles before any step or action is committed', async () => {
    const instance = await pending();
    await delegate(env, env.memberBId, env.memberDId);
    await delegate(env, env.memberDId, env.memberBId);
    const before = await counts(env);
    const res = await callW4(env, 'act', decision(instance.id), { token: env.tokenD });
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('DELEGATION_CHAIN_BLOCKED');
    expect(await counts(env)).toEqual(before);
  });

  it('does not let an unrelated outgoing delegation block this source', async () => {
    const instance = await pending();
    await delegate(env, env.memberBId, env.memberDId);
    await delegate(env, env.memberDId, env.memberCId, { document_id: env.orgUnitHeadId });
    const res = await callW4(env, 'act', decision(instance.id), { token: env.tokenD });
    expect(res.status).toBe(200);
  });

  it('does not let a lower role rank represent the approver', async () => {
    await grantRole(env, env.memberBId, 'CFO', 100);
    await grantRole(env, env.memberDId, 'REVIEWER', 10);
    const instance = await pending();
    await delegate(env, env.memberBId, env.memberDId);
    const before = await counts(env);
    const res = await callW4(env, 'act', decision(instance.id), { token: env.tokenD });
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('DELEGATION_ROLE_TOO_LOW');
    expect(await counts(env)).toEqual(before);
  });

  it('rechecks the original approver permission immediately before representation', async () => {
    const instance = await pending();
    await delegate(env, env.memberBId, env.memberDId);
    await env.admin.query("UPDATE app.permission_grant SET cancelled_at=clock_timestamp(),cancelled_by=$2,cancel_reason='test' WHERE member_id=$1", [env.memberBId, env.seed.memberAId]);
    const before = await counts(env);
    const res = await callW4(env, 'act', decision(instance.id), { token: env.tokenD });
    expect(res.status).toBe(403);
    expect(await counts(env)).toEqual(before);
  });
});
