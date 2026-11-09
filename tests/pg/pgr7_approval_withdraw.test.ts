import crypto from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  type ApprovalEnv, callAct, callSubmit, closeApprovalDb, initApprovalDb,
} from './fixtures/pgr7_approval_fixtures';
import { readApprovalState } from './fixtures/pgr7_approval_scenarios';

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

describe('PGR7-APR: 회수 및 멱등성', () => {
  let env: ApprovalEnv;
  const condSnap = JSON.stringify({
    schema_version: 1, condition: {}, form: { fields: [], signature_required: false },
  });

  beforeAll(async () => {
    env = await initApprovalDb();
    await env.admin.query(
      `INSERT INTO app.permission_grant (id, company_id, member_id, action, resource_type, scope_type, valid_from)
       SELECT gen_random_uuid(), $1, id, '*', '*', 'COMPANY', clock_timestamp() - interval '1 hour'
       FROM app.member WHERE company_id=$1 AND id=ANY($2::uuid[])`,
      [env.seed.companyAId, [env.memberBId, env.memberCId]]
    );

    const defId = crypto.randomUUID();
    await env.admin.query(
      `INSERT INTO app.approval_definition (id, company_id, code, version_no, document_type, condition_snapshot, status)
       VALUES ($1, $2, 'DEF_WD', 1, 'PURCHASE_ORDER', $3, 'ACTIVE')`,
      [defId, env.seed.companyAId, condSnap]
    );
    await env.admin.query(
      `INSERT INTO app.approval_definition_step (id, company_id, definition_id, step_no, completion_rule, approver_rule)
       VALUES ($1, $2, $3, 1, 'ALL', $4)`,
      [crypto.randomUUID(), env.seed.companyAId, defId, JSON.stringify({ type: 'MEMBER', member_id: env.memberBId })]
    );
    await env.admin.query(
      `INSERT INTO app.approval_definition_step (id, company_id, definition_id, step_no, completion_rule, approver_rule)
       VALUES ($1, $2, $3, 2, 'ALL', $4)`,
      [crypto.randomUUID(), env.seed.companyAId, defId, JSON.stringify({ type: 'MEMBER', member_id: env.memberCId })]
    );
  });

  afterAll(async () => {
    await closeApprovalDb(env);
  });

  it('회수: 승인 전 가능, 첫 단계 승인 후 409 CANNOT_WITHDRAW_AFTER_APPROVAL 및 DB 불변', async () => {
    const { orderId: orderId1, amount: amount1 } = await createOrder(env, 1000);
    const beforeApproval = await callSubmit(env, {
      document_type: 'PURCHASE_ORDER', document_id: orderId1, amount_krw: amount1,
    });
    expect(beforeApproval.status).toBe(200);
    const withdraw = await callAct(env, {
      instance_id: beforeApproval.body.id, action: 'WITHDRAW', expected_version: beforeApproval.body.row_version,
    }, env.tokenA);
    expect(withdraw.status).toBe(200);
    expect(withdraw.body.status).toBe('WITHDRAWN');
    const withdrawn = await readApprovalState(env, beforeApproval.body.id);
    expect(withdrawn.instances[0].status).toBe('WITHDRAWN');
    expect(withdrawn.steps.map((step) => step.status)).toEqual(['SKIPPED', 'SKIPPED']);
    expect(withdrawn.actions.filter((action) => action.action === 'WITHDRAW')).toHaveLength(1);

    const { orderId: orderId2, amount: amount2 } = await createOrder(env, 1000);
    const afterApproval = await callSubmit(env, {
      document_type: 'PURCHASE_ORDER', document_id: orderId2, amount_krw: amount2,
    });
    expect(afterApproval.status).toBe(200);
    const approve = await callAct(env, {
      instance_id: afterApproval.body.id, action: 'APPROVE', expected_version: afterApproval.body.row_version,
    }, env.tokenB);
    expect(approve.status).toBe(200);
    expect(approve.body.status).toBe('IN_PROGRESS');
    const before = await readApprovalState(env, afterApproval.body.id);
    expect(before.instances[0].status).toBe('IN_PROGRESS');
    expect(before.steps.find((step) => step.assignee_id === env.memberBId)?.status).toBe('APPROVED');
    expect(before.steps.find((step) => step.assignee_id === env.memberCId)?.status).toBe('ACTIVE');

    const forbidden = await callAct(env, {
      instance_id: afterApproval.body.id, action: 'WITHDRAW', expected_version: approve.body.row_version,
    }, env.tokenA);
    expect(forbidden.status).toBe(409);
    expect(forbidden.body.error.code).toBe('CANNOT_WITHDRAW_AFTER_APPROVAL');
    expect(await readApprovalState(env, afterApproval.body.id)).toEqual(before);
  });

  it('같은 멱등 키 재요청 → 같은 응답', async () => {
    const { orderId, amount } = await createOrder(env, 1000);
    const body = { document_type: 'PURCHASE_ORDER', document_id: orderId, amount_krw: amount };
    const idemKey = `idem-test-${crypto.randomUUID()}`;
    const first = await callSubmit(env, body, env.tokenA, idemKey);
    expect(first.status).toBe(200);
    const before = await readApprovalState(env, first.body.id);
    const repeated = await callSubmit(env, body, env.tokenA, idemKey);
    expect(repeated.status).toBe(200);
    expect(repeated.body).toEqual(first.body);
    expect(await readApprovalState(env, first.body.id)).toEqual(before);
  });
});
