import type { RouteContext } from '../../http/types';
import { HttpError } from '../../http/errors';
import type { SubmitApprovalInput } from './types';
import { SubmitApprovalSchema } from './types';
import { findDefinition } from './helpers';
import { lockSource, loadActor, requirePermission } from './documentAccess';
import { createSnapshot } from './snapshot';
import { requireApprovalIntegration } from './completion';

export async function submitApproval(ctx: RouteContext<SubmitApprovalInput>) {
  const parsed = SubmitApprovalSchema.safeParse(ctx.input);
  if (!parsed.success) throw new HttpError(400, 'VALIDATION_ERROR', '상신 입력을 확인해 주세요');
  ctx = { ...ctx, input: parsed.data };
  if (ctx.req.headers.has('x-impersonation-session')) throw new HttpError(403, 'FORBIDDEN', '점검 세션에서는 상신할 수 없습니다');
  const { client, companyId, memberId, input } = ctx;
  const source = await lockSource(ctx, input.document_type, input.document_id);
  const actor = await loadActor(client, companyId, memberId, source.branch_id);
  const resType = (source.document_type === 'STOCKTAKE' || source.document_type === 'inventory_count') ? 'inventory_count' : 'purchase_order';
  requirePermission(actor, companyId, source.branch_id, 'submit', resType, source.owner_id);
  if (input.document_version !== undefined && input.document_version !== source.version) {
    throw new HttpError(409, 'SOURCE_VERSION_CONFLICT', '원문 버전을 새로 조회해 주세요');
  }
  if (input.amount_krw !== source.amount_krw) throw new HttpError(409, 'SOURCE_AMOUNT_MISMATCH', '원문 금액을 새로 조회해 주세요');
  // Every creator and actor locks the real source before the instance, including absent instances.
  await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',
    [`approval-source:${companyId}:${input.document_type}:${input.document_id}`]);
  const existing = await client.query<{ status: string; condition_snapshot: unknown }>(
    `SELECT status,condition_snapshot FROM app.approval_instance
     WHERE company_id=$1 AND document_type=$2 AND document_id=$3 FOR UPDATE`,
    [companyId, input.document_type, input.document_id],
  );
  if (existing.rows.some(row => !['REJECTED', 'WITHDRAWN'].includes(row.status) ||
    (row.condition_snapshot as { source?: { version?: number } })?.source?.version === source.version)) {
    throw new HttpError(409, 'INSTANCE_ALREADY_EXISTS', '이 원문 버전은 이미 상신되었습니다');
  }
  const definition = await findDefinition(client, companyId, input.document_type, source.amount_krw, actor, source.branch_id);
  const { snapshot, signature } = await createSnapshot(ctx, source, actor, definition);
  requireApprovalIntegration(source.document_type);
  const inserted = await client.query<{ id: string; row_version: number }>(
    `INSERT INTO app.approval_instance
     (company_id,branch_id,definition_id,document_type,document_id,requester_id,organization_snapshot,condition_snapshot,status)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'IN_PROGRESS') RETURNING id,row_version`,
    [companyId, source.branch_id, definition.id, input.document_type, source.id, memberId,
      JSON.stringify({ requester_org_unit_id: actor.org_unit_id, requester_role_codes: actor.role_codes }), JSON.stringify(snapshot)],
  );
  const instance = inserted.rows[0];
  const first = Math.min(...snapshot.steps.map(step => step.definition.step_no));
  for (const step of snapshot.steps) {
    for (const assignee of step.assignee_ids) {
      await client.query(
        `INSERT INTO app.approval_step_instance
         (company_id,branch_id,approval_instance_id,definition_step_id,assignee_id,status,activated_at)
         VALUES ($1,$2,$3,$4,$5,$6,CASE WHEN $6='ACTIVE' THEN clock_timestamp() ELSE NULL END)`,
        [companyId, source.branch_id, instance.id, step.id, assignee, step.definition.step_no === first ? 'ACTIVE' : 'WAITING'],
      );
    }
  }
  await client.query(
    `INSERT INTO app.approval_action
     (company_id,branch_id,approval_instance_id,actor_id,action,channel,
      signature_file_id,signature_sha256,signed_document_version)
     VALUES ($1,$2,$3,$4,'SUBMIT','API',$5,$6,$7)`,
    [
      companyId,
      source.branch_id,
      instance.id,
      memberId,
      signature?.id ?? null,
      signature?.sha256 ?? null,
      signature ? source.version : null,
    ],
  );
  return { id: instance.id, definition_id: definition.id, definition_version: definition.version_no,
    document_type: input.document_type, document_id: source.id, document_version: source.version,
    status: 'IN_PROGRESS', row_version: Number(instance.row_version) };
}
