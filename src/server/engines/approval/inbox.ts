import type { RouteContext } from '../../http/types';
import { redactRow } from '../../resources/redact';
import { approvalInstancesResource } from '../../resources/domains/hr_approval_appr';
import { loadActor, requirePermission } from './documentAccess';
import { readSnapshot } from './snapshot';
import { canRepresent } from './delegation';

export async function inboxApproval(ctx: RouteContext) {
  const actor = await loadActor(ctx.client, ctx.companyId, ctx.memberId, ctx.branchId ?? null);
  requirePermission(actor, ctx.companyId, ctx.branchId ?? null, 'approve', 'approval_instance');
  const result = await ctx.client.query<{
    id: string; instance_id: string; definition_step_id: string; assignee_id: string;
    document_type: string; document_id: string; requester_id: string;
    row_version: number; activated_at: Date; condition_snapshot: unknown; branch_id: string | null;
  }>(
    `SELECT s.id,s.approval_instance_id AS instance_id,s.definition_step_id,s.assignee_id,
       i.document_type,i.document_id,i.requester_id,i.row_version,i.condition_snapshot,i.branch_id,s.activated_at
     FROM app.approval_step_instance s
     JOIN app.approval_instance i ON i.company_id=s.company_id AND i.id=s.approval_instance_id
     WHERE s.company_id=$1 AND s.status='ACTIVE' AND i.status='IN_PROGRESS' AND i.cancelled_at IS NULL
       AND ($3::uuid IS NULL OR i.branch_id=$3)
       AND (s.assignee_id=$2 OR EXISTS (SELECT 1 FROM app.approval_delegation d
         WHERE d.company_id=s.company_id AND d.delegator_id=s.assignee_id AND d.delegate_id=$2
           AND d.status='ACTIVE' AND d.cancelled_at IS NULL AND d.starts_at<=clock_timestamp() AND d.ends_at>clock_timestamp()))
     ORDER BY s.activated_at DESC,s.id LIMIT 200`, [ctx.companyId, ctx.memberId, ctx.branchId ?? null],
  );
  const rows = [];
  for (const row of result.rows) {
    if (row.requester_id === ctx.memberId) continue;
    const snapshot = readSnapshot(row.condition_snapshot);
    if (snapshot.source.id !== row.document_id || snapshot.source.branch_id !== row.branch_id ||
      snapshot.source.document_type !== row.document_type || snapshot.submitted_by !== row.requester_id) continue;
    const group = snapshot.steps.find(step => step.id === row.definition_step_id && step.assignee_ids.includes(row.assignee_id));
    if (!group) continue;
    const member = await loadActor(ctx.client, ctx.companyId, ctx.memberId, row.branch_id);
    requirePermission(member, ctx.companyId, row.branch_id, 'approve', 'approval_instance');
    if (!await canRepresent(ctx.client, ctx.companyId, ctx.memberId, row.assignee_id, group.definition.allow_counter_approval, snapshot.source)) continue;
    rows.push(redactRow(approvalInstancesResource, {
      id: row.id, instance_id: row.instance_id, document_type: row.document_type,
      document_id: row.document_id, requester_id: row.requester_id, row_version: Number(row.row_version),
      step_no: group.definition.step_no, parallel_group: group.definition.parallel_group,
      completion_rule: group.definition.completion_rule, activated_at: row.activated_at,
      definition_version: snapshot.definition_version, document_version: snapshot.source.version,
    }));
  }
  return { rows };
}
