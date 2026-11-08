import { randomUUID } from 'node:crypto';
import { initApprovalDb, closeApprovalDb, type ApprovalEnv } from './pgr7_approval_fixtures';
import { seedApprovalDefinition } from './pgr7_approval_scenarios';

export type W4Env = ApprovalEnv & { orderId: string };

export async function initW4(): Promise<W4Env> {
  const env = await initApprovalDb();
  try {
    const orderId = randomUUID();
    await env.admin.query(
      `INSERT INTO app.purchase_order
       (id, company_id, branch_id, tax_unit_id, created_by, document_no, supplier_id,
        order_date, supply_amount_krw, tax_amount_krw, total_amount_krw)
       VALUES ($1,$2,$3,$4,$5,$6,$7,CURRENT_DATE,10000,1000,11000)`,
      [orderId, env.seed.companyAId, env.seed.branchAId, env.seed.taxUnitAId,
        env.seed.memberAId, `W4-${orderId}`, env.seed.partyId],
    );
    await env.admin.query(
      `INSERT INTO app.purchase_order_line
       (company_id, purchase_order_id, line_no, item_id, quantity, unit_price,
        supply_amount_krw, tax_amount_krw)
       VALUES ($1,$2,1,$3,1,10000,10000,1000)`,
      [env.seed.companyAId, orderId, env.seed.itemId],
    );
    await seedApprovalDefinition(env, 'PURCHASE_ORDER', [
      { rule: { type: 'MEMBER', member_id: env.memberBId } },
    ]);
    await env.admin.query(
      `UPDATE app.approval_definition SET branch_id=$2,condition_snapshot=$3 WHERE company_id=$1`,
      [env.seed.companyAId, env.seed.branchAId,
        JSON.stringify({ schema_version: 1, condition: {}, form: { fields: [], signature_required: false } })],
    );
    await env.admin.query(
      `INSERT INTO app.permission_grant (company_id,member_id,action,resource_type,scope_type)
       SELECT $1,id,'*','*','COMPANY' FROM app.member WHERE company_id=$1 AND id=ANY($2::uuid[])`,
      [env.seed.companyAId, [env.memberBId, env.memberCId, env.memberDId]],
    );
    return { ...env, orderId };
  } catch (error) {
    await closeApprovalDb(env);
    throw error;
  }
}

export { closeApprovalDb as closeW4 };

export async function counts(env: W4Env) {
  const result = await env.admin.query(
    `SELECT
      (SELECT count(*)::int FROM app.approval_instance WHERE company_id=$1) AS instances,
      (SELECT count(*)::int FROM app.approval_step_instance WHERE company_id=$1) AS steps,
      (SELECT count(*)::int FROM app.approval_action WHERE company_id=$1) AS actions,
      (SELECT count(*)::int FROM app.audit_event WHERE company_id=$1) AS audits,
      (SELECT count(*)::int FROM app.realtime_signal WHERE company_id=$1) AS signals,
      (SELECT count(*)::int FROM app.outbox_event WHERE company_id=$1) AS outbox`,
    [env.seed.companyAId],
  );
  return result.rows[0];
}
