import type { PoolClient } from 'pg';
import { HttpError } from '../../http/errors';
import { loadActor, requirePermission, type Actor } from './documentAccess';
import { Conditions, FormSchema, ApproverRuleSchema } from './schema';
import type { ApproverRule } from './types';

export function definitionConfig(value: unknown) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new HttpError(409, 'APPROVAL_DEFINITION_INVALID', '결재선 버전을 다시 등록해 주세요');
  }
  const config = value as Record<string, unknown>;
  const condition = Conditions.safeParse(config.condition);
  const form = FormSchema.safeParse(config.form);
  if (config.schema_version !== 1 || !condition.success || !form.success ||
    Object.keys(config).some(key => !['schema_version', 'condition', 'form'].includes(key))) {
    throw new HttpError(409, 'APPROVAL_DEFINITION_INVALID', '양식이 연결된 결재선 버전을 다시 등록해 주세요');
  }
  return { condition: condition.data, form: form.data };
}

export async function findDefinition(client: PoolClient, companyId: string, documentType: string,
  amountKrw: string, actor: Actor, branchId: string | null) {
  const result = await client.query<{ id: string; version_no: number; condition_snapshot: unknown }>(
    `SELECT id,version_no,condition_snapshot FROM (
       SELECT DISTINCT ON (code) id,version_no,condition_snapshot,status,cancelled_at,document_type
       FROM app.approval_definition WHERE company_id=$1 AND branch_id IS NOT DISTINCT FROM $3::uuid
       ORDER BY code,version_no DESC
     ) latest WHERE document_type=$2 AND status='ACTIVE' AND cancelled_at IS NULL`,
    [companyId, documentType, branchId],
  );
  const matching = result.rows.filter(row => {
    const { condition } = definitionConfig(row.condition_snapshot);
    const amount = BigInt(amountKrw);
    return (condition.amount_gte === undefined || amount >= BigInt(condition.amount_gte)) &&
      (condition.amount_lt === undefined || amount < BigInt(condition.amount_lt)) &&
      (!condition.org_unit_ids || (actor.org_unit_id !== null && condition.org_unit_ids.includes(actor.org_unit_id))) &&
      (!condition.role_codes || condition.role_codes.some(role => actor.role_codes.includes(role)));
  });
  if (!matching.length) throw new HttpError(404, 'DEFINITION_NOT_FOUND', '해당 조건의 결재선 정의가 없습니다');
  if (matching.length !== 1) throw new HttpError(409, 'DEFINITION_AMBIGUOUS', '겹치는 결재선 조건을 정리해 주세요');
  return matching[0];
}

export async function resolveApprovers(client: PoolClient, companyId: string, requesterId: string,
  rule: ApproverRule, branchId: string | null = null): Promise<string[]> {
  if (!ApproverRuleSchema.safeParse(rule).success) {
    throw new HttpError(409, 'APPROVER_RULE_INVALID', '결재자 규칙을 다시 등록해 주세요');
  }
  let ids: string[] = [];
  if (rule.type === 'MEMBER') {
    ids = [rule.member_id];
  } else if (rule.type === 'ROLE') {
    const rows = await client.query<{ id: string }>(
      `SELECT DISTINCT pg.member_id AS id FROM app.permission_grant pg
       JOIN app.role_grade rg ON rg.company_id=pg.company_id AND rg.id=pg.role_grade_id
       WHERE pg.company_id=$1 AND rg.code=$2 AND rg.cancelled_at IS NULL AND pg.cancelled_at IS NULL
         AND pg.valid_from<=clock_timestamp() AND (pg.valid_to IS NULL OR pg.valid_to>clock_timestamp())
         AND (pg.scope_type='COMPANY' OR (pg.scope_type='BRANCH' AND pg.scope_id=$3)) ORDER BY id`,
      [companyId, rule.role_code, branchId],
    );
    ids = rows.rows.map(row => row.id);
  } else {
    const requester = await loadActor(client, companyId, requesterId, branchId);
    let orgId = requester.org_unit_id;
    const seen = new Set<string>();
    for (let level = 0; level <= rule.org_unit_level; level++) {
      if (!orgId || seen.has(orgId)) throw new HttpError(409, 'ORG_RULE_INVALID', '소속 조직과 상위 조직을 확인해 주세요');
      seen.add(orgId);
      const rows = await client.query<{ parent_id: string | null; head_member_id: string | null }>(
        `SELECT parent_id,head_member_id FROM app.org_unit WHERE company_id=$1 AND id=$2
         AND cancelled_at IS NULL AND status='ACTIVE' AND (branch_id IS NULL OR branch_id=$3)`,
        [companyId, orgId, branchId],
      );
      const org = rows.rows[0];
      if (!org) throw new HttpError(409, 'ORG_RULE_INVALID', '활성 조직을 확인해 주세요');
      if (level === rule.org_unit_level) {
        if (!org.head_member_id) throw new HttpError(409, 'ORG_HEAD_NOT_FOUND', '조직장을 지정해 주세요');
        ids = [org.head_member_id];
        break;
      }
      orgId = org.parent_id;
    }
  }
  if (!ids.length || ids.length > 100 || new Set(ids).size !== ids.length || ids.includes(requesterId)) {
    throw new HttpError(409, 'APPROVERS_INVALID', '자기 승인을 제외한 활성 결재자를 지정해 주세요');
  }
  for (const id of ids) {
    const actor = await loadActor(client, companyId, id, branchId);
    requirePermission(actor, companyId, branchId, 'approve', 'approval_instance');
  }
  return ids;
}
