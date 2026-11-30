import type { PoolClient } from 'pg';
import { todayKst } from '../time/kstDate';
import { createAutoJournal } from './w4/autoJournal';
import { reject } from './w4/schema';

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
  postingDate?: string;
  memoPrefix?: string;
}

export async function createSalesJournalEntry(params: SalesJournalParams) {
  const { client, companyId, branchId, supplyAmount, taxAmount, totalAmount } = params;
  if ([supplyAmount, taxAmount, totalAmount].some(value => !Number.isSafeInteger(value) || value < 0)
    || totalAmount <= 0 || BigInt(supplyAmount) + BigInt(taxAmount) !== BigInt(totalAmount)) {
    reject('INVALID_SALES_AMOUNT', 400);
  }
  const day = params.postingDate ?? todayKst();
  const accounts = await client.query(`SELECT id,code,account_type,normal_side FROM app.account
    WHERE company_id=$1 AND code IN ('108','401','255') AND status='ACTIVE' AND cancelled_at IS NULL
      AND valid_from<=$2 AND (valid_to IS NULL OR valid_to>=$2)
      AND (branch_id IS NULL OR branch_id=$3) ORDER BY id FOR SHARE`, [companyId, day, branchId ?? null]);
  const select = (code: string, type: string, side: string) => {
    const matches = accounts.rows.filter(row => row.code === code && row.account_type === type && row.normal_side === side);
    if (matches.length !== 1) reject('ACCOUNTS_CONFIG_ERROR');
    return matches[0].id as string;
  };
  const ar = select('108', 'ASSET', 'DEBIT');
  const revenue = select('401', 'REVENUE', 'CREDIT');
  const vat = taxAmount ? select('255', 'LIABILITY', 'CREDIT') : null;
  const actor = await client.query<{ id: string }>('SELECT app.current_actor_id() AS id');
  if (!actor.rows[0]?.id) reject('FORBIDDEN', 403);
  const lines = [{ account_id: ar, party_id: params.partyId,
    base_debit_amount: String(totalAmount), base_credit_amount: '0' }];
  if (supplyAmount) lines.push({ account_id: revenue, party_id: params.partyId,
    base_debit_amount: '0', base_credit_amount: String(supplyAmount) });
  if (vat) lines.push({ account_id: vat, party_id: params.partyId,
    base_debit_amount: '0', base_credit_amount: String(taxAmount) });
  const entry = await createAutoJournal({ client, companyId, branchId,
    memberId: actor.rows[0].id, idempotencyKey: params.idempotencyKey },
  { header: { posting_date: day, description: `${params.memoPrefix ?? ''}매출전표 (출고: ${params.shipmentDocNo})` }, lines },
  { type: 'SHIPMENT', id: params.shipmentId, key: `shipment:${params.shipmentId}:journal` });
  // Preserve the shipment response's numeric totals; inputs are safe integers.
  return { id: entry.id, document_no: entry.document_no, status: entry.status,
    total_debit: totalAmount, total_credit: totalAmount };
}
