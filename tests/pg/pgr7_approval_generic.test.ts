import crypto from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  type ApprovalEnv, callGenericPatch, callGenericTransition, callSubmit,
  closeApprovalDb, initApprovalDb, registerHrApproval,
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

describe('PGR7-APR: 범용 상태 변경 차단', () => {
  let env: ApprovalEnv;

  beforeAll(async () => {
    registerHrApproval();
    env = await initApprovalDb();
    await env.admin.query(
      `INSERT INTO app.permission_grant (id, company_id, member_id, action, resource_type, scope_type, valid_from)
       SELECT gen_random_uuid(), $1, id, '*', '*', 'COMPANY', clock_timestamp() - interval '1 hour'
       FROM app.member WHERE company_id=$1 AND id=ANY($2::uuid[])`,
      [env.seed.companyAId, [env.memberBId]]
    );

    const defId = crypto.randomUUID();
    await env.admin.query(
      `INSERT INTO app.approval_definition (id, company_id, code, version_no, document_type, condition_snapshot, status)
       VALUES ($1, $2, 'DEF_GEN', 1, 'PURCHASE_ORDER', $3, 'ACTIVE')`,
      [defId, env.seed.companyAId, JSON.stringify({
        schema_version: 1, condition: {}, form: { fields: [], signature_required: false },
      })]
    );
    await env.admin.query(
      `INSERT INTO app.approval_definition_step (id, company_id, definition_id, step_no, completion_rule, approver_rule)
       VALUES ($1, $2, $3, 1, 'ALL', $4)`,
      [crypto.randomUUID(), env.seed.companyAId, defId, JSON.stringify({ type: 'MEMBER', member_id: env.memberBId })]
    );
  });

  afterAll(async () => {
    await closeApprovalDb(env);
  });

  it('범용 PATCH → 400 VALIDATION_ERROR, transition → 400 TRANSITION_NOT_ALLOWED, DB 불변', async () => {
    const { orderId, amount } = await createOrder(env, 1000);
    const submit = await callSubmit(env, {
      document_type: 'PURCHASE_ORDER', document_id: orderId, amount_krw: amount,
    });
    expect(submit.status).toBe(200);
    const instanceId = submit.body.id;
    const before = await readApprovalState(env, instanceId);
    expect(before.instances[0].status).toBe('IN_PROGRESS');

    const patch = await callGenericPatch(env, instanceId, {
      row_version: Number(before.instances[0].row_version), status: 'APPROVED',
    });
    expect(patch.status).toBe(400);
    expect(patch.body.error.code).toBe('VALIDATION_ERROR');
    expect(await readApprovalState(env, instanceId)).toEqual(before);

    const transition = await callGenericTransition(env, instanceId, 'IN_PROGRESS', 'APPROVED');
    expect(transition.status).toBe(400);
    expect(transition.body.error.code).toBe('TRANSITION_NOT_ALLOWED');
    expect(await readApprovalState(env, instanceId)).toEqual(before);
  });
});
