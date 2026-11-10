import type { RouteContext } from '../../http/types';
import { HttpError } from '../../http/errors';
import { ActApprovalSchema, type ActApprovalInput, type ApprovalInstanceRow } from './types';
import { processActDecision, updateInstance } from './decision';
import { loadActor, lockSource, requirePermission } from './documentAccess';
import { readSnapshot, verifySource } from './snapshot';
import { requireSignatureFile, type SignatureFileResult } from './signature';

export async function actApproval(ctx: RouteContext<ActApprovalInput>) {
  const parsed = ActApprovalSchema.safeParse(ctx.input);
  if (!parsed.success) throw new HttpError(400, 'VALIDATION_ERROR', '결재 입력을 확인해 주세요');
  ctx = { ...ctx, input: parsed.data };
  const { client, companyId, memberId, input } = ctx;
  if (input.expected_version === undefined) throw new HttpError(400, 'VERSION_REQUIRED', '최신 결재 버전을 함께 보내 주세요');
  if (input.action === 'REJECT' && !input.comment) throw new HttpError(400, 'COMMENT_REQUIRED', '반려 사유를 입력해 주세요');
  if (ctx.req.headers.has('x-impersonation-session')) throw new HttpError(403, 'FORBIDDEN', '점검 세션에서는 결재할 수 없습니다');
  const probe = await client.query<{ document_type: string; document_id: string }>(
    `SELECT document_type,document_id FROM app.approval_instance WHERE company_id=$1 AND id=$2`,
    [companyId, input.instance_id],
  );
  if (!probe.rows[0]) throw new HttpError(404, 'NOT_FOUND', '결재를 찾을 수 없습니다');
  const source = await lockSource(ctx, probe.rows[0].document_type, probe.rows[0].document_id);
  await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))', [`approval:${input.instance_id}`]);
  const result = await client.query<ApprovalInstanceRow>(
    `SELECT id,company_id,branch_id,definition_id,document_type,document_id,requester_id,status,row_version,
       condition_snapshot,organization_snapshot FROM app.approval_instance WHERE company_id=$1 AND id=$2 FOR UPDATE`,
    [companyId, input.instance_id],
  );
  const instance = result.rows[0];
  if (!instance || instance.document_type !== source.document_type || instance.document_id !== source.id || instance.branch_id !== source.branch_id) {
    throw new HttpError(409, 'APPROVAL_SOURCE_CHANGED', '원문 연결을 확인해 주세요');
  }
  if (instance.status !== 'IN_PROGRESS') throw new HttpError(409, 'INVALID_STATUS', '진행 중인 결재만 처리할 수 있습니다');
  if (Number(instance.row_version) !== input.expected_version) throw new HttpError(409, 'VERSION_CONFLICT', '최신 결재를 다시 조회해 주세요');
  const actor = await loadActor(client, companyId, memberId, source.branch_id);
  const snapshot = readSnapshot(instance.condition_snapshot);
  if (snapshot.submitted_by !== instance.requester_id || snapshot.definition_id !== instance.definition_id ||
    snapshot.source.id !== source.id || snapshot.source.document_type !== source.document_type) {
    throw new HttpError(409, 'APPROVAL_SNAPSHOT_INVALID', '결재 증거를 새로 생성해 주세요');
  }
  if (input.action !== 'APPROVE' && input.signature_file_id !== undefined) {
    throw new HttpError(400, 'VALIDATION_ERROR', '서명은 승인 시에만 제출할 수 있습니다');
  }
  if (input.action === 'WITHDRAW') {
    const resType = (source.document_type === 'STOCKTAKE' || source.document_type === 'inventory_count') ? 'inventory_count' : 'purchase_order';
    requirePermission(actor, companyId, source.branch_id, 'submit', resType, source.owner_id);
    if (instance.requester_id !== memberId) throw new HttpError(403, 'FORBIDDEN', '기안자만 회수할 수 있습니다');
    const approved = await client.query<{ count: number }>(
      `SELECT count(*)::int AS count FROM app.approval_step_instance
       WHERE company_id=$1 AND approval_instance_id=$2 AND status='APPROVED'`, [companyId, instance.id],
    );
    if (approved.rows[0].count) throw new HttpError(409, 'CANNOT_WITHDRAW_AFTER_APPROVAL', '승인된 단계가 있어 회수할 수 없습니다');
    await client.query(
      `UPDATE app.approval_step_instance SET status='SKIPPED',completed_at=clock_timestamp()
       WHERE company_id=$1 AND approval_instance_id=$2 AND status IN ('ACTIVE','WAITING')`, [companyId, instance.id],
    );
    await client.query(
      `INSERT INTO app.approval_action (company_id,branch_id,approval_instance_id,actor_id,action,channel,comment)
       VALUES ($1,$2,$3,$4,'WITHDRAW','API',$5)`, [companyId, source.branch_id, instance.id, memberId, input.comment ?? null],
    );
    return updateInstance(ctx, instance, 'WITHDRAWN');
  }
  if (memberId === instance.requester_id) throw new HttpError(403, 'SELF_APPROVAL_FORBIDDEN', '기안자는 자신의 문서를 결재할 수 없습니다');
  requirePermission(actor, companyId, source.branch_id, 'approve', 'approval_instance');
  let signature: SignatureFileResult | undefined;
  if (input.action === 'APPROVE') {
    if (snapshot.form.signature_required && !input.signature_file_id) {
      throw new HttpError(400, 'SIGNATURE_REQUIRED', '서명이 필수인 결재 양식입니다');
    }
    verifySource(snapshot, source);
    if (input.signature_file_id) {
      signature = await requireSignatureFile(ctx, input.signature_file_id);
    }
  }
  return processActDecision(ctx, instance, snapshot, source, signature);
}
