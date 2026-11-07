import type { RouteContext } from '../../http/types';

export async function inboxApproval(ctx: RouteContext<void>) {
  const { client, companyId, memberId } = ctx;

  const res = await client.query(
    `SELECT asi.id,
            asi.approval_instance_id AS instance_id,
            ai.document_type,
            ai.document_id,
            ai.requester_id,
            ads.step_no,
            ads.parallel_group,
            ads.completion_rule,
            asi.activated_at
     FROM app.approval_step_instance asi
     JOIN app.approval_instance ai ON ai.id = asi.approval_instance_id AND ai.company_id = asi.company_id
     JOIN app.approval_definition_step ads ON ads.id = asi.definition_step_id AND ads.company_id = asi.company_id
     WHERE asi.company_id = $1
       AND asi.assignee_id = $2
       AND asi.status = 'ACTIVE'
       AND ai.status = 'IN_PROGRESS'
     ORDER BY asi.activated_at DESC`,
    [companyId, memberId]
  );

  return { rows: res.rows };
}
