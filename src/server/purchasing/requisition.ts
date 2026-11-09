import type { PoolClient } from 'pg';
import { HttpError } from '../http/errors';
import type { RequisitionSubmitInput } from './types';

export async function submitRequisition(
  client: PoolClient,
  companyId: string,
  memberId: string,
  prId: string,
  input: RequisitionSubmitInput
): Promise<{ id: string; document_no: string; status: string; row_version: number }> {
  // 1. Lock and retrieve purchase requisition
  const prRes = await client.query<{
    id: string;
    document_no: string;
    status: string;
    row_version: number;
  }>(
    `SELECT id, document_no, status, row_version
     FROM app.purchase_requisition
     WHERE company_id = $1 AND id = $2
     FOR UPDATE`,
    [companyId, prId]
  );

  if (prRes.rows.length === 0) {
    throw new HttpError(404, 'REQUISITION_NOT_FOUND', '해당 구매요청을 찾을 수 없습니다');
  }

  const pr = prRes.rows[0];

  if (pr.status !== 'DRAFT') {
    throw new HttpError(400, 'INVALID_STATUS', 'DRAFT 상태의 구매요청만 제출할 수 있습니다');
  }

  if (Number(pr.row_version) !== Number(input.row_version)) {
    throw new HttpError(409, 'VERSION_CONFLICT', '동시 수정 충돌이 발생했습니다');
  }

  // 2. Check line count
  const lineCountRes = await client.query<{ cnt: number }>(
    `SELECT count(*)::int AS cnt
     FROM app.purchase_requisition_line
     WHERE company_id = $1 AND requisition_id = $2`,
    [companyId, prId]
  );

  if (Number(lineCountRes.rows[0]?.cnt || 0) === 0) {
    throw new HttpError(400, 'NO_LINES', '최소 1개 이상의 요청 행이 필요합니다');
  }

  // 3. Update status to SUBMITTED
  const updatedRes = await client.query<{
    id: string;
    document_no: string;
    status: string;
    row_version: number;
  }>(
    `UPDATE app.purchase_requisition
     SET status = 'SUBMITTED', row_version = row_version + 1, updated_at = clock_timestamp(), updated_by = $3
     WHERE company_id = $1 AND id = $2
     RETURNING id, document_no, status, row_version`,
    [companyId, prId, memberId]
  );

  const updated = updatedRes.rows[0];

  return {
    id: updated.id,
    document_no: updated.document_no,
    status: updated.status,
    row_version: Number(updated.row_version),
  };
}
