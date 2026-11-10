import { randomUUID } from 'node:crypto';
import { initApprovalDb, closeApprovalDb, type ApprovalEnv } from './pgr7_approval_fixtures';
import { seedApprovalDefinition } from './pgr7_approval_scenarios';
import { withRequest } from '../../../src/server/db/withRequest';
import { lockSource, loadActor } from '../../../src/server/engines/approval/documentAccess';
import { createSnapshot } from '../../../src/server/engines/approval/snapshot';
import type { ApproverRule, SubmitApprovalInput } from '../../../src/server/engines/approval/types';
import type { RouteContext } from '../../../src/server/http/types';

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
      (SELECT count(*)::int FROM app.approval_definition WHERE company_id=$1) AS definitions,
      (SELECT count(*)::int FROM app.approval_definition_step WHERE company_id=$1) AS definition_steps,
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

export interface StageSeed {
  rule: ApproverRule;
  step_no?: number;
  completion_rule?: 'ALL' | 'ANY' | 'QUORUM';
  quorum_count?: number;
  parallel_group?: string;
  allow_counter_approval?: boolean;
}

// C가 보관한 진행 중 상태를 시드한다. 상신/업무 완료 성공 증거로 세지 않는다.
export async function seedPending(env: W4Env, stages: StageSeed[] = [
  { rule: { type: 'MEMBER', member_id: env.memberBId } },
  { rule: { type: 'MEMBER', member_id: env.memberCId } },
]) {
  const definitions = await env.admin.query(
    'SELECT id,version_no,condition_snapshot FROM app.approval_definition WHERE company_id=$1',
    [env.seed.companyAId],
  );
  const definition = definitions.rows[0];
  await env.admin.query('DELETE FROM app.approval_definition_step WHERE company_id=$1', [env.seed.companyAId]);
  for (const [index, stage] of stages.entries()) {
    await env.admin.query(
      `INSERT INTO app.approval_definition_step
       (company_id,branch_id,definition_id,step_no,parallel_group,completion_rule,quorum_count,approver_rule,allow_counter_approval)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
      [env.seed.companyAId, env.seed.branchAId, definition.id, stage.step_no ?? index + 1,
        stage.parallel_group ?? null, stage.completion_rule ?? 'ALL', stage.quorum_count ?? null,
        JSON.stringify(stage.rule), stage.allow_counter_approval ?? false],
    );
  }
  return withRequest({ user_id: env.seed.userAId, companyId: env.seed.companyAId, branchId: env.seed.branchAId }, async client => {
    const input: SubmitApprovalInput = { document_type: 'PURCHASE_ORDER', document_id: env.orderId, amount_krw: '11000' };
    const ctx: RouteContext<SubmitApprovalInput> = {
      req: new Request('http://localhost/api/v2/engines/approval/submit'), client,
      authUser: { id: env.seed.userAId, payload: {} }, companyId: env.seed.companyAId,
      branchId: env.seed.branchAId, memberId: env.seed.memberAId, user_id: env.seed.userAId,
      input, params: {}, idempotencyKey: randomUUID(),
    };
    const source = await lockSource(ctx, input.document_type, input.document_id);
    const actor = await loadActor(client, ctx.companyId, ctx.memberId, source.branch_id);
    const { snapshot } = await createSnapshot(ctx, source, actor, definition);
    const instance = await client.query(
      `INSERT INTO app.approval_instance
       (company_id,branch_id,definition_id,document_type,document_id,requester_id,organization_snapshot,condition_snapshot,status)
       VALUES ($1,$2,$3,'PURCHASE_ORDER',$4,$5,'{}',$6,'IN_PROGRESS') RETURNING id,row_version`,
      [ctx.companyId, source.branch_id, definition.id, source.id, actor.id, JSON.stringify(snapshot)],
    );
    const first = Math.min(...snapshot.steps.map(group => group.definition.step_no));
    for (const group of snapshot.steps) {
      for (const assignee of group.assignee_ids) {
        await client.query(
          `INSERT INTO app.approval_step_instance
           (company_id,branch_id,approval_instance_id,definition_step_id,assignee_id,status,activated_at)
           VALUES ($1,$2,$3,$4,$5,$6,CASE WHEN $6='ACTIVE' THEN clock_timestamp() ELSE NULL END)`,
          [ctx.companyId, source.branch_id, instance.rows[0].id, group.id, assignee,
            group.definition.step_no === first ? 'ACTIVE' : 'WAITING'],
        );
      }
    }
    return { id: instance.rows[0].id as string, row_version: Number(instance.rows[0].row_version), snapshot };
  });
}

export { readApprovalState } from './pgr7_approval_scenarios';

export async function delegate(env: W4Env, from: string, to: string, filter: unknown = {}) {
  const result = await env.admin.query(
    `INSERT INTO app.approval_delegation
     (company_id,branch_id,delegator_id,delegate_id,starts_at,ends_at,resource_filter)
     VALUES ($1,$2,$3,$4,clock_timestamp()-interval '1 hour',clock_timestamp()+interval '1 hour',$5) RETURNING id`,
    [env.seed.companyAId, env.seed.branchAId, from, to, JSON.stringify(filter)],
  );
  return result.rows[0].id as string;
}

export async function grantRole(env: W4Env, memberId: string, code: string, rank: number, branchId: string | null = null) {
  const grade = await env.admin.query(
    `INSERT INTO app.role_grade (company_id,code,name,rank_no) VALUES ($1,$2,$2,$3)
     ON CONFLICT (company_id,code) DO UPDATE SET name=excluded.name RETURNING id`,
    [env.seed.companyAId, code, rank],
  );
  await env.admin.query(
    `INSERT INTO app.permission_grant (company_id,member_id,role_grade_id,action,resource_type,scope_type,scope_id)
     VALUES ($1,$2,$3,'approve','approval_instance',$4,$5)`,
    [env.seed.companyAId, memberId, grade.rows[0].id, branchId ? 'BRANCH' : 'COMPANY', branchId],
  );
}
