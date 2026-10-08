import type { QueryDocumentSnapshot } from 'firebase-admin/firestore';
import type { LedgerSide } from './ledgerQuery';

export interface RawLedgerDoc {
  id: string;
  client_id: string;
  name: string;
  type: string;
  ref_type?: string;
  ref_id?: string;
  account_code?: string;
  amount: number;
  allocated_amount: number;
  occurred_at: string;
  created_at: string;
  memo?: string;
  journal_id?: string | null;
  branch_uid?: unknown;
}

export function parseDoc(d: QueryDocumentSnapshot, side: LedgerSide): RawLedgerDoc | null {
  const data = d.data();
  const rawType = String(data.type || '');
  const validTypes = side === 'AR' ? ['SALE', 'COLLECTION', 'RETURN'] : ['PURCHASE', 'PAYMENT', 'RETURN'];
  if (!validTypes.includes(rawType)) return null;

  const clientId = String(side === 'AR' ? data.client_id || '' : data.supplier_id || data.client_id || '').trim();
  const name = String(side === 'AR' ? data.client_name || '' : data.supplier_name || data.client_name || '').trim();
  const rawAmount = Number(data.amount || 0);

  const abs = Math.abs(Math.round(rawAmount));
  const isCredit = side === 'AR'
    ? (rawType === 'COLLECTION' || rawType === 'RETURN')
    : (rawType === 'PAYMENT' || rawType === 'RETURN');
  const amount = isCredit ? -abs : abs;

  const allocated = Math.max(0, Math.round(Number(data.allocated_amount || 0)));
  const occurredAt = String(data.occurred_at || (data.created_at ? String(data.created_at).slice(0, 10) : ''));
  const created_at = String(data.created_at || '');

  return {
    id: d.id, client_id: clientId, name: name || '기타', type: rawType,
    ref_type: data.ref_type ? String(data.ref_type) : undefined,
    ref_id: data.ref_id ? String(data.ref_id) : undefined,
    account_code: data.account_code ? String(data.account_code) : undefined,
    amount, allocated_amount: allocated, occurred_at: occurredAt, created_at,
    memo: data.memo ? String(data.memo) : undefined,
    journal_id: data.journal_id ? String(data.journal_id) : null,
    branch_uid: data.branch_uid,
  };
}
