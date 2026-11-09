import type { PoolClient } from 'pg';
import { HttpError } from '../http/errors';

export async function processApprovedOrder(
  client: PoolClient,
  companyId: string,
  memberId: string,
  orderId: string,
  approvalInstanceId: string
): Promise<{ id: string; status: string; document_no: string }> {
  // 1. Verify approval instance
  const instRes = await client.query<{
    id: string;
    document_type: string;
    document_id: string;
    status: string;
  }>(
    `SELECT id, document_type, document_id, status
     FROM app.approval_instance
     WHERE company_id = $1 AND id = $2
     FOR UPDATE`,
    [companyId, approvalInstanceId]
  );

  if (instRes.rows.length === 0) {
    throw new HttpError(404, 'APPROVAL_INSTANCE_NOT_FOUND', '결재 인스턴스를 찾을 수 없습니다');
  }

  const inst = instRes.rows[0];
  if (inst.status !== 'APPROVED') {
    throw new HttpError(400, 'APPROVAL_NOT_GRANTED', '최종 승인되지 않은 결재입니다');
  }

  if ((inst.document_type !== 'PO' && inst.document_type !== 'PURCHASE_ORDER') || inst.document_id !== orderId) {
    throw new HttpError(400, 'DOCUMENT_MISMATCH', '결재 대상 문서 정보가 일치하지 않습니다');
  }

  // 2. Lock and verify purchase order
  const poRes = await client.query<{
    id: string;
    document_no: string;
    supplier_id: string;
    status: string;
  }>(
    `SELECT id, document_no, supplier_id, status
     FROM app.purchase_order
     WHERE company_id = $1 AND id = $2
     FOR UPDATE`,
    [companyId, orderId]
  );

  if (poRes.rows.length === 0) {
    throw new HttpError(404, 'ORDER_NOT_FOUND', '해당 발주를 찾을 수 없습니다');
  }

  const order = poRes.rows[0];
  if (order.status !== 'DRAFT') {
    throw new HttpError(400, 'INVALID_STATUS', 'DRAFT 상태의 발주만 발행(ISSUED)으로 전환할 수 있습니다');
  }

  // Re-verify supplier
  const supplierRes = await client.query<{ id: string }>(
    `SELECT id FROM app.party WHERE company_id = $1 AND id = $2 AND status = 'ACTIVE'`,
    [companyId, order.supplier_id]
  );

  if (supplierRes.rows.length === 0) {
    throw new HttpError(400, 'INACTIVE_SUPPLIER', '공급사가 비활성화 상태입니다');
  }

  // 3. Issue purchase order
  const updatedRes = await client.query<{
    id: string;
    document_no: string;
    status: string;
  }>(
    `UPDATE app.purchase_order
     SET status = 'ISSUED', row_version = row_version + 1, updated_at = clock_timestamp(), updated_by = $3
     WHERE company_id = $1 AND id = $2
     RETURNING id, document_no, status`,
    [companyId, orderId, memberId]
  );

  return updatedRes.rows[0];
}
