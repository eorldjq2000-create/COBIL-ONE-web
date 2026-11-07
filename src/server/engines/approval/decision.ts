import type { PoolClient } from 'pg';
import { HttpError } from '../../http/errors';
import type { ApprovalInstanceRow, DefinitionStepRow } from './types';

interface ActiveStepRow extends DefinitionStepRow {
  step_instance_id: string;
  assignee_id: string;
  delegated_from_id: string | null;
}

export async function processActDecision(
  client: PoolClient,
  companyId: string,
  memberId: string,
  instance: ApprovalInstanceRow,
  action: 'APPROVE' | 'REJECT',
  comment?: string
) {
  const activeStepsRes = await client.query<ActiveStepRow>(
    `SELECT asi.id as step_instance_id, asi.assignee_id, asi.delegated_from_id,
            ads.id, ads.step_no, ads.parallel_group, ads.completion_rule,
            ads.quorum_count, ads.approver_rule, ads.allow_counter_approval
     FROM app.approval_step_instance asi
     JOIN app.approval_definition_step ads ON ads.id = asi.definition_step_id
     WHERE asi.company_id = $1 AND asi.approval_instance_id = $2 AND asi.status = 'ACTIVE'`,
    [companyId, instance.id]
  );

  let targetStep: ActiveStepRow | undefined;
  for (const s of activeStepsRes.rows) {
    if (s.assignee_id === memberId) {
      targetStep = s;
      break;
    }
    if (s.allow_counter_approval) {
      if (s.delegated_from_id === memberId) {
        targetStep = s;
        break;
      }
      const delRes = await client.query(
        `SELECT 1 FROM app.approval_delegation
         WHERE company_id = $1 AND delegator_id = $2 AND delegate_id = $3
           AND status = 'ACTIVE' AND starts_at <= clock_timestamp() AND ends_at >= clock_timestamp()`,
        [companyId, s.assignee_id, memberId]
      );
      if (delRes.rows.length > 0) {
        targetStep = s;
        break;
      }
    }
  }

  if (!targetStep) {
    throw new HttpError(403, 'FORBIDDEN', '결재 권한이 없거나 활성화된 단계가 아닙니다');
  }

  if (action === 'REJECT') {
    await client.query(
      `UPDATE app.approval_step_instance SET status = 'REJECTED', completed_at = clock_timestamp() WHERE id = $1`,
      [targetStep.step_instance_id]
    );
    await client.query(
      `INSERT INTO app.approval_action (company_id, approval_instance_id, step_instance_id, actor_id, action, channel, comment)
       VALUES ($1, $2, $3, $4, 'REJECT', 'API', $5)`,
      [companyId, instance.id, targetStep.step_instance_id, memberId, comment ?? null]
    );
    await client.query(
      `UPDATE app.approval_instance SET status = 'REJECTED', updated_at = clock_timestamp(),
              updated_by = $2, row_version = row_version + 1 WHERE id = $1`,
      [instance.id, memberId]
    );
    await client.query(
      `UPDATE app.approval_step_instance SET status = 'SKIPPED', completed_at = clock_timestamp()
       WHERE approval_instance_id = $1 AND status IN ('ACTIVE', 'WAITING')`,
      [instance.id]
    );
    return { success: true, instance_id: instance.id, status: 'REJECTED' };
  }

  // APPROVE
  await client.query(
    `UPDATE app.approval_step_instance SET status = 'APPROVED', completed_at = clock_timestamp() WHERE id = $1`,
    [targetStep.step_instance_id]
  );
  await client.query(
    `INSERT INTO app.approval_action (company_id, approval_instance_id, step_instance_id, actor_id, action, channel, comment)
     VALUES ($1, $2, $3, $4, 'APPROVE', 'API', $5)`,
    [companyId, instance.id, targetStep.step_instance_id, memberId, comment ?? null]
  );

  const stepStats = await client.query<{ total: number; approved: number }>(
    `SELECT count(*)::int as total, count(*) filter (where status = 'APPROVED')::int as approved
     FROM app.approval_step_instance
     WHERE approval_instance_id = $1 AND definition_step_id = $2`,
    [instance.id, targetStep.id]
  );
  const { total, approved } = stepStats.rows[0];

  let isStepComplete = false;
  if (targetStep.completion_rule === 'ALL') {
    isStepComplete = approved >= total;
  } else if (targetStep.completion_rule === 'ANY') {
    isStepComplete = approved >= 1;
    if (isStepComplete) {
      await client.query(
        `UPDATE app.approval_step_instance SET status = 'SKIPPED', completed_at = clock_timestamp()
         WHERE approval_instance_id = $1 AND definition_step_id = $2 AND status IN ('ACTIVE', 'WAITING')`,
        [instance.id, targetStep.id]
      );
    }
  } else if (targetStep.completion_rule === 'QUORUM') {
    const qCount = targetStep.quorum_count ?? 1;
    isStepComplete = approved >= qCount;
    if (isStepComplete) {
      await client.query(
        `UPDATE app.approval_step_instance SET status = 'SKIPPED', completed_at = clock_timestamp()
         WHERE approval_instance_id = $1 AND definition_step_id = $2 AND status IN ('ACTIVE', 'WAITING')`,
        [instance.id, targetStep.id]
      );
    }
  }

  if (!isStepComplete) {
    return { success: true, instance_id: instance.id, status: 'IN_PROGRESS', step_no: targetStep.step_no };
  }

  // Check all parallel groups at the current step_no
  const parallelSteps = await client.query<DefinitionStepRow>(
    `SELECT id, step_no, completion_rule, quorum_count
     FROM app.approval_definition_step
     WHERE company_id = $1 AND definition_id = $2 AND step_no = $3`,
    [companyId, instance.definition_id, targetStep.step_no]
  );

  for (const pStep of parallelSteps.rows) {
    const pStats = await client.query<{ total: number; approved: number }>(
      `SELECT count(*)::int as total, count(*) filter (where status = 'APPROVED')::int as approved
       FROM app.approval_step_instance
       WHERE approval_instance_id = $1 AND definition_step_id = $2`,
      [instance.id, pStep.id]
    );
    const pTot = pStats.rows[0].total;
    const pApp = pStats.rows[0].approved;

    let pComplete = false;
    if (pStep.completion_rule === 'ALL') pComplete = pApp >= pTot;
    else if (pStep.completion_rule === 'ANY') pComplete = pApp >= 1;
    else if (pStep.completion_rule === 'QUORUM') pComplete = pApp >= (pStep.quorum_count ?? 1);

    if (!pComplete) {
      return { success: true, instance_id: instance.id, status: 'IN_PROGRESS', step_no: targetStep.step_no };
    }
  }

  // All parallel groups of current step_no are complete -> Advance to next step_no or approve instance
  const nextStepRes = await client.query<{ step_no: number }>(
    `SELECT step_no FROM app.approval_definition_step
     WHERE company_id = $1 AND definition_id = $2 AND step_no > $3
     ORDER BY step_no ASC LIMIT 1`,
    [companyId, instance.definition_id, targetStep.step_no]
  );

  if (nextStepRes.rows.length > 0) {
    const nextStepNo = nextStepRes.rows[0].step_no;
    await client.query(
      `UPDATE app.approval_step_instance SET status = 'ACTIVE', activated_at = clock_timestamp()
       WHERE approval_instance_id = $1
         AND definition_step_id IN (
           SELECT id FROM app.approval_definition_step
           WHERE company_id = $2 AND definition_id = $3 AND step_no = $4
         )
         AND status = 'WAITING'`,
      [instance.id, companyId, instance.definition_id, nextStepNo]
    );
    return { success: true, instance_id: instance.id, status: 'IN_PROGRESS', current_step_no: nextStepNo };
  }

  // Last step completed -> instance APPROVED
  await client.query(
    `UPDATE app.approval_instance
     SET status = 'APPROVED', updated_at = clock_timestamp(), updated_by = $2, row_version = row_version + 1
     WHERE id = $1`,
    [instance.id, memberId]
  );
  return { success: true, instance_id: instance.id, status: 'APPROVED' };
}
