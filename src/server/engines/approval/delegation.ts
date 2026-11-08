import { z } from 'zod';
import type { PoolClient } from 'pg';
import { HttpError } from '../../http/errors';
import { DocumentType, Uuid } from './schema';
import { loadActor, requirePermission } from './documentAccess';
import type { ApprovalSnapshot } from './snapshot';

const Filter = z.object({ document_type: DocumentType.optional(), document_id: Uuid.optional(), branch_id: Uuid.optional() }).strict();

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
  let matches = false;
  for (const row of rows.rows) {
    const filter = Filter.safeParse(row.resource_filter);
    if (!filter.success) throw new HttpError(409, 'DELEGATION_FILTER_INVALID', '위임 범위를 다시 등록해 주세요');
    if ((!filter.data.document_type || filter.data.document_type === source.document_type) &&
      (!filter.data.document_id || filter.data.document_id === source.id) &&
      (!filter.data.branch_id || filter.data.branch_id === source.branch_id)) matches = true;
  }
  if (!matches) return false;
  const chain = await client.query<{ delegate_id: string }>(
    `SELECT delegate_id FROM app.approval_delegation WHERE company_id=$1 AND delegator_id=$2
     AND branch_id IS NOT DISTINCT FROM $3::uuid AND status='ACTIVE' AND cancelled_at IS NULL
     AND starts_at<=clock_timestamp() AND ends_at>clock_timestamp() ORDER BY id FOR SHARE`,
    [companyId, actorId, source.branch_id],
  );
  if (chain.rows.length) throw new HttpError(409, 'DELEGATION_CHAIN_BLOCKED', '순환 또는 재위임을 해소해 주세요');
  const original = await loadActor(client, companyId, originalId, source.branch_id);
  requirePermission(original, companyId, source.branch_id, 'approve', 'approval_instance');
  return true;
}
