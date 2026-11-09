import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import crypto from 'node:crypto';
import { initApprovalDb, closeApprovalDb, ApprovalEnv, callSubmit, callAct, callInbox } from './fixtures/pgr7_approval_fixtures';

async function createOrder(env: ApprovalEnv, amount = 1000) {
  const orderId = crypto.randomUUID();
  await env.admin.query(
    `INSERT INTO app.purchase_order (id, company_id, branch_id, tax_unit_id, created_by, document_no, supplier_id,
      order_date, supply_amount_krw, tax_amount_krw, total_amount_krw, status, currency_code)
     VALUES ($1,$2,null,$3,$4,$5,$6,CURRENT_DATE,$7,0,$7,'DRAFT','KRW')`,
    [orderId, env.seed.companyAId, env.seed.taxUnitAId, env.seed.memberAId, `PO-${orderId.slice(0, 8)}`, env.seed.partyId, amount]
  );
  await env.admin.query(
    `INSERT INTO app.purchase_order_line (company_id, purchase_order_id, line_no, item_id, quantity, unit_price, supply_amount_krw, tax_amount_krw)
     VALUES ($1,$2,1,$3,1,$4,$5,0)`, [env.seed.companyAId, orderId, env.seed.itemId, amount, amount]
  );
  return { orderId, amount: String(amount) };
}

async function assignRole(env: ApprovalEnv, memberId: string, roleCode: string, rank?: number) {
  const ex = await env.admin.query<{ id: string }>(`SELECT id FROM app.role_grade WHERE company_id = $1 AND code = $2`, [env.seed.companyAId, roleCode]);
  let rgId = ex.rows[0]?.id;
  if (!rgId) {
    const nextRank = rank ?? (await env.admin.query<{ m: number }>(`SELECT COALESCE(MAX(rank_no), 0) + 10 as m FROM app.role_grade WHERE company_id = $1`, [env.seed.companyAId])).rows[0].m;
    const ins = await env.admin.query<{ id: string }>(`INSERT INTO app.role_grade (id, company_id, code, name, rank_no) VALUES ($1,$2,$3,$3,$4) RETURNING id`, [crypto.randomUUID(), env.seed.companyAId, roleCode, nextRank]);
    rgId = ins.rows[0].id;
  }
  await env.admin.query(
    `INSERT INTO app.permission_grant (id, company_id, member_id, role_grade_id, action, resource_type, scope_type, valid_from)
     VALUES ($1, $2, $3, $4, 'approve', 'approval_instance', 'COMPANY', clock_timestamp() - interval '1 hour')`,
    [crypto.randomUUID(), env.seed.companyAId, memberId, rgId]
  );
}

