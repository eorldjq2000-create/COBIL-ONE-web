import type { RouteContext } from '../../http/types';
import { HttpError } from '../../http/errors';
import { redactRow } from '../../resources/redact';
import { approvalDefinitionsResource } from '../../resources/domains/hr_approval_appr';
import { loadActor, requirePermission } from './documentAccess';
import { definitionConfig } from './helpers';
import { Uuid, type DefinitionInput } from './schema';

export async function createDefinition(ctx: RouteContext<DefinitionInput>) {
  const actor = await loadActor(ctx.client, ctx.companyId, ctx.memberId, ctx.branchId ?? null);
  requirePermission(actor, ctx.companyId, ctx.branchId ?? null, 'create', 'approval_definition');
  if (ctx.req.headers.has('x-impersonation-session')) throw new HttpError(403, 'FORBIDDEN', '점검 세션에서는 변경할 수 없습니다');
  const { input, client } = ctx;
  const orgIds = input.condition.org_unit_ids ?? [];
  if (orgIds.length) {
    const rows = await client.query(
      `SELECT id FROM app.org_unit WHERE company_id=$1 AND id=ANY($2::uuid[])
       AND status='ACTIVE' AND cancelled_at IS NULL AND (branch_id IS NULL OR branch_id=$3)`,
      [ctx.companyId, orgIds, ctx.branchId ?? null],
    );
    if (rows.rowCount !== orgIds.length) throw new HttpError(400, 'ORG_RULE_INVALID', '활성 조직 조건을 확인해 주세요');
  }
  const roleCodes = input.condition.role_codes ?? [];
  if (roleCodes.length) {
    const rows = await client.query(
      `SELECT id FROM app.role_grade WHERE company_id=$1 AND code=ANY($2::text[]) AND cancelled_at IS NULL`,
      [ctx.companyId, roleCodes],
    );
    if (rows.rowCount !== roleCodes.length) throw new HttpError(400, 'ROLE_RULE_INVALID', '역할 조건을 확인해 주세요');
  }
  await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',
    [`approval-definition:${ctx.companyId}:${input.code}`]);
  const versions = await client.query<{ next: number }>(
    `SELECT (coalesce(max(version_no),0)+1)::int AS next FROM app.approval_definition WHERE company_id=$1 AND code=$2`,
    [ctx.companyId, input.code],
  );
  const inserted = await client.query<{ id: string; version_no: number }>(
    `INSERT INTO app.approval_definition
     (company_id,branch_id,code,version_no,document_type,condition_snapshot,status)
     VALUES ($1,$2,$3,$4,$5,$6,'ACTIVE') RETURNING id,version_no`,
    [ctx.companyId, ctx.branchId ?? null, input.code, versions.rows[0].next, input.document_type,
      JSON.stringify({ schema_version: 1, condition: input.condition, form: input.form })],
  );
  const definition = inserted.rows[0];
  for (const step of input.steps) {
    await client.query(
      `INSERT INTO app.approval_definition_step
       (company_id,branch_id,definition_id,step_no,parallel_group,completion_rule,quorum_count,approver_rule,allow_counter_approval)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
      [ctx.companyId, ctx.branchId ?? null, definition.id, step.step_no, step.parallel_group,
        step.completion_rule, step.quorum_count, JSON.stringify(step.approver_rule), step.allow_counter_approval],
    );
  }
  return redactRow(approvalDefinitionsResource, {
    id: definition.id, code: input.code, version_no: definition.version_no,
    document_type: input.document_type, status: 'ACTIVE',
  });
}

export async function listForms(ctx: RouteContext) {
  const actor = await loadActor(ctx.client, ctx.companyId, ctx.memberId, ctx.branchId ?? null);
  requirePermission(actor, ctx.companyId, ctx.branchId ?? null, 'read', 'approval_definition');
  const rows = await ctx.client.query<{
    id: string; code: string; version_no: number; document_type: string;
  }>(
    `SELECT id,code,version_no,document_type FROM app.approval_definition
     WHERE company_id=$1 AND branch_id IS NOT DISTINCT FROM $2::uuid
       AND status='ACTIVE' AND cancelled_at IS NULL ORDER BY code,version_no DESC LIMIT 200`,
    [ctx.companyId, ctx.branchId ?? null],
  );
  return { rows: rows.rows.map(row => redactRow(approvalDefinitionsResource, row)) };
}

export async function getForm(ctx: RouteContext) {
  const id = Uuid.safeParse(ctx.params.id);
  if (!id.success) throw new HttpError(400, 'VALIDATION_ERROR', '양식 식별자를 확인해 주세요');
  const actor = await loadActor(ctx.client, ctx.companyId, ctx.memberId, ctx.branchId ?? null);
  requirePermission(actor, ctx.companyId, ctx.branchId ?? null, 'read', 'approval_definition');
  const rows = await ctx.client.query<{
    id: string; code: string; version_no: number; document_type: string; condition_snapshot: unknown;
  }>(
    `SELECT id,code,version_no,document_type,condition_snapshot FROM app.approval_definition
     WHERE company_id=$1 AND id=$2 AND branch_id IS NOT DISTINCT FROM $3::uuid
       AND status='ACTIVE' AND cancelled_at IS NULL`,
    [ctx.companyId, id.data, ctx.branchId ?? null],
  );
  const row = rows.rows[0];
  if (!row) throw new HttpError(404, 'NOT_FOUND', '양식을 찾을 수 없습니다');
  return { id: row.id, code: row.code, version_no: row.version_no,
    document_type: row.document_type, form: definitionConfig(row.condition_snapshot).form };
}
