import { z } from 'zod';
import type { PoolClient } from 'pg';
import { HttpError } from '../../http/errors';
import { DocumentType, Uuid } from './schema';
import { loadActor, requirePermission } from './documentAccess';
import type { ApprovalSnapshot } from './snapshot';

const Filter = z.object({ document_type: DocumentType.optional(), document_id: Uuid.optional(), branch_id: Uuid.optional() }).strict();

function matchesSource(value: unknown, source: ApprovalSnapshot['source']) {
  const filter = Filter.safeParse(value);
  if (!filter.success) throw new HttpError(409, 'DELEGATION_FILTER_INVALID', '위임 범위를 다시 등록해 주세요');
  return (!filter.data.document_type || filter.data.document_type === source.document_type) &&
    (!filter.data.document_id || filter.data.document_id === source.id) &&
    (!filter.data.branch_id || filter.data.branch_id === source.branch_id);
}

export async function canRepresent(client: PoolClient, companyId: string, actorId: string,
  originalId: string, allowCounter: boolean, source: ApprovalSnapshot['source']) {
  if (actorId === originalId) return true;
  if (!allowCounter) return false;
  const rows = await client.query<{ resource_filter: unknown }>(
    `SELECT resource_filter FROM app.approval_delegation
     WHERE company_id=$1 AND delegator_id=$2 AND delegate_id=$3 AND status='ACTIVE' AND cancelled_at IS NULL
       AND branch_id IS NOT DISTINCT FROM $4::uuid
       AND starts_at<=clock_timestamp() AND ends_at>clock_timestamp() ORDER BY id FOR SHARE`,
    [companyId, originalId, actorId, source.branch_id],
  );
  if (!rows.rows.some(row => matchesSource(row.resource_filter, source))) return false;
  const chain = await client.query<{ resource_filter: unknown }>(
    `SELECT resource_filter FROM app.approval_delegation WHERE company_id=$1 AND delegator_id=$2
     AND branch_id IS NOT DISTINCT FROM $3::uuid AND status='ACTIVE' AND cancelled_at IS NULL
     AND starts_at<=clock_timestamp() AND ends_at>clock_timestamp() ORDER BY id FOR SHARE`,
    [companyId, actorId, source.branch_id],
  );
  if (chain.rows.some(row => matchesSource(row.resource_filter, source))) {
    throw new HttpError(409, 'DELEGATION_CHAIN_BLOCKED', '순환 또는 재위임을 해소해 주세요');
  }
  const original = await loadActor(client, companyId, originalId, source.branch_id);
  requirePermission(original, companyId, source.branch_id, 'approve', 'approval_instance');
  const delegate = await loadActor(client, companyId, actorId, source.branch_id);
  requirePermission(delegate, companyId, source.branch_id, 'approve', 'approval_instance');
  if (original.rank_no !== null && (delegate.rank_no === null || delegate.rank_no < original.rank_no)) {
    throw new HttpError(403, 'DELEGATION_ROLE_TOO_LOW', '원 결재자 이상의 역할 등급이 필요합니다');
  }
  return true;
}