describe('PGR7-APR: Approval Engine Flow Tests', () => {
  let env: ApprovalEnv;
  const condSnap = JSON.stringify({ schema_version: 1, condition: {}, form: { fields: [], signature_required: false } });

  beforeAll(async () => {
    env = await initApprovalDb();
    await env.admin.query(
      `INSERT INTO app.permission_grant (id, company_id, member_id, action, resource_type, scope_type, valid_from)
       SELECT gen_random_uuid(), $1, id, '*', '*', 'COMPANY', clock_timestamp() - interval '1 hour'
       FROM app.member WHERE company_id=$1 AND id=ANY($2::uuid[])`,
      [env.seed.companyAId, [env.memberBId, env.memberCId, env.memberDId]]
    );
  });

  afterAll(async () => {
    await closeApprovalDb(env);
  });

  it('ANY rule: 2명 중 1명만 승인해도 단계 완료', async () => {
    await env.admin.query("UPDATE app.approval_definition SET status='INACTIVE' WHERE company_id=$1", [env.seed.companyAId]);
    await assignRole(env, env.memberBId, 'ROLE_ANY', 10);
    await assignRole(env, env.memberCId, 'ROLE_ANY', 10);
    const defId = crypto.randomUUID();
    await env.admin.query(
      `INSERT INTO app.approval_definition (id, company_id, code, version_no, document_type, condition_snapshot, status)
       VALUES ($1, $2, 'DEF_ANY', 1, 'PURCHASE_ORDER', $3, 'ACTIVE')`, [defId, env.seed.companyAId, condSnap]
    );
    await env.admin.query(
      `INSERT INTO app.approval_definition_step (id, company_id, definition_id, step_no, completion_rule, approver_rule)
       VALUES ($1, $2, $3, 1, 'ANY', $4)`,
      [crypto.randomUUID(), env.seed.companyAId, defId, JSON.stringify({ type: 'ROLE', role_code: 'ROLE_ANY' })]
    );

    const { orderId, amount } = await createOrder(env, 1000);
    const sub = await callSubmit(env, { document_type: 'PURCHASE_ORDER', document_id: orderId, amount_krw: amount });
    expect(sub.status).toBe(200);
    const instId = sub.body.id;

    const inboxB = await callInbox(env, env.tokenB);
    const inboxC = await callInbox(env, env.tokenC);
    expect(inboxB.body.rows.some((r: any) => r.instance_id === instId)).toBe(true);
    expect(inboxC.body.rows.some((r: any) => r.instance_id === instId)).toBe(true);

    const actB = await callAct(env, { instance_id: instId, action: 'APPROVE', expected_version: 1 }, env.tokenB);
    expect(actB.status).toBe(200);
    expect(actB.body.status).toBe('APPROVED');

    const steps = await env.admin.query(`SELECT status FROM app.approval_step_instance WHERE approval_instance_id = $1`, [instId]);
    expect(steps.rows.map(r => r.status).sort()).toEqual(['APPROVED', 'SKIPPED']);
  });

  it('QUORUM rule: quorum_count 만큼 승인되어야 완료된다', async () => {
    await env.admin.query("UPDATE app.approval_definition SET status='INACTIVE' WHERE company_id=$1", [env.seed.companyAId]);
    await assignRole(env, env.memberBId, 'ROLE_Q', 20);
    await assignRole(env, env.memberCId, 'ROLE_Q', 20);
    await assignRole(env, env.memberDId, 'ROLE_Q', 20);
    const defId = crypto.randomUUID();
    await env.admin.query(
      `INSERT INTO app.approval_definition (id, company_id, code, version_no, document_type, condition_snapshot, status)
       VALUES ($1, $2, 'DEF_QUORUM', 1, 'PURCHASE_ORDER', $3, 'ACTIVE')`, [defId, env.seed.companyAId, condSnap]
    );
    await env.admin.query(
      `INSERT INTO app.approval_definition_step (id, company_id, definition_id, step_no, completion_rule, quorum_count, approver_rule)
       VALUES ($1, $2, $3, 1, 'QUORUM', 2, $4)`,
      [crypto.randomUUID(), env.seed.companyAId, defId, JSON.stringify({ type: 'ROLE', role_code: 'ROLE_Q' })]
    );

    const { orderId, amount } = await createOrder(env, 2000);
    const sub = await callSubmit(env, { document_type: 'PURCHASE_ORDER', document_id: orderId, amount_krw: amount });
    expect(sub.status).toBe(200);
    const instId = sub.body.id;

    const actB = await callAct(env, { instance_id: instId, action: 'APPROVE', expected_version: 1 }, env.tokenB);
    expect(actB.body.status).toBe('IN_PROGRESS');

    const actC = await callAct(env, { instance_id: instId, action: 'APPROVE', expected_version: 2 }, env.tokenC);
    expect(actC.body.status).toBe('APPROVED');
  });

  it('Parallel groups: 같은 step_no 의 여러 그룹이 모두 완료되어야 다음 단계로', async () => {
    await env.admin.query("UPDATE app.approval_definition SET status='INACTIVE' WHERE company_id=$1", [env.seed.companyAId]);
    const defId = crypto.randomUUID();
    await env.admin.query(
      `INSERT INTO app.approval_definition (id, company_id, code, version_no, document_type, condition_snapshot, status)
       VALUES ($1, $2, 'DEF_PARALLEL', 1, 'PURCHASE_ORDER', $3, 'ACTIVE')`, [defId, env.seed.companyAId, condSnap]
    );
    await env.admin.query(
      `INSERT INTO app.approval_definition_step (id, company_id, definition_id, step_no, parallel_group, completion_rule, approver_rule)
       VALUES ($1, $2, $3, 1, 'G1', 'ALL', $4)`,
      [crypto.randomUUID(), env.seed.companyAId, defId, JSON.stringify({ type: 'MEMBER', member_id: env.memberBId })]
    );
    await env.admin.query(
      `INSERT INTO app.approval_definition_step (id, company_id, definition_id, step_no, parallel_group, completion_rule, approver_rule)
       VALUES ($1, $2, $3, 1, 'G2', 'ALL', $4)`,
      [crypto.randomUUID(), env.seed.companyAId, defId, JSON.stringify({ type: 'MEMBER', member_id: env.memberCId })]
    );
    await env.admin.query(
      `INSERT INTO app.approval_definition_step (id, company_id, definition_id, step_no, completion_rule, approver_rule)
       VALUES ($1, $2, $3, 2, 'ALL', $4)`,
      [crypto.randomUUID(), env.seed.companyAId, defId, JSON.stringify({ type: 'MEMBER', member_id: env.memberDId })]
    );

    const { orderId, amount } = await createOrder(env, 3000);
    const sub = await callSubmit(env, { document_type: 'PURCHASE_ORDER', document_id: orderId, amount_krw: amount });
    expect(sub.status).toBe(200);
    const instId = sub.body.id;

    const actB = await callAct(env, { instance_id: instId, action: 'APPROVE', expected_version: 1 }, env.tokenB);
    expect(actB.body.status).toBe('IN_PROGRESS');

    const inboxD1 = await callInbox(env, env.tokenD);
    expect(inboxD1.body.rows.some((r: any) => r.instance_id === instId)).toBe(false);

    const actC = await callAct(env, { instance_id: instId, action: 'APPROVE', expected_version: 2 }, env.tokenC);
    expect(actC.body.status).toBe('IN_PROGRESS');

    const inboxD2 = await callInbox(env, env.tokenD);
    expect(inboxD2.body.rows.some((r: any) => r.instance_id === instId)).toBe(true);

    const actD = await callAct(env, { instance_id: instId, action: 'APPROVE', expected_version: 3 }, env.tokenD);
    expect(actD.body.status).toBe('APPROVED');
  });

  it('위임 기간 안이면 대리인이 대신 승인할 수 있다', async () => {
    await env.admin.query("UPDATE app.approval_definition SET status='INACTIVE' WHERE company_id=$1", [env.seed.companyAId]);
    await assignRole(env, env.memberBId, 'ROLE_DEL_B', 30);
    await assignRole(env, env.memberDId, 'ROLE_DEL_D', 40);

    await env.admin.query(
      `INSERT INTO app.approval_delegation (id, company_id, delegator_id, delegate_id, starts_at, ends_at, status)
       VALUES ($1, $2, $3, $4, clock_timestamp() - interval '1 hour', clock_timestamp() + interval '1 day', 'ACTIVE')`,
      [crypto.randomUUID(), env.seed.companyAId, env.memberBId, env.memberDId]
    );
    const defId = crypto.randomUUID();
    await env.admin.query(
      `INSERT INTO app.approval_definition (id, company_id, code, version_no, document_type, condition_snapshot, status)
       VALUES ($1, $2, 'DEF_DELEGATE', 1, 'PURCHASE_ORDER', $3, 'ACTIVE')`, [defId, env.seed.companyAId, condSnap]
    );
    await env.admin.query(
      `INSERT INTO app.approval_definition_step (id, company_id, definition_id, step_no, completion_rule, approver_rule, allow_counter_approval)
       VALUES ($1, $2, $3, 1, 'ALL', $4, true)`,
      [crypto.randomUUID(), env.seed.companyAId, defId, JSON.stringify({ type: 'MEMBER', member_id: env.memberBId })]
    );

    const { orderId, amount } = await createOrder(env, 4000);
    const sub = await callSubmit(env, { document_type: 'PURCHASE_ORDER', document_id: orderId, amount_krw: amount });
    expect(sub.status).toBe(200);
    const instId = sub.body.id;

    const inboxD = await callInbox(env, env.tokenD);
    expect(inboxD.body.rows.some((r: any) => r.instance_id === instId)).toBe(true);

    const actD = await callAct(env, { instance_id: instId, action: 'APPROVE', expected_version: 1 }, env.tokenD);
    expect(actD.status).toBe(200);
    expect(actD.body.status).toBe('APPROVED');

    const stepAfter = await env.admin.query<{ assignee_id: string; delegated_from_id: string | null }>(
      `SELECT assignee_id, delegated_from_id FROM app.approval_step_instance WHERE approval_instance_id = $1`, [instId]
    );
    expect(stepAfter.rows[0].assignee_id).toBe(env.memberDId);
    expect(stepAfter.rows[0].delegated_from_id).toBe(env.memberBId);
  });
});
