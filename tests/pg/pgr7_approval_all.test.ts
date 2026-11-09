import crypto from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  type ApprovalEnv, callAct, callInbox, callSubmit, closeApprovalDb, initApprovalDb,
} from './fixtures/pgr7_approval_fixtures';
import { readApprovalState } from './fixtures/pgr7_approval_scenarios';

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

describe('PGR7-APR: ALL 다중 승인자', () => {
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

  it('ALL completion rule: 2명 모두 승인해야 다음 단계가 활성화된다', async () => {
    const roleCode = 'ALL_REVIEWERS';
    await assignRole(env, env.memberBId, roleCode);
    await assignRole(env, env.memberCId, roleCode);

    const defId = crypto.randomUUID();
    await env.admin.query(
      `INSERT INTO app.approval_definition
        (id, company_id, code, version_no, document_type, condition_snapshot, status)
       VALUES ($1, $2, 'DEF_ALL', 1, 'PURCHASE_ORDER', $3, 'ACTIVE')`,
      [defId, env.seed.companyAId, JSON.stringify({
        schema_version: 1, condition: {}, form: { fields: [], signature_required: false },
      })]
    );
    const step1Id = crypto.randomUUID();
    await env.admin.query(
      `INSERT INTO app.approval_definition_step
        (id, company_id, definition_id, step_no, completion_rule, approver_rule)
       VALUES ($1, $2, $3, 1, 'ALL', $4)`,
      [step1Id, env.seed.companyAId, defId, JSON.stringify({ type: 'ROLE', role_code: roleCode })]
    );
    const step2Id = crypto.randomUUID();
    await env.admin.query(
      `INSERT INTO app.approval_definition_step
        (id, company_id, definition_id, step_no, completion_rule, approver_rule)
       VALUES ($1, $2, $3, 2, 'ALL', $4)`,
      [step2Id, env.seed.companyAId, defId, JSON.stringify({ type: 'MEMBER', member_id: env.memberDId })]
    );

    const { orderId, amount } = await createOrder(env, 1000);
    const submit = await callSubmit(env, {
      document_type: 'PURCHASE_ORDER', document_id: orderId, amount_krw: amount,
    });
    expect(submit.status).toBe(200);
    expect(submit.body.status).toBe('IN_PROGRESS');
    const instanceId = submit.body.id;
    const initial = await readApprovalState(env, instanceId);
    const firstSteps = initial.steps.filter((step) => step.definition_step_id === step1Id);
    expect(firstSteps).toHaveLength(2);
    expect(firstSteps.map((step) => step.assignee_id).sort()).toEqual([env.memberBId, env.memberCId].sort());
    expect(firstSteps.every((step) => step.status === 'ACTIVE')).toBe(true);

    const firstApproval = await callAct(env, { instance_id: instanceId, action: 'APPROVE', expected_version: submit.body.row_version }, env.tokenB);
    expect(firstApproval.status).toBe(200);
    expect(firstApproval.body.status).toBe('IN_PROGRESS');
    const partial = await readApprovalState(env, instanceId);
    expect(partial.instances[0].status).toBe('IN_PROGRESS');
    expect(partial.steps.find((step) => step.assignee_id === env.memberBId)?.status).toBe('APPROVED');
    expect(partial.steps.find((step) => step.assignee_id === env.memberCId)?.status).toBe('ACTIVE');
    expect(partial.steps.find((step) => step.assignee_id === env.memberDId)?.status).toBe('WAITING');
    const waitingInbox = await callInbox(env, env.tokenD);
    expect(waitingInbox.status).toBe(200);
    expect(waitingInbox.body.rows.some((row: { instance_id: string }) => row.instance_id === instanceId)).toBe(false);

    const secondApproval = await callAct(env, { instance_id: instanceId, action: 'APPROVE', expected_version: firstApproval.body.row_version }, env.tokenC);
    expect(secondApproval.status).toBe(200);
    expect(secondApproval.body.status).toBe('IN_PROGRESS');
    const next = await readApprovalState(env, instanceId);
    expect(next.instances[0].status).toBe('IN_PROGRESS');
    expect(next.steps.filter((step) => step.definition_step_id === step1Id).map((step) => step.status))
      .toEqual(['APPROVED', 'APPROVED']);
    expect(next.steps.find((step) => step.assignee_id === env.memberDId)?.status).toBe('ACTIVE');
    const activeInbox = await callInbox(env, env.tokenD);
    expect(activeInbox.status).toBe(200);
    expect(activeInbox.body.rows.some((row: { instance_id: string }) => row.instance_id === instanceId)).toBe(true);

    const finalApproval = await callAct(env, { instance_id: instanceId, action: 'APPROVE', expected_version: secondApproval.body.row_version }, env.tokenD);
    expect(finalApproval.status).toBe(200);
    expect(finalApproval.body.status).toBe('APPROVED');
    expect((await readApprovalState(env, instanceId)).instances[0].status).toBe('APPROVED');
    const poRow = await env.admin.query('SELECT status FROM app.purchase_order WHERE id=$1', [orderId]);
    expect(poRow.rows[0].status).toBe('ISSUED');
  });
});
