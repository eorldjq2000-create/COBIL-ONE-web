import crypto from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  type ApprovalEnv, callAct, callSubmit, closeApprovalDb, initApprovalDb,
} from './fixtures/pgr7_approval_fixtures';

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

async function submitOrder(env: ApprovalEnv, amount = 1000) {
  const { orderId, amount: amountStr } = await createOrder(env, amount);
  const res = await callSubmit(env, { document_type: 'PURCHASE_ORDER', document_id: orderId, amount_krw: amountStr });
  expect(res.status).toBe(200);
  return { orderId, instanceId: res.body.id as string, version: res.body.row_version as number };
}

describe('PGR7-APR: 결재 의견 및 반려 사유', () => {
  let env: ApprovalEnv;
  const condSnap = JSON.stringify({ schema_version: 1, condition: {}, form: { fields: [], signature_required: false } });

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
       VALUES ($1, $2, 'DEF_COMM', 1, 'PURCHASE_ORDER', $3, 'ACTIVE')`,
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

  it('(a) 승인 의견 저장', async () => {
    const { instanceId, version } = await submitOrder(env);
    const comment = `승인의견-${crypto.randomUUID()}`;
    const res = await callAct(env, { instance_id: instanceId, action: 'APPROVE', comment, expected_version: version }, env.tokenB);
    expect(res.status).toBe(200);
    const row = await env.admin.query(
      `SELECT id, comment FROM app.approval_action WHERE approval_instance_id=$1 ORDER BY occurred_at DESC LIMIT 1`,
      [instanceId]
    );
    expect(row.rows[0].comment).toBe(comment);
  });

  it('(b) 반려 의견 저장', async () => {
    const { instanceId, version } = await submitOrder(env);
    const comment = `반려의견-${crypto.randomUUID()}`;
    const res = await callAct(env, { instance_id: instanceId, action: 'REJECT', comment, expected_version: version }, env.tokenB);
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('REJECTED');
    const row = await env.admin.query(
      `SELECT id, comment FROM app.approval_action WHERE approval_instance_id=$1 ORDER BY occurred_at DESC LIMIT 1`,
      [instanceId]
    );
    expect(row.rows[0].comment).toBe(comment);
  });

  it('(c) 감사 로그에 의견 원문 없음', async () => {
    for (const action of ['APPROVE', 'REJECT'] as const) {
      const { instanceId, version } = await submitOrder(env);
      const comment = `비공개의견-${action}-${crypto.randomUUID()}`;
      const res = await callAct(env, { instance_id: instanceId, action, comment, expected_version: version }, env.tokenB);
      expect(res.status).toBe(200);
      const actionRow = await env.admin.query(
        `SELECT id FROM app.approval_action WHERE approval_instance_id=$1 ORDER BY occurred_at DESC LIMIT 1`,
        [instanceId]
      );
      const auditRes = await env.admin.query(
        `SELECT diff_summary FROM app.audit_event WHERE company_id=$1 AND resource_type='approval_action' AND resource_id=$2`,
        [env.seed.companyAId, actionRow.rows[0].id]
      );
      expect(auditRes.rows.length).toBeGreaterThanOrEqual(1);
      expect(JSON.stringify(auditRes.rows)).not.toContain(comment);
      expect(auditRes.rows[0].diff_summary.after.comment).toBe('[REDACTED]');
    }
    const { instanceId, version } = await submitOrder(env);
    const withdrawComment = `비공개회수-${crypto.randomUUID()}`;
    const withdrawRes = await callAct(env, { instance_id: instanceId, action: 'WITHDRAW', comment: withdrawComment, expected_version: version }, env.tokenA);
    expect(withdrawRes.status).toBe(200);
    const wAction = await env.admin.query(
      `SELECT id FROM app.approval_action WHERE approval_instance_id=$1 AND action='WITHDRAW' ORDER BY occurred_at DESC LIMIT 1`,
      [instanceId]
    );
    const wAudit = await env.admin.query(
      `SELECT diff_summary FROM app.audit_event WHERE company_id=$1 AND resource_type='approval_action' AND resource_id=$2`,
      [env.seed.companyAId, wAction.rows[0].id]
    );
    expect(wAudit.rows.length).toBeGreaterThanOrEqual(1);
    expect(JSON.stringify(wAudit.rows)).not.toContain(withdrawComment);
    expect(wAudit.rows[0].diff_summary.after.comment).toBe('[REDACTED]');
  });

  it.each([
    { name: 'comment 없음', payload: {} },
    { name: '빈 문자열', payload: { comment: '' } },
    { name: '공백 문자열', payload: { comment: '   ' } },
  ])('(d) 반려 의견 필수: $name', async ({ payload }) => {
    const { instanceId, version } = await submitOrder(env);
    const beforeActions = await env.admin.query(
      `SELECT count(*)::int AS count FROM app.approval_action WHERE approval_instance_id = $1`, [instanceId]
    );
    const beforeInst = await env.admin.query(
      `SELECT status, row_version FROM app.approval_instance WHERE id = $1`, [instanceId]
    );
    const res = await callAct(env, { instance_id: instanceId, action: 'REJECT', ...payload, expected_version: version }, env.tokenB);
    expect(res.status).toBe(400);
    const code = res.body?.error?.code ?? res.body?.code;
    expect(code).toBe('COMMENT_REQUIRED');
    const afterActions = await env.admin.query(
      `SELECT count(*)::int AS count FROM app.approval_action WHERE approval_instance_id = $1`, [instanceId]
    );
    const afterInst = await env.admin.query(
      `SELECT status, row_version FROM app.approval_instance WHERE id = $1`, [instanceId]
    );
    expect(afterActions.rows[0].count).toBe(beforeActions.rows[0].count);
    expect(afterInst.rows[0].status).toBe(beforeInst.rows[0].status);
    expect(afterInst.rows[0].row_version).toBe(beforeInst.rows[0].row_version);
  });

  it('(e) 503 없음', async () => {
    const { instanceId, version } = await submitOrder(env);
    const res = await callAct(env, { instance_id: instanceId, action: 'APPROVE', comment: '503체크', expected_version: version }, env.tokenB);
    const code = res.body?.error?.code ?? res.body?.code;
    expect(res.status).not.toBe(503);
    expect(code).not.toBe('APPROVAL_COMMENT_INTEGRATION_REQUIRED');
  });

  it('(f) 의견 1001자', async () => {
    const { instanceId, version } = await submitOrder(env);
    const beforeActions = await env.admin.query(
      `SELECT count(*)::int AS count FROM app.approval_action WHERE approval_instance_id = $1`, [instanceId]
    );
    const res = await callAct(env, {
      instance_id: instanceId, action: 'APPROVE', comment: 'a'.repeat(1001), expected_version: version,
    }, env.tokenB);
    expect(res.status).toBe(400);
    const code = res.body?.error?.code ?? res.body?.code;
    expect(code).toBe('VALIDATION_ERROR');
    const afterActions = await env.admin.query(
      `SELECT count(*)::int AS count FROM app.approval_action WHERE approval_instance_id = $1`, [instanceId]
    );
    expect(afterActions.rows[0].count).toBe(beforeActions.rows[0].count);
  });

  it('(g) 승인·회수는 의견 선택: comment 없는 APPROVE -> 200', async () => {
    const { instanceId, version } = await submitOrder(env);
    const res = await callAct(env, { instance_id: instanceId, action: 'APPROVE', expected_version: version }, env.tokenB);
    expect(res.status).toBe(200);
  });
});
