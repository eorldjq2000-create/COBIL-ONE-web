import crypto from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  type ApprovalEnv, callSubmit, closeApprovalDb, initApprovalDb,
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

describe('PGR7-APR: 상신 입력 및 MEMBER 회사 소속', () => {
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
      [env.seed.companyAId, [env.memberBId]]
    );

    const defId = crypto.randomUUID();
    await env.admin.query(
      `INSERT INTO app.approval_definition (id, company_id, code, version_no, document_type, condition_snapshot, status)
       VALUES ($1, $2, 'DEF_SUB', 1, 'PURCHASE_ORDER', $3, 'ACTIVE')`,
      [defId, env.seed.companyAId, condSnap]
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

  it.each([
    ['누락', {}],
    ['null', { amount_krw: null }],
  ])('amount_krw %s → 400 VALIDATION_ERROR 및 DB 불변', async (_label, amount) => {
    const before = await readApprovalState(env);
    const result = await callSubmit(env, {
      document_type: 'PURCHASE_ORDER', document_id: crypto.randomUUID(), ...amount,
    });
    expect(result.status).toBe(400);
    expect(result.body.error.code).toBe('VALIDATION_ERROR');
    expect(await readApprovalState(env)).toEqual(before);
  });

  it.each(['0', 0])('명시한 0원(%s)과 같은 회사 MEMBER는 상신 가능', async (amount) => {
    const { orderId } = await createOrder(env, 0);
    const result = await callSubmit(env, {
      document_type: 'PURCHASE_ORDER', document_id: orderId, amount_krw: amount,
    });
    expect(result.status).toBe(200);
    const state = await readApprovalState(env, result.body.id);
    expect(state.instances[0].status).toBe('IN_PROGRESS');
    expect(state.instances[0].condition_snapshot.source.amount_krw).toBe('0');
    expect(state.steps).toHaveLength(1);
    expect(state.steps[0].assignee_id).toBe(env.memberBId);
    expect(state.steps[0].status).toBe('ACTIVE');
  });

  it.each(['다른 회사', '존재하지 않음'])('MEMBER가 %s이면 403 APPROVAL_MEMBERSHIP_REQUIRED 및 부분 상신 롤백', async (kind) => {
    await env.admin.query("UPDATE app.approval_definition SET status='INACTIVE' WHERE company_id=$1", [env.seed.companyAId]);
    const invalidMemberId = kind === '다른 회사' ? env.seed.memberBId : crypto.randomUUID();
    const defId = crypto.randomUUID();
    await env.admin.query(
      `INSERT INTO app.approval_definition (id, company_id, code, version_no, document_type, condition_snapshot, status)
       VALUES ($1, $2, $3, 1, 'PURCHASE_ORDER', $4, 'ACTIVE')`,
      [defId, env.seed.companyAId, `DEF_INV_${kind === '다른 회사' ? 'FOR' : 'MISS'}`, condSnap]
    );
    await env.admin.query(
      `INSERT INTO app.approval_definition_step (id, company_id, definition_id, step_no, completion_rule, approver_rule)
       VALUES ($1, $2, $3, 1, 'ALL', $4)`,
      [crypto.randomUUID(), env.seed.companyAId, defId, JSON.stringify({ type: 'MEMBER', member_id: env.memberBId })]
    );
    await env.admin.query(
      `INSERT INTO app.approval_definition_step (id, company_id, definition_id, step_no, completion_rule, approver_rule)
       VALUES ($1, $2, $3, 2, 'ALL', $4)`,
      [crypto.randomUUID(), env.seed.companyAId, defId, JSON.stringify({ type: 'MEMBER', member_id: invalidMemberId })]
    );

    const { orderId, amount } = await createOrder(env, 1000);
    const before = await readApprovalState(env);
    const idemKey = `invalid-member-${crypto.randomUUID()}`;
    const result = await callSubmit(env, {
      document_type: 'PURCHASE_ORDER', document_id: orderId, amount_krw: amount,
    }, env.tokenA, idemKey);
    expect(result.status).toBe(403);
    expect(result.body.error.code).toBe('APPROVAL_MEMBERSHIP_REQUIRED');
    expect(await readApprovalState(env)).toEqual(before);
    const idempotency = await env.admin.query(
      `SELECT id FROM app.outbox_event WHERE company_id = $1 AND dedupe_key = $2`,
      [env.seed.companyAId, idemKey]
    );
    expect(idempotency.rows).toHaveLength(0);
  });
});
