import type { RouteContext } from '../../http/types';
import { HttpError } from '../../http/errors';
import type { SubmitApprovalInput, DefinitionStepRow, ApprovalInstanceRow } from './types';
import { findDefinition, resolveApprovers, resolveDelegation } from './helpers';

export async function submitApproval(ctx: RouteContext<SubmitApprovalInput>) {
  const { client, companyId, memberId, input } = ctx;

  const def = await findDefinition(client, companyId, input.document_type, input.amount_krw);

  const existing = await client.query<{ id: string; status: string }>(
    `SELECT id, status FROM app.approval_instance
     WHERE company_id = $1 AND document_type = $2 AND document_id = $3
     FOR UPDATE`,
    [companyId, input.document_type, input.document_id]
  );

  if (existing.rows.length > 0 && existing.rows[0].status !== 'DRAFT') {
    throw new HttpError(409, 'INSTANCE_ALREADY_EXISTS', '이미 결재가 진행 중이거나 완료된 문서입니다');
  }

  const stepsRes = await client.query<DefinitionStepRow>(
    `SELECT id, step_no, parallel_group, completion_rule, quorum_count, approver_rule, allow_counter_approval
     FROM app.approval_definition_step
     WHERE company_id = $1 AND definition_id = $2
     ORDER BY step_no ASC, id ASC`,
    [companyId, def.id]
  );

  if (!stepsRes.rows.length) {
    throw new HttpError(400, 'NO_STEPS_DEFINED', '결재 단계가 정의되지 않았습니다');
  }

  const msRes = await client.query<{ org_unit_id: string | null }>(
    `SELECT org_unit_id FROM app.membership
     WHERE company_id = $1 AND member_id = $2 AND status = 'ACTIVE'
     ORDER BY valid_from DESC LIMIT 1`,
    [companyId, memberId]
  );
  const orgSnapshot = JSON.stringify({ requester_org_unit_id: msRes.rows[0]?.org_unit_id ?? null });
  const condSnapshot = JSON.stringify({ amount_krw: input.amount_krw });

  let inst: ApprovalInstanceRow;
  if (existing.rows.length > 0) {
    const updated = await client.query<ApprovalInstanceRow>(
      `UPDATE app.approval_instance
       SET definition_id = $2, requester_id = $3, organization_snapshot = $4,
           condition_snapshot = $5, status = 'IN_PROGRESS', updated_at = clock_timestamp(),
           updated_by = $3, row_version = row_version + 1
       WHERE id = $1 RETURNING *`,
      [existing.rows[0].id, def.id, memberId, orgSnapshot, condSnapshot]
    );
    inst = updated.rows[0];
  } else {
    const inserted = await client.query<ApprovalInstanceRow>(
      `INSERT INTO app.approval_instance
        (company_id, definition_id, document_type, document_id, requester_id,
         organization_snapshot, condition_snapshot, status)
       VALUES ($1, $2, $3, $4, $5, $6, $7, 'IN_PROGRESS') RETURNING *`,
      [companyId, def.id, input.document_type, input.document_id, memberId, orgSnapshot, condSnapshot]
    );
    inst = inserted.rows[0];
  }

  const minStepNo = Math.min(...stepsRes.rows.map((s) => s.step_no));

  for (const step of stepsRes.rows) {
    const approverIds = await resolveApprovers(client, companyId, memberId, step.approver_rule);
    const isFirstStep = step.step_no === minStepNo;
    const initialStatus = isFirstStep ? 'ACTIVE' : 'WAITING';

    for (const apprId of approverIds) {
      const { assigneeId, delegatedFromId } = await resolveDelegation(client, companyId, apprId);
      await client.query(
        `INSERT INTO app.approval_step_instance
          (company_id, approval_instance_id, definition_step_id, assignee_id, delegated_from_id,
           status, activated_at)
         VALUES ($1, $2, $3, $4, $5, $6, CASE WHEN $6 = 'ACTIVE' THEN clock_timestamp() ELSE null END)`,
        [companyId, inst.id, step.id, assigneeId, delegatedFromId, initialStatus]
      );
    }
  }

  await client.query(
    `INSERT INTO app.approval_action
      (company_id, approval_instance_id, actor_id, action, channel, occurred_at)
     VALUES ($1, $2, $3, 'SUBMIT', 'API', clock_timestamp())`,
    [companyId, inst.id, memberId]
  );

  return {
    id: inst.id,
    definition_id: def.id,
    status: inst.status,
    document_type: inst.document_type,
    document_id: inst.document_id,
    row_version: Number(inst.row_version),
  };
}
