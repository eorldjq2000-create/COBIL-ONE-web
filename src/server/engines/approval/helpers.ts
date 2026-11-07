import type { PoolClient, QueryResult } from 'pg';
import { HttpError } from '../../http/errors';
import type { ApproverRule } from './types';

export async function findDefinition(
  client: PoolClient,
  companyId: string,
  documentType: string,
  amountKrw: string
) {
  const res = await client.query<{ id: string; condition_snapshot: Record<string, unknown>; version_no: number }>(
    `SELECT id, condition_snapshot, version_no
     FROM app.approval_definition
     WHERE company_id = $1 AND document_type = $2 AND status = 'ACTIVE'
     ORDER BY version_no DESC`,
    [companyId, documentType]
  );

  const amount = BigInt(amountKrw);
  for (const row of res.rows) {
    const cond = row.condition_snapshot || {};
    if (cond.amount_gte !== undefined && amount < BigInt(String(cond.amount_gte))) {
      continue;
    }
    if (cond.amount_lt !== undefined && amount >= BigInt(String(cond.amount_lt))) {
      continue;
    }
    return row;
  }

  throw new HttpError(404, 'DEFINITION_NOT_FOUND', '해당 조건에 맞는 결재선 정의를 찾을 수 없습니다');
}

export async function resolveApprovers(
  client: PoolClient,
  companyId: string,
  requesterId: string,
  rule: ApproverRule
): Promise<string[]> {
  if (rule.type === 'MEMBER') {
    const member = await client.query<{ id: string }>(
      `SELECT id FROM app.member WHERE company_id = $1 AND id = $2`,
      [companyId, rule.member_id]
    );
    if (!member.rows.length) {
      throw new HttpError(400, 'MEMBER_NOT_FOUND', '해당 회사의 결재자를 찾을 수 없습니다');
    }
    return [member.rows[0].id];
  }

  if (rule.type === 'ROLE') {
    const res = await client.query<{ id: string }>(
      `SELECT DISTINCT m.id
       FROM app.member m
       LEFT JOIN app.permission_grant pg ON pg.member_id = m.id AND pg.company_id = m.company_id AND pg.cancelled_at IS NULL
       LEFT JOIN app.role_grade rg ON rg.id = pg.role_grade_id AND rg.company_id = m.company_id
       WHERE m.company_id = $1 AND m.status = 'ACTIVE' AND (m.role_code = $2 OR rg.code = $2)`,
      [companyId, rule.role_code]
    );
    if (!res.rows.length) {
      throw new HttpError(400, 'ROLE_MEMBERS_NOT_FOUND', `역할(${rule.role_code})에 해당하는 멤버가 없습니다`);
    }
    return res.rows.map((r) => r.id);
  }

  if (rule.type === 'ORG_HEAD') {
    const msRes = await client.query<{ org_unit_id: string | null }>(
      `SELECT org_unit_id FROM app.membership
       WHERE company_id = $1 AND member_id = $2 AND status = 'ACTIVE'
       ORDER BY valid_from DESC LIMIT 1`,
      [companyId, requesterId]
    );
    let curOrgId = msRes.rows[0]?.org_unit_id;
    if (!curOrgId) throw new HttpError(400, 'ORG_NOT_FOUND', '기안자의 소속 조직을 찾을 수 없습니다');

    const levels = Math.max(0, Number(rule.org_unit_level) || 0);
    for (let i = 0; i < levels; i++) {
      const parentRes: QueryResult<{ parent_id: string | null }> = await client.query(
        `SELECT parent_id FROM app.org_unit WHERE company_id = $1 AND id = $2`,
        [companyId, curOrgId]
      );
      if (!parentRes.rows[0]?.parent_id) break;
      curOrgId = parentRes.rows[0].parent_id;
    }

    const orgRes = await client.query<{ head_member_id: string | null }>(
      `SELECT head_member_id FROM app.org_unit WHERE company_id = $1 AND id = $2`,
      [companyId, curOrgId]
    );
    const headId = orgRes.rows[0]?.head_member_id;
    if (!headId) throw new HttpError(400, 'ORG_HEAD_NOT_FOUND', '해당 조직의 장이 지정되지 않았습니다');
    return [headId];
  }

  return [];
}

export async function resolveDelegation(
  client: PoolClient,
  companyId: string,
  approverId: string
): Promise<{ assigneeId: string; delegatedFromId: string | null }> {
  const res = await client.query<{ delegate_id: string }>(
    `SELECT delegate_id FROM app.approval_delegation
     WHERE company_id = $1 AND delegator_id = $2 AND status = 'ACTIVE'
       AND starts_at <= clock_timestamp() AND ends_at >= clock_timestamp()
     ORDER BY starts_at DESC LIMIT 1`,
    [companyId, approverId]
  );
  if (res.rows.length > 0) {
    return { assigneeId: res.rows[0].delegate_id, delegatedFromId: approverId };
  }
  return { assigneeId: approverId, delegatedFromId: null };
}
