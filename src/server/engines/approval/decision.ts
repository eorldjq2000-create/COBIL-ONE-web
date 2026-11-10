import type { RouteContext } from '../../http/types';
import { HttpError } from '../../http/errors';
import type { ActApprovalInput, ApprovalInstanceRow } from './types';
import type { ApprovalSnapshot } from './snapshot';
import { loadActor, type Source } from './documentAccess';
import { canRepresent } from './delegation';
import { completeApproval } from './completion';
import type { SignatureFileResult } from './signature';

interface StepRow {
  id: string; definition_step_id: string; assignee_id: string;
  delegated_from_id: string | null; status: string; cancelled_at: Date | null; branch_id: string | null;
}

function requiredVotes(group: ApprovalSnapshot['steps'][number]) {
  return group.definition.completion_rule === 'ALL' ? group.assignee_ids.length
    : group.definition.completion_rule === 'ANY' ? 1 : group.definition.quorum_count!;
}

export async function updateInstance(ctx: RouteContext<ActApprovalInput>, instance: ApprovalInstanceRow,
  status: 'IN_PROGRESS' | 'APPROVED' | 'REJECTED' | 'WITHDRAWN') {
  const result = await ctx.client.query<{ row_version: number }>(
    `UPDATE app.approval_instance SET status=$3,updated_at=clock_timestamp(),updated_by=$4,row_version=row_version+1
     WHERE company_id=$1 AND id=$2 AND row_version=$5 RETURNING row_version`,
    [ctx.companyId, instance.id, status, ctx.memberId, instance.row_version],
  );
  if (!result.rows[0]) throw new HttpError(409, 'VERSION_CONFLICT', '결재 버전을 다시 조회해 주세요');
  return { success: true, instance_id: instance.id, status, row_version: Number(result.rows[0].row_version) };
}

