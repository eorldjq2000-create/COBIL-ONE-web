import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import crypto from 'node:crypto';
import { initApprovalDb, closeApprovalDb, ApprovalEnv, callSubmit, callAct, callInbox } from './fixtures/pgr7_approval_fixtures';

describe('PGR7-APR: Approval Engine Flow Tests', () => {
  let env: ApprovalEnv;

  beforeAll(async () => {
    env = await initApprovalDb();
  });

  afterAll(async () => {
    await closeApprovalDb(env);
  });

  it('ANY completion rule: 한 명만 승인하면 단계가 완료되고 다른 결재자는 SKIPPED 된다', async () => {
    const defId = crypto.randomUUID();
    const docId = crypto.randomUUID();

    // Give memberB role 'REVIEWER' as well
    await env.admin.query(
      `UPDATE app.member SET role_code = 'REVIEWER' WHERE company_id = $1 AND id IN ($2, $3)`,
      [env.seed.companyAId, env.memberBId, env.memberDId]
    );

    await env.admin.query(
      `INSERT INTO app.approval_definition (id, company_id, code, version_no, document_type, condition_snapshot, status)
       VALUES ($1, $2, 'DEF_ANY', 1, 'LEAVE', '{}', 'ACTIVE')`,
      [defId, env.seed.companyAId]
    );
    await env.admin.query(
      `INSERT INTO app.approval_definition_step (id, company_id, definition_id, step_no, completion_rule, approver_rule)
       VALUES ($1, $2, $3, 1, 'ANY', $4)`,
      [crypto.randomUUID(), env.seed.companyAId, defId, JSON.stringify({ type: 'ROLE', role_code: 'REVIEWER' })]
    );

    const submitRes = await callSubmit(env, { document_type: 'LEAVE', document_id: docId, amount_krw: '0' });
    expect(submitRes.status).toBe(200);
    const instId = submitRes.body.id;

    // memberB approves
    const actRes = await callAct(env, { instance_id: instId, action: 'APPROVE' }, env.tokenB);
    expect(actRes.status).toBe(200);
    expect(actRes.body.status).toBe('APPROVED');

    // Verify other step instances are SKIPPED
    const steps = await env.admin.query(
      `SELECT status FROM app.approval_step_instance WHERE approval_instance_id = $1 AND assignee_id = $2`,
      [instId, env.memberDId]
    );
    expect(steps.rows[0].status).toBe('SKIPPED');
  });

  it('QUORUM rule: quorum_count 만큼 승인되어야 완료된다', async () => {
    const defId = crypto.randomUUID();
    const docId = crypto.randomUUID();

    await env.admin.query(
      `UPDATE app.member SET role_code = 'BOARD' WHERE company_id = $1 AND id IN ($2, $3, $4)`,
      [env.seed.companyAId, env.memberBId, env.memberCId, env.memberDId]
    );

    await env.admin.query(
      `INSERT INTO app.approval_definition (id, company_id, code, version_no, document_type, condition_snapshot, status)
       VALUES ($1, $2, 'DEF_QUORUM', 1, 'CONTRACT', '{}', 'ACTIVE')`,
      [defId, env.seed.companyAId]
    );
    await env.admin.query(
      `INSERT INTO app.approval_definition_step (id, company_id, definition_id, step_no, completion_rule, quorum_count, approver_rule)
       VALUES ($1, $2, $3, 1, 'QUORUM', 2, $4)`,
      [crypto.randomUUID(), env.seed.companyAId, defId, JSON.stringify({ type: 'ROLE', role_code: 'BOARD' })]
    );

    const submitRes = await callSubmit(env, { document_type: 'CONTRACT', document_id: docId, amount_krw: '100' });
    const instId = submitRes.body.id;

    // 1st approve: not finished yet
    const act1 = await callAct(env, { instance_id: instId, action: 'APPROVE' }, env.tokenB);
    expect(act1.status).toBe(200);
    expect(act1.body.status).toBe('IN_PROGRESS');

    // 2nd approve: quorum reached!
    const act2 = await callAct(env, { instance_id: instId, action: 'APPROVE' }, env.tokenC);
    expect(act2.status).toBe(200);
    expect(act2.body.status).toBe('APPROVED');
  });

  it('병렬 그룹 두 개가 모두 끝나야 다음 단계로 전진한다', async () => {
    const defId = crypto.randomUUID();
    const docId = crypto.randomUUID();

    await env.admin.query(
      `INSERT INTO app.approval_definition (id, company_id, code, version_no, document_type, condition_snapshot, status)
       VALUES ($1, $2, 'DEF_PARALLEL', 1, 'PURCHASE', '{}', 'ACTIVE')`,
      [defId, env.seed.companyAId]
    );

    // Step 1: Group G1 (memberB)
    await env.admin.query(
      `INSERT INTO app.approval_definition_step (id, company_id, definition_id, step_no, parallel_group, completion_rule, approver_rule)
       VALUES ($1, $2, $3, 1, 'G1', 'ALL', $4)`,
      [crypto.randomUUID(), env.seed.companyAId, defId, JSON.stringify({ type: 'MEMBER', member_id: env.memberBId })]
    );
    // Step 1: Group G2 (memberC)
    await env.admin.query(
      `INSERT INTO app.approval_definition_step (id, company_id, definition_id, step_no, parallel_group, completion_rule, approver_rule)
       VALUES ($1, $2, $3, 1, 'G2', 'ALL', $4)`,
      [crypto.randomUUID(), env.seed.companyAId, defId, JSON.stringify({ type: 'MEMBER', member_id: env.memberCId })]
    );
    // Step 2: Final approval (memberD)
    await env.admin.query(
      `INSERT INTO app.approval_definition_step (id, company_id, definition_id, step_no, completion_rule, approver_rule)
       VALUES ($1, $2, $3, 2, 'ALL', $4)`,
      [crypto.randomUUID(), env.seed.companyAId, defId, JSON.stringify({ type: 'MEMBER', member_id: env.memberDId })]
    );

    const submitRes = await callSubmit(env, { document_type: 'PURCHASE', document_id: docId, amount_krw: '500' });
    const instId = submitRes.body.id;

    // Both G1 and G2 should be active in inbox
    const inboxB = await callInbox(env, env.tokenB);
    expect(inboxB.body.rows.some((r: any) => r.instance_id === instId)).toBe(true);
    const inboxC = await callInbox(env, env.tokenC);
    expect(inboxC.body.rows.some((r: any) => r.instance_id === instId)).toBe(true);

    // G1 approves: step 2 should NOT be active yet
    const actB = await callAct(env, { instance_id: instId, action: 'APPROVE' }, env.tokenB);
    expect(actB.body.status).toBe('IN_PROGRESS');

    const inboxD1 = await callInbox(env, env.tokenD);
    expect(inboxD1.body.rows.some((r: any) => r.instance_id === instId)).toBe(false);

    // G2 approves: now step 1 complete, step 2 becomes ACTIVE!
    const actC = await callAct(env, { instance_id: instId, action: 'APPROVE' }, env.tokenC);
    expect(actC.body.status).toBe('IN_PROGRESS');

    const inboxD2 = await callInbox(env, env.tokenD);
    expect(inboxD2.body.rows.some((r: any) => r.instance_id === instId)).toBe(true);

    // Step 2 approves -> instance APPROVED
    const actD = await callAct(env, { instance_id: instId, action: 'APPROVE' }, env.tokenD);
    expect(actD.body.status).toBe('APPROVED');
  });

  it('위임 기간 안이면 대리인에게 배정된다', async () => {
    const defId = crypto.randomUUID();
    const docId = crypto.randomUUID();

    // Create delegation from memberB to memberD
    await env.admin.query(
      `INSERT INTO app.approval_delegation (id, company_id, delegator_id, delegate_id, starts_at, ends_at, status)
       VALUES ($1, $2, $3, $4, clock_timestamp() - interval '1 hour', clock_timestamp() + interval '1 day', 'ACTIVE')`,
      [crypto.randomUUID(), env.seed.companyAId, env.memberBId, env.memberDId]
    );

    await env.admin.query(
      `INSERT INTO app.approval_definition (id, company_id, code, version_no, document_type, condition_snapshot, status)
       VALUES ($1, $2, 'DEF_DELEGATE', 1, 'DELEGATE_TEST', '{}', 'ACTIVE')`,
      [defId, env.seed.companyAId]
    );
    await env.admin.query(
      `INSERT INTO app.approval_definition_step (id, company_id, definition_id, step_no, completion_rule, approver_rule)
       VALUES ($1, $2, $3, 1, 'ALL', $4)`,
      [crypto.randomUUID(), env.seed.companyAId, defId, JSON.stringify({ type: 'MEMBER', member_id: env.memberBId })]
    );

    const submitRes = await callSubmit(env, { document_type: 'DELEGATE_TEST', document_id: docId, amount_krw: '0' });
    expect(submitRes.status).toBe(200);
    const instId = submitRes.body.id;

    // Verify step instance is assigned to memberD, delegated_from is memberB
    const stepRow = await env.admin.query(
      `SELECT assignee_id, delegated_from_id FROM app.approval_step_instance WHERE approval_instance_id = $1`,
      [instId]
    );
    expect(stepRow.rows[0].assignee_id).toBe(env.memberDId);
    expect(stepRow.rows[0].delegated_from_id).toBe(env.memberBId);

    // memberD can approve
    const actD = await callAct(env, { instance_id: instId, action: 'APPROVE' }, env.tokenD);
    expect(actD.status).toBe(200);
    expect(actD.body.status).toBe('APPROVED');
  });
});
