import crypto from 'node:crypto';
import type { ApproverRule } from '../../../src/server/engines/approval/types';
import type { ApprovalEnv } from './pgr7_approval_fixtures';

interface StepSpec {
  rule: ApproverRule;
  completionRule?: 'ALL' | 'ANY' | 'QUORUM';
  quorumCount?: number;
}

export async function seedApprovalDefinition(
  env: ApprovalEnv,
  documentType: string,
  steps: StepSpec[]
) {
  const definitionId = crypto.randomUUID();
  await env.admin.query(
    `INSERT INTO app.approval_definition
      (id, company_id, code, version_no, document_type, condition_snapshot, status)
     VALUES ($1, $2, $3, 1, $3, '{}', 'ACTIVE')`,
    [definitionId, env.seed.companyAId, documentType]
  );
  const stepIds: string[] = [];
  for (const [index, step] of steps.entries()) {
    const stepId = crypto.randomUUID();
    await env.admin.query(
      `INSERT INTO app.approval_definition_step
        (id, company_id, definition_id, step_no, completion_rule, quorum_count, approver_rule)
       VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [stepId, env.seed.companyAId, definitionId, index + 1,
        step.completionRule ?? 'ALL', step.quorumCount ?? null, JSON.stringify(step.rule)]
    );
    stepIds.push(stepId);
  }
  return { definitionId, stepIds };
}

export async function readApprovalState(env: ApprovalEnv, instanceId?: string) {
  const params = [env.seed.companyAId, instanceId ?? null];
  const instances = await env.admin.query(
    `SELECT * FROM app.approval_instance
     WHERE company_id = $1 AND ($2::uuid IS NULL OR id = $2) ORDER BY id`, params
  );
  const steps = await env.admin.query(
    `SELECT * FROM app.approval_step_instance
     WHERE company_id = $1 AND ($2::uuid IS NULL OR approval_instance_id = $2) ORDER BY id`, params
  );
  const actions = await env.admin.query(
    `SELECT * FROM app.approval_action
     WHERE company_id = $1 AND ($2::uuid IS NULL OR approval_instance_id = $2) ORDER BY id`, params
  );
  return { instances: instances.rows, steps: steps.rows, actions: actions.rows };
}
