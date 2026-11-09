import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { initW4, closeW4, counts, seedPending, readApprovalState, grantRole, type W4Env } from './fixtures/w4_a_db';
import { callW4, decision, submission } from './fixtures/w4_a_api';

describe('W4 A rules: stage integrity and current roles', () => {
  let env: W4Env;
  beforeEach(async () => { env = await initW4(); });
  afterEach(async () => { await closeW4(env); });

  it('does not resurrect an older active definition after the newest version is suspended', async () => {
    await env.admin.query(
      `INSERT INTO app.approval_definition (company_id,branch_id,code,version_no,document_type,condition_snapshot,status)
       SELECT company_id,branch_id,code,2,document_type,condition_snapshot,'DRAFT'
       FROM app.approval_definition WHERE company_id=$1`, [env.seed.companyAId],
    );
    const before = await counts(env);
    const res = await callW4(env, 'submit', submission(env));
    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('DEFINITION_NOT_FOUND');
    expect(await counts(env)).toEqual(before);
  });

  it('rejects an active later stage when the earlier ALL stage was skipped', async () => {
    const pending = await seedPending(env);
    await env.admin.query(
      `UPDATE app.approval_step_instance SET status=CASE WHEN assignee_id=$2 THEN 'SKIPPED' ELSE 'ACTIVE' END
       WHERE approval_instance_id=$1`, [pending.id, env.memberBId],
    );
    const before = await counts(env);
    const res = await callW4(env, 'act', decision(pending.id), { token: env.tokenC });
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('APPROVAL_STEPS_INVALID');
    expect(await counts(env)).toEqual(before);
  });

  it('does not accept a role grant from a different branch on an active ROLE step', async () => {
    await grantRole(env, env.memberBId, 'CFO', 100);
    const pending = await seedPending(env, [
      { rule: { type: 'ROLE', role_code: 'CFO' } },
      { rule: { type: 'MEMBER', member_id: env.memberCId } },
    ]);
    await env.admin.query(
      `UPDATE app.permission_grant SET scope_type='BRANCH',scope_id=$2 WHERE member_id=$1 AND role_grade_id IS NOT NULL`,
      [env.memberBId, env.orgUnitHeadId],
    );
    const before = await counts(env);
    const res = await callW4(env, 'act', decision(pending.id), { token: env.tokenB });
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('APPROVER_ROLE_CHANGED');
    expect(await counts(env)).toEqual(before);
  });

  it.each(['ALL', 'ANY', 'QUORUM'] as const)('advances %s only at its threshold with a frozen definition', async rule => {
    await grantRole(env, env.memberBId, 'REVIEWER', 10);
    await grantRole(env, env.memberCId, 'REVIEWER', 10);
    const pending = await seedPending(env, [
      { rule: { type: 'ROLE', role_code: 'REVIEWER' }, completion_rule: rule,
        ...(rule === 'QUORUM' ? { quorum_count: 2 } : {}) },
      { rule: { type: 'MEMBER', member_id: env.memberDId } },
    ]);
    await env.admin.query(`UPDATE app.approval_definition_step SET completion_rule='ANY',quorum_count=NULL WHERE step_no=1`);
    const first = await callW4(env, 'act', decision(pending.id), { token: env.tokenB });
    expect(first.status).toBe(200);
    let state = await readApprovalState(env, pending.id);
    expect(state.steps.find(s => s.assignee_id === env.memberDId).status).toBe(rule === 'ANY' ? 'ACTIVE' : 'WAITING');
    if (rule !== 'ANY') {
      const second = await callW4(env, 'act', decision(pending.id, first.body.row_version), { token: env.tokenC });
      expect(second.status).toBe(200);
      state = await readApprovalState(env, pending.id);
      expect(state.steps.find(s => s.assignee_id === env.memberDId).status).toBe('ACTIVE');
    } else {
      expect(state.steps.find(s => s.assignee_id === env.memberCId).status).toBe('SKIPPED');
    }
    expect(state.instances[0].status).toBe('IN_PROGRESS');
  });
});
