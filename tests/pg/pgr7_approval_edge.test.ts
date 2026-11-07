import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import crypto from 'node:crypto';
import { initApprovalDb, closeApprovalDb, ApprovalEnv, callSubmit, callAct } from './fixtures/pgr7_approval_fixtures';

describe('PGR7-APR: Approval Engine Edge & Security Tests', () => {
  let env: ApprovalEnv;

  beforeAll(async () => {
    env = await initApprovalDb();
  });

  afterAll(async () => {
    await closeApprovalDb(env);
  });

  it('담당자 아닌 사람 act → 403 및 부수효과 0', async () => {
    const defId = crypto.randomUUID();
    const docId = crypto.randomUUID();

    await env.admin.query(
      `INSERT INTO app.approval_definition (id, company_id, code, version_no, document_type, condition_snapshot, status)
       VALUES ($1, $2, 'DEF_SEC', 1, 'SEC_DOC', '{}', 'ACTIVE')`,
      [defId, env.seed.companyAId]
    );
    await env.admin.query(
      `INSERT INTO app.approval_definition_step (id, company_id, definition_id, step_no, completion_rule, approver_rule)
       VALUES ($1, $2, $3, 1, 'ALL', $4)`,
      [crypto.randomUUID(), env.seed.companyAId, defId, JSON.stringify({ type: 'MEMBER', member_id: env.memberBId })]
    );

    const submitRes = await callSubmit(env, { document_type: 'SEC_DOC', document_id: docId, amount_krw: '0' });
    const instId = submitRes.body.id;

    const actionCountBefore = await env.admin.query(
      `SELECT count(*)::int as cnt FROM app.approval_action WHERE approval_instance_id = $1`, [instId]
    );

    // memberD is NOT the assignee
    const actRes = await callAct(env, { instance_id: instId, action: 'APPROVE' }, env.tokenD);
    expect(actRes.status).toBe(403);

    // 0 side-effects: action count unchanged, step status still ACTIVE
    const actionCountAfter = await env.admin.query(
      `SELECT count(*)::int as cnt FROM app.approval_action WHERE approval_instance_id = $1`, [instId]
    );
    expect(actionCountAfter.rows[0].cnt).toBe(actionCountBefore.rows[0].cnt);

    const stepStatus = await env.admin.query(
      `SELECT status FROM app.approval_step_instance WHERE approval_instance_id = $1`, [instId]
    );
    expect(stepStatus.rows[0].status).toBe('ACTIVE');
  });

  it('동시 APPROVE 두 건(ANY 단계) → 단계 1번만 완료', async () => {
    const defId = crypto.randomUUID();
    const docId = crypto.randomUUID();

    await env.admin.query(
      `UPDATE app.member SET role_code = 'CO_APPROVERS' WHERE company_id = $1 AND id IN ($2, $3)`,
      [env.seed.companyAId, env.memberBId, env.memberCId]
    );
    await env.admin.query(
      `INSERT INTO app.approval_definition (id, company_id, code, version_no, document_type, condition_snapshot, status)
       VALUES ($1, $2, 'DEF_RACE', 1, 'RACE_DOC', '{}', 'ACTIVE')`,
      [defId, env.seed.companyAId]
    );
    await env.admin.query(
      `INSERT INTO app.approval_definition_step (id, company_id, definition_id, step_no, completion_rule, approver_rule)
       VALUES ($1, $2, $3, 1, 'ANY', $4)`,
      [crypto.randomUUID(), env.seed.companyAId, defId, JSON.stringify({ type: 'ROLE', role_code: 'CO_APPROVERS' })]
    );

    const submitRes = await callSubmit(env, { document_type: 'RACE_DOC', document_id: docId, amount_krw: '0' });
    const instId = submitRes.body.id;

    // Concurrently trigger APPROVE from memberB and memberC
    const [resB, resC] = await Promise.all([
      callAct(env, { instance_id: instId, action: 'APPROVE' }, env.tokenB),
      callAct(env, { instance_id: instId, action: 'APPROVE' }, env.tokenC),
    ]);

    // Exactly one must complete the instance; the other either gets 409 or succeeds if idempotent
    const statuses = [resB.status, resC.status];
    expect(statuses).toContain(200);

    const instanceRow = await env.admin.query(
      `SELECT status FROM app.approval_instance WHERE id = $1`, [instId]
    );
    expect(instanceRow.rows[0].status).toBe('APPROVED');

    // Exactly 1 approved step instance
    const approvedSteps = await env.admin.query(
      `SELECT count(*)::int as cnt FROM app.approval_step_instance WHERE approval_instance_id = $1 AND status = 'APPROVED'`,
      [instId]
    );
    expect(approvedSteps.rows[0].cnt).toBe(1);
  });

});
