import { isDeepStrictEqual } from 'node:util';
import { z } from 'zod';
import type { RouteContext } from '../../http/types';
import { HttpError } from '../../http/errors';
import type { DefinitionStepRow, SubmitApprovalInput } from './types';
import type { Actor, Source } from './documentAccess';
import { Conditions, DefinitionStepSchema, FormSchema, Money, Uuid, Version } from './schema';
import { definitionConfig, resolveApprovers } from './helpers';
import { validateForm } from './form';
import { requireSignatureFile, type SignatureFileResult } from './signature';

const SnapshotSource = z.object({
  document_type: z.string(), id: Uuid, version: Version, branch_id: Uuid.nullable(), owner_id: Uuid.nullable(),
  amount_krw: Money, currency_code: z.literal('KRW'),
  lines: z.array(z.object({ id: Uuid, row_version: Version }).strict()).min(1),
  attachments: z.array(z.object({ id: Uuid, row_version: Version, link_id: Uuid, link_version: Version }).strict()),
}).strict();
const SnapshotStep = z.object({
  id: Uuid, definition: DefinitionStepSchema,
  assignee_ids: z.array(Uuid).min(1).max(100).refine(ids => new Set(ids).size === ids.length),
}).strict();
const SnapshotSchema = z.object({
  schema_version: z.literal(1), definition_id: Uuid, definition_version: Version,
  condition: Conditions, form: FormSchema, form_data: z.record(z.string(), z.unknown()),
  source: SnapshotSource, steps: z.array(SnapshotStep).min(1).max(50),
  submitted_by: Uuid, submitted_at: z.iso.datetime({ offset: true }),
}).strict();
export type ApprovalSnapshot = z.infer<typeof SnapshotSchema>;

export async function createSnapshot(ctx: RouteContext<SubmitApprovalInput>, source: Source, actor: Actor,
  definition: { id: string; version_no: number; condition_snapshot: unknown }): Promise<{ snapshot: ApprovalSnapshot; signature?: SignatureFileResult }> {
  const config = definitionConfig(definition.condition_snapshot);
  const files = source.attachments.map(file => file.id);
  const supplied = ctx.input.attachment_ids;
  if (supplied && !isDeepStrictEqual([...supplied].sort(), [...new Set(files)].sort())) {
    throw new HttpError(409, 'SOURCE_ATTACHMENTS_MISMATCH', '원문에 연결된 첨부를 다시 확인해 주세요');
  }
  if (config.form.signature_required && !ctx.input.signature_file_id) {
    throw new HttpError(400, 'SIGNATURE_REQUIRED', '서명이 필수인 결재 양식입니다');
  }
  const signature = ctx.input.signature_file_id
    ? await requireSignatureFile(ctx, ctx.input.signature_file_id)
    : undefined;
  const formData = validateForm(config.form, ctx.input.form_data ?? {}, files);
  const rows = await ctx.client.query<DefinitionStepRow>(
    `SELECT id,step_no,parallel_group,completion_rule,quorum_count,approver_rule,allow_counter_approval
     FROM app.approval_definition_step WHERE company_id=$1 AND definition_id=$2 AND cancelled_at IS NULL
     ORDER BY step_no,id FOR SHARE`, [ctx.companyId, definition.id],
  );
  if (!rows.rows.length || rows.rows.length > 50) throw new HttpError(409, 'NO_STEPS_DEFINED', '결재 단계를 등록해 주세요');
  const steps: ApprovalSnapshot['steps'] = [];
  const stageActors = new Set<string>();
  for (const row of rows.rows) {
    const { id, ...raw } = row;
    const parsed = DefinitionStepSchema.safeParse(raw);
    if (!parsed.success) throw new HttpError(409, 'APPROVER_RULE_INVALID', '결재 단계 규칙을 확인해 주세요');
    const assignees = await resolveApprovers(ctx.client, ctx.companyId, ctx.memberId, parsed.data.approver_rule, source.branch_id);
    if (parsed.data.completion_rule === 'QUORUM' && parsed.data.quorum_count! > assignees.length) {
      throw new HttpError(409, 'QUORUM_INVALID', '정족수는 결재자 수를 넘을 수 없습니다');
    }
    for (const assignee of assignees) {
      const key = `${row.step_no}:${assignee}`;
      if (stageActors.has(key)) throw new HttpError(409, 'DUPLICATE_APPROVER', '같은 단계의 결재자는 중복될 수 없습니다');
      stageActors.add(key);
    }
    steps.push({ id, definition: parsed.data, assignee_ids: assignees });
  }
  const time = await ctx.client.query<{ at: Date }>('SELECT clock_timestamp() AS at');
  const snapshot: ApprovalSnapshot = {
    schema_version: 1, definition_id: definition.id, definition_version: definition.version_no,
    ...config, form_data: formData, source, steps, submitted_by: actor.id,
    submitted_at: time.rows[0].at.toISOString(),
  };
  return { snapshot, signature };
}

export function readSnapshot(value: unknown): ApprovalSnapshot {
  const parsed = SnapshotSchema.safeParse(value);
  if (!parsed.success) throw new HttpError(409, 'APPROVAL_SNAPSHOT_INVALID', '원문과 양식 버전을 고정한 새 결재로 상신해 주세요');
  const snapshot = parsed.data;
  try {
    validateForm(snapshot.form, snapshot.form_data, snapshot.source.attachments.map(file => file.id));
  } catch (error) {
    if (error instanceof HttpError && error.status === 503) throw error;
    throw new HttpError(409, 'APPROVAL_SNAPSHOT_INVALID', '제출한 양식과 동의 증거를 다시 확인해 주세요');
  }
  const stageActors = snapshot.steps.flatMap(step => step.assignee_ids.map(id => `${step.definition.step_no}:${id}`));
  if (new Set(stageActors).size !== stageActors.length ||
    new Set(snapshot.steps.map(step => step.id)).size !== snapshot.steps.length ||
    snapshot.steps.some(step => step.assignee_ids.includes(snapshot.submitted_by) ||
      (step.definition.completion_rule === 'QUORUM' && step.definition.quorum_count! > step.assignee_ids.length))) {
    throw new HttpError(409, 'APPROVAL_SNAPSHOT_INVALID', '결재자와 정족수 스냅샷을 확인해 주세요');
  }
  return snapshot;
}

export function verifySource(snapshot: ApprovalSnapshot, source: Source) {
  if (!isDeepStrictEqual(snapshot.source, source)) {
    throw new HttpError(409, 'APPROVAL_SOURCE_CHANGED', '원문과 첨부가 변경되었습니다. 새 버전으로 상신해 주세요');
  }
}
