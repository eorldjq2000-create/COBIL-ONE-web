import crypto from 'node:crypto';
import { PoolClient } from 'pg';
import { HttpError } from '../http/errors';
import { todayKst } from '../time/kstDate';
import { nextDocumentNo } from '../db/documentNo';

export interface SalesJournalParams {
  client: PoolClient;
  companyId: string;
  branchId?: string | null;
  user_id: string;
  shipmentId: string;
  shipmentDocNo: string;
  partyId: string;
  supplyAmount: number;
  taxAmount: number;
  totalAmount: number;
  idempotencyKey?: string | null;
}

export async function createSalesJournalEntry(params: SalesJournalParams) {
  const {
    client,
    companyId,
    branchId,
    user_id,
    shipmentId,
    shipmentDocNo,
    partyId,
    supplyAmount,
    taxAmount,
    totalAmount,
    idempotencyKey,
  } = params;

  // 계정과목 조회
  const accountsRes = await client.query(
    `SELECT id, code, account_type FROM app.account
     WHERE company_id = $1 AND cancelled_at IS NULL`,
    [companyId]
  );
  const arAcc = accountsRes.rows.find((a) => a.code === '108' || a.account_type === 'ASSET');
  const revAcc = accountsRes.rows.find((a) => a.code === '401' || a.account_type === 'REVENUE');
  const vatAcc = accountsRes.rows.find((a) => a.code === '255' || a.account_type === 'LIABILITY');

  if (!arAcc || !revAcc || !vatAcc) {
    throw new HttpError(500, 'ACCOUNTS_CONFIG_ERROR', '필수 계정과목이 없습니다');
  }

  const journalId = crypto.randomUUID();
  const today = todayKst();
  const journalDocNo = await nextDocumentNo(client, 'JRN', null, today);
  const jKey = `${idempotencyKey || shipmentId}:journal`;

  await client.query(
    `INSERT INTO app.journal_entry (
      id, company_id, branch_id, document_no, posting_date,
      description, status, source_type, source_id, idempotency_key
    ) VALUES ($1, $2, $3, $4, CURRENT_DATE, $5, 'DRAFT', 'SHIPMENT', $6, $7)`,
    [journalId, companyId, branchId, journalDocNo, `매출전표 (출고: ${shipmentDocNo})`, shipmentId, jKey]
  );

  // 분개선 1: 매출채권 (차변)
  await client.query(
    `INSERT INTO app.journal_line (
      id, company_id, branch_id, journal_entry_id, line_no,
      account_id, party_id, base_debit_amount, base_credit_amount, memo
    ) VALUES ($1, $2, $3, $4, 1, $5, $6, $7, 0, '외상매출금')`,
    [crypto.randomUUID(), companyId, branchId, journalId, arAcc.id, partyId, totalAmount]
  );

  // 분개선 2: 상품매출 (대변)
  await client.query(
    `INSERT INTO app.journal_line (
      id, company_id, branch_id, journal_entry_id, line_no,
      account_id, base_debit_amount, base_credit_amount, memo
    ) VALUES ($1, $2, $3, $4, 2, $5, 0, $6, '상품매출')`,
    [crypto.randomUUID(), companyId, branchId, journalId, revAcc.id, supplyAmount]
  );

  // 분개선 3: 부가세예수금 (대변)
  await client.query(
    `INSERT INTO app.journal_line (
      id, company_id, branch_id, journal_entry_id, line_no,
      account_id, base_debit_amount, base_credit_amount, memo
    ) VALUES ($1, $2, $3, $4, 3, $5, 0, $6, '부가세예수금')`,
    [crypto.randomUUID(), companyId, branchId, journalId, vatAcc.id, taxAmount]
  );

  // 전표 POSTED 확정
  await client.query(
    `UPDATE app.journal_entry
     SET status = 'POSTED', posted_at = clock_timestamp(), posted_by = $1
     WHERE id = $2 AND company_id = $3`,
    [user_id, journalId, companyId]
  );

  return {
    id: journalId,
    document_no: journalDocNo,
    status: 'POSTED',
    total_debit: totalAmount,
    total_credit: totalAmount,
  };
}
