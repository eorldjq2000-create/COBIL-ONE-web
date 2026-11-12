import type { PoolClient } from 'pg';
import { HttpError } from '../http/errors';
import { toKstDateString } from '@/lib/kst';
import { requireLink } from '../modules/hasModules';
import type { RequisitionFromShortageInput } from './types';

export async function createRequisitionFromShortage(
  client: PoolClient,
  companyId: string,
  memberId: string,
  input: RequisitionFromShortageInput
): Promise<{ id: string; document_no: string; line_count: number; status: string }> {
  await requireLink(client, companyId, 'L4');
  if (!input.recommendation_ids || input.recommendation_ids.length === 0) {
    throw new HttpError(400, 'NO_RECOMMENDATIONS', '추천 항목 ID 목록이 비어 있습니다');
  }

  // 1. Lock and fetch recommendation items
  const recRes = await client.query<{
    id: string;
    item_id: string;
    recommended_quantity: string;
    requirement_date: string;
    status: string;
  }>(
    `SELECT id, item_id, recommended_quantity, requirement_date, status
     FROM app.purchase_recommendation_queue
     WHERE company_id = $1 AND id = ANY($2::uuid[])
     FOR UPDATE`,
    [companyId, input.recommendation_ids]
  );

  if (recRes.rows.length !== input.recommendation_ids.length) {
    throw new HttpError(404, 'RECOMMENDATION_NOT_FOUND', '일부 추천 항목을 찾을 수 없습니다');
  }

  for (const rec of recRes.rows) {
    if (rec.status !== 'PENDING') {
      throw new HttpError(409, 'ALREADY_PROCESSED', `이미 처리된 추천 항목입니다: ${rec.id}`);
    }
  }

  // 2. Prepare doc_no
  const reqDate = input.request_date || toKstDateString(new Date());
  const docNoRes = await client.query<{ doc_no: string }>(
    `SELECT app.next_document_no('PR', null, $1::date) AS doc_no`,
    [reqDate]
  );
  const documentNo = docNoRes.rows[0].doc_no;

  // 3. Create purchase requisition header
  const prRes = await client.query<{ id: string; document_no: string; status: string }>(
    `INSERT INTO app.purchase_requisition
      (company_id, document_no, request_date, title, reason, department_id, status, row_version, created_by, updated_by)
     VALUES ($1, $2, $3::date, $4, $5, $6, 'DRAFT', 1, $7, $7)
     RETURNING id, document_no, status`,
    [
      companyId,
      documentNo,
      reqDate,
      input.title || null,
      input.reason || null,
      input.department_id || null,
      memberId,
    ]
  );
  const pr = prRes.rows[0];

  // 4. Create lines
  for (let i = 0; i < recRes.rows.length; i++) {
    const rec = recRes.rows[i];
    await client.query(
      `INSERT INTO app.purchase_requisition_line
        (company_id, requisition_id, line_no, item_id, quantity, required_on, row_version, created_by, updated_by)
       VALUES ($1, $2, $3, $4, $5, $6::date, 1, $7, $7)`,
      [
        companyId,
        pr.id,
        i + 1,
        rec.item_id,
        rec.recommended_quantity,
        rec.requirement_date,
        memberId,
      ]
    );
  }

  // 5. Update recommendation queue status
  await client.query(
    `UPDATE app.purchase_recommendation_queue
     SET status = 'APPROVED', updated_at = clock_timestamp(), updated_by = $3
     WHERE company_id = $1 AND id = ANY($2::uuid[])`,
    [companyId, input.recommendation_ids, memberId]
  );

  return {
    id: pr.id,
    document_no: pr.document_no,
    line_count: recRes.rows.length,
    status: pr.status,
  };
}
