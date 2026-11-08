import type { PoolClient } from 'pg';
import { HttpError } from '../http/errors';
import { toKstDateString } from '@/lib/kst';
import type { CreateRfqInput, CreateQuoteInput } from './types';

export async function createRfq(
  client: PoolClient,
  companyId: string,
  memberId: string,
  input: CreateRfqInput
): Promise<{ id: string; document_no: string; status: string }> {
  if (input.requisition_id) {
    const prRes = await client.query<{ id: string; status: string }>(
      `SELECT id, status FROM app.purchase_requisition
       WHERE company_id = $1 AND id = $2
       FOR UPDATE`,
      [companyId, input.requisition_id]
    );
    if (prRes.rows.length === 0) {
      throw new HttpError(404, 'REQUISITION_NOT_FOUND', '구매요청을 찾을 수 없습니다');
    }
    if (!['SUBMITTED', 'APPROVED'].includes(prRes.rows[0].status)) {
      throw new HttpError(
        400,
        'INVALID_REQUISITION_STATUS',
        '제출 또는 승인된 구매요청만 RFQ 생성이 가능합니다'
      );
    }
  }

  const today = toKstDateString(new Date());
  const docNoRes = await client.query<{ doc_no: string }>(
    `SELECT app.next_document_no('RFQ', null, $1::date) AS doc_no`,
    [today]
  );
  const documentNo = docNoRes.rows[0].doc_no;

  const rfqRes = await client.query<{ id: string; document_no: string; status: string }>(
    `INSERT INTO app.request_for_quote
      (company_id, document_no, requisition_id, closes_at, status, created_by, updated_by)
     VALUES ($1, $2, $3, $4, 'OPEN', $5, $5)
     RETURNING id, document_no, status`,
    [
      companyId,
      documentNo,
      input.requisition_id || null,
      input.closes_at ? new Date(input.closes_at) : null,
      memberId,
    ]
  );

  return rfqRes.rows[0];
}

export async function createQuote(
  client: PoolClient,
  companyId: string,
  memberId: string,
  rfqId: string,
  input: CreateQuoteInput
): Promise<{ id: string; rfq_id: string; supplier_id: string; status: string }> {
  const rfqRes = await client.query<{ id: string; status: string; closes_at: string | null }>(
    `SELECT id, status, closes_at FROM app.request_for_quote
     WHERE company_id = $1 AND id = $2
     FOR UPDATE`,
    [companyId, rfqId]
  );

  if (rfqRes.rows.length === 0) {
    throw new HttpError(404, 'RFQ_NOT_FOUND', '해당 RFQ를 찾을 수 없습니다');
  }

  const rfq = rfqRes.rows[0];
  if (['CANCELLED', 'CLOSED'].includes(rfq.status)) {
    throw new HttpError(400, 'RFQ_CLOSED', '마감되거나 취소된 RFQ에는 견적을 제출할 수 없습니다');
  }

  if (rfq.closes_at && new Date(rfq.closes_at) < new Date()) {
    throw new HttpError(400, 'RFQ_EXPIRED', '마감 시한이 지난 RFQ입니다');
  }

  const partyRes = await client.query<{ id: string }>(
    `SELECT id FROM app.party WHERE company_id = $1 AND id = $2 AND status = 'ACTIVE'`,
    [companyId, input.supplier_id]
  );

  if (partyRes.rows.length === 0) {
    throw new HttpError(404, 'SUPPLIER_NOT_FOUND', '유효한 활성 공급사를 찾을 수 없습니다');
  }

  const quoteDate = input.quoted_at ? new Date(input.quoted_at) : new Date();
  const quoteRes = await client.query<{ id: string; rfq_id: string; supplier_id: string; status: string }>(
    `INSERT INTO app.supplier_quote
      (company_id, rfq_id, supplier_id, currency_code, quoted_at, status, created_by, updated_by)
     VALUES ($1, $2, $3, $4, $5, 'RECEIVED', $6, $6)
     RETURNING id, rfq_id, supplier_id, status`,
    [companyId, rfqId, input.supplier_id, input.currency_code || 'KRW', quoteDate, memberId]
  );

  return quoteRes.rows[0];
}
