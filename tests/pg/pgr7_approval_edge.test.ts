import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import crypto from 'node:crypto';
import { initApprovalDb, closeApprovalDb, ApprovalEnv, callSubmit, callAct } from './fixtures/pgr7_approval_fixtures';

async function createOrder(env: ApprovalEnv, amount = 1000) {
  const orderId = crypto.randomUUID();
  await env.admin.query(
    `INSERT INTO app.purchase_order
     (id, company_id, branch_id, tax_unit_id, created_by, document_no, supplier_id,
      order_date, supply_amount_krw, tax_amount_krw, total_amount_krw, status, currency_code)
     VALUES ($1,$2,null,$3,$4,$5,$6,CURRENT_DATE,$7,0,$7,'DRAFT','KRW')`,
    [orderId, env.seed.companyAId, env.seed.taxUnitAId,
      env.seed.memberAId, `PO-${orderId.slice(0, 8)}`, env.seed.partyId, amount],
  );
  await env.admin.query(
    `INSERT INTO app.purchase_order_line
     (company_id, purchase_order_id, line_no, item_id, quantity, unit_price,
      supply_amount_krw, tax_amount_krw)
     VALUES ($1,$2,1,$3,1,$4,$5,0)`,
    [env.seed.companyAId, orderId, env.seed.itemId, amount, amount],
  );
  return { orderId, amount: String(amount) };
}

async function assignRole(env: ApprovalEnv, memberId: string, roleCode: string) {
  const rgRes = await env.admin.query<{ id: string }>(
    `INSERT INTO app.role_grade (id, company_id, code, name, rank_no)
     VALUES ($1, $2, $3, $3, 10)
     ON CONFLICT (company_id, code) DO UPDATE SET updated_at = clock_timestamp()
     RETURNING id`,
    [crypto.randomUUID(), env.seed.companyAId, roleCode]
  );
  const rgId = rgRes.rows[0].id;
  await env.admin.query(
    `INSERT INTO app.permission_grant
     (id, company_id, member_id, role_grade_id, action, resource_type, scope_type, valid_from)
     VALUES ($1, $2, $3, $4, 'approve', 'approval_instance', 'COMPANY', clock_timestamp() - interval '1 hour')`,
    [crypto.randomUUID(), env.seed.companyAId, memberId, rgId]
  );
}

describe('PGR7-APR: Approval Engine Edge & Security Tests', () => {
  let env: ApprovalEnv;

  beforeAll(async () => {
    env = await initApprovalDb();
    await env.admin.query(
      `INSERT INTO app.permission_grant (id, company_id, member_id, action, resource_type, scope_type, valid_from)
       SELECT gen_random_uuid(), $1, id, '*', '*', 'COMPANY', clock_timestamp() - interval '1 hour'
       FROM app.member WHERE company_id=$1 AND id=ANY($2::uuid[])`,
      [env.seed.companyAId, [env.memberBId, env.memberCId, env.memberDId]],
    );
  });

  afterAll(async () => {
    await closeApprovalDb(env);
  });

  it('담당자 아닌 사람 act → 403 및 부수효과 0', async () => {
    const defId = crypto.randomUUID();
    await env.admin.query(
      `INSERT INTO app.approval_definition (id, company_id, code, version_no, document_type, condition_snapshot, status)
       VALUES ($1, $2, 'DEF_SEC', 1, 'PURCHASE_ORDER', $3, 'ACTIVE')`,
      [defId, env.seed.companyAId, JSON.stringify({
        schema_version: 1, condition: {}, form: { fields: [], signature_required: false },
      })]
    );
    await env.admin.query(
      `INSERT INTO app.approval_definition_step (id, company_id, definition_id, step_no, completion_rule, approver_rule)
       VALUES ($1, $2, $3, 1, 'ALL', $4)`,
      [crypto.randomUUID(), env.seed.companyAId, defId, JSON.stringify({ type: 'MEMBER', member_id: env.memberBId })]
    );

    const { orderId, amount } = await createOrder(env, 1000);
    const submitRes = await callSubmit(env, { document_type: 'PURCHASE_ORDER', document_id: orderId, amount_krw: amount });
    expect(submitRes.status).toBe(200);
    const instId = submitRes.body.id;

    const actionCountBefore = await env.admin.query(
      `SELECT count(*)::int as cnt FROM app.approval_action WHERE approval_instance_id = $1`, [instId]
    );

    // memberD is NOT the assignee
    const actRes = await callAct(env, { instance_id: instId, action: 'APPROVE', expected_version: 1 }, env.tokenD);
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
    await env.admin.query("UPDATE app.approval_definition SET status='INACTIVE' WHERE company_id=$1", [env.seed.companyAId]);
    const roleCode = 'CO_APPROVERS';
    await assignRole(env, env.memberBId, roleCode);
    await assignRole(env, env.memberCId, roleCode);

    const defId = crypto.randomUUID();
    await env.admin.query(
      `INSERT INTO app.approval_definition (id, company_id, code, version_no, document_type, condition_snapshot, status)
       VALUES ($1, $2, 'DEF_RACE', 1, 'PURCHASE_ORDER', $3, 'ACTIVE')`,
      [defId, env.seed.companyAId, JSON.stringify({
        schema_version: 1, condition: {}, form: { fields: [], signature_required: false },
      })]
    );
    await env.admin.query(
      `INSERT INTO app.approval_definition_step (id, company_id, definition_id, step_no, completion_rule, approver_rule)
       VALUES ($1, $2, $3, 1, 'ANY', $4)`,
      [crypto.randomUUID(), env.seed.companyAId, defId, JSON.stringify({ type: 'ROLE', role_code: roleCode })]
    );

    const { orderId, amount } = await createOrder(env, 2000);
    const submitRes = await callSubmit(env, { document_type: 'PURCHASE_ORDER', document_id: orderId, amount_krw: amount });
    expect(submitRes.status).toBe(200);
    const instId = submitRes.body.id;

    // Concurrently trigger APPROVE from memberB and memberC
    const [resB, resC] = await Promise.all([
      callAct(env, { instance_id: instId, action: 'APPROVE', expected_version: 1 }, env.tokenB),
      callAct(env, { instance_id: instId, action: 'APPROVE', expected_version: 1 }, env.tokenC),
    ]);

    // Exactly one must complete the instance; the other either gets 409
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

    const poRow = await env.admin.query('SELECT status FROM app.purchase_order WHERE id=$1', [orderId]);
    expect(poRow.rows[0].status).toBe('ISSUED');
  });
});