export async function processActDecision(ctx: RouteContext<ActApprovalInput>, instance: ApprovalInstanceRow,
  snapshot: ApprovalSnapshot, source: Source, signature?: SignatureFileResult) {
  const { client, companyId, memberId, input } = ctx;
  const rows = await client.query<StepRow>(
    `SELECT id,definition_step_id,assignee_id,delegated_from_id,status,cancelled_at,branch_id FROM app.approval_step_instance
     WHERE company_id=$1 AND approval_instance_id=$2 ORDER BY id FOR UPDATE`, [companyId, instance.id],
  );
  const steps = rows.rows;
  for (const group of snapshot.steps) {
    const actual = steps.filter(step => step.definition_step_id === group.id);
    const originals = actual.map(step => step.delegated_from_id ?? step.assignee_id);
    if (actual.length !== group.assignee_ids.length || new Set(originals).size !== originals.length ||
      originals.some(id => !group.assignee_ids.includes(id))) {
      throw new HttpError(409, 'APPROVAL_STEPS_INVALID', '결재 단계가 스냅샷과 다릅니다');
    }
  }
  if (steps.some(step => step.cancelled_at || step.branch_id !== source.branch_id ||
    !snapshot.steps.some(group => group.id === step.definition_step_id))) {
    throw new HttpError(409, 'APPROVAL_STEPS_INVALID', '등록되지 않은 결재 단계입니다');
  }
  const pending = snapshot.steps.filter(group => steps.some(step => step.definition_step_id === group.id &&
    ['ACTIVE', 'WAITING'].includes(step.status)));
  const stage = Math.min(...pending.map(group => group.definition.step_no));
  const active = steps.filter(step => step.status === 'ACTIVE');
  if (!active.length || active.some(step => snapshot.steps.find(group => group.id === step.definition_step_id)!.definition.step_no !== stage)) {
    throw new HttpError(409, 'APPROVAL_STEPS_INVALID', '현재 결재 단계를 확인해 주세요');
  }
  for (const group of snapshot.steps) {
    const members = steps.filter(step => step.definition_step_id === group.id);
    const approved = members.filter(step => step.status === 'APPROVED').length;
    const valid = group.definition.step_no < stage
      ? approved >= requiredVotes(group) && members.every(step => ['APPROVED', 'SKIPPED'].includes(step.status))
      : group.definition.step_no === stage
        ? members.every(step => ['ACTIVE', 'APPROVED', 'SKIPPED'].includes(step.status))
        : members.every(step => step.status === 'WAITING');
    if (!valid) throw new HttpError(409, 'APPROVAL_STEPS_INVALID', '이전 단계의 승인과 현재 활성 단계를 확인해 주세요');
  }
  let target: StepRow | undefined;
  for (const step of active) {
    const group = snapshot.steps.find(group => group.id === step.definition_step_id)!;
    const original = step.delegated_from_id ?? step.assignee_id;
    if (await canRepresent(client, companyId, memberId, original, group.definition.allow_counter_approval, snapshot.source)) {
      const member = await loadActor(client, companyId, original, source.branch_id);
      if (group.definition.approver_rule.type === 'ROLE' && !member.role_codes.includes(group.definition.approver_rule.role_code)) {
        throw new HttpError(403, 'APPROVER_ROLE_CHANGED', '결재자의 활성 역할을 확인해 주세요');
      }
      target = step;
      break;
    }
  }
  if (!target) throw new HttpError(403, 'FORBIDDEN', '현재 단계의 결재 권한이 없습니다');
  const stageIds = snapshot.steps.filter(group => group.definition.step_no === stage).map(group => group.id);
  const duplicate = await client.query(
    `SELECT 1 FROM app.approval_action a JOIN app.approval_step_instance s
       ON s.company_id=a.company_id AND s.id=a.step_instance_id
     WHERE a.company_id=$1 AND a.approval_instance_id=$2 AND a.actor_id=$3 AND a.action='APPROVE'
       AND s.definition_step_id=ANY($4::uuid[]) LIMIT 1`, [companyId, instance.id, memberId, stageIds],
  );
  if (duplicate.rows.length) throw new HttpError(409, 'DUPLICATE_APPROVER', '한 사람이 같은 단계에서 중복 결재할 수 없습니다');
  const status = input.action === 'REJECT' ? 'REJECTED' : 'APPROVED';
  const original = target.delegated_from_id ?? target.assignee_id;
  await client.query(
    `UPDATE app.approval_step_instance SET status=$3,completed_at=clock_timestamp(),assignee_id=$4,delegated_from_id=$5
     WHERE company_id=$1 AND id=$2`, [companyId, target.id, status, memberId, original === memberId ? null : original],
  );
  const sigFileId = signature ? signature.id : null;
  const sigSha256 = signature ? signature.sha256 : null;
  const sigDocVersion = signature ? snapshot.source.version : null;
  const action = await client.query<{ id: string }>(
    `INSERT INTO app.approval_action
     (company_id,branch_id,approval_instance_id,step_instance_id,actor_id,action,channel,comment,
      signature_file_id,signature_sha256,signed_document_version)
     VALUES ($1,$2,$3,$4,$5,$6,'API',$7,$8,$9,$10) RETURNING id`,
    [
      companyId,
      source.branch_id,
      instance.id,
      target.id,
      memberId,
      input.action,
      input.comment ?? null,
      sigFileId,
      sigSha256,
      sigDocVersion,
    ],
  );
  if (input.action === 'REJECT') {
    await client.query(
      `UPDATE app.approval_step_instance SET status='SKIPPED',completed_at=clock_timestamp()
       WHERE company_id=$1 AND approval_instance_id=$2 AND status IN ('ACTIVE','WAITING')`, [companyId, instance.id],
    );
    return updateInstance(ctx, instance, 'REJECTED');
  }
  target.status = 'APPROVED';
  let complete = true;
  for (const group of snapshot.steps.filter(group => group.definition.step_no === stage)) {
    const members = steps.filter(step => step.definition_step_id === group.id);
    const approved = members.filter(step => step.status === 'APPROVED').length;
    const required = requiredVotes(group);
    if (approved < required) { complete = false; continue; }
    if (group.definition.completion_rule !== 'ALL') {
      await client.query(
        `UPDATE app.approval_step_instance SET status='SKIPPED',completed_at=clock_timestamp()
         WHERE company_id=$1 AND approval_instance_id=$2 AND definition_step_id=$3 AND status='ACTIVE'`,
        [companyId, instance.id, group.id],
      );
    }
  }
  if (!complete) return updateInstance(ctx, instance, 'IN_PROGRESS');
  const next = Math.min(...snapshot.steps.filter(group => group.definition.step_no > stage).map(group => group.definition.step_no));
  if (Number.isFinite(next)) {
    const nextIds = snapshot.steps.filter(group => group.definition.step_no === next).map(group => group.id);
    await client.query(
      `UPDATE app.approval_step_instance SET status='ACTIVE',activated_at=clock_timestamp()
       WHERE company_id=$1 AND approval_instance_id=$2 AND definition_step_id=ANY($3::uuid[]) AND status='WAITING'`,
      [companyId, instance.id, nextIds],
    );
    return updateInstance(ctx, instance, 'IN_PROGRESS');
  }
  const res = await updateInstance(ctx, instance, 'APPROVED');
  await completeApproval(ctx, { ...instance, status: 'APPROVED' }, source, action.rows[0].id);
  return res;
}
