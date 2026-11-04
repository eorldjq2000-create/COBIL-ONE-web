import { FieldValue } from 'firebase-admin/firestore';
import { kstEndOfDayAfter } from '@/lib/kst';

export type TokenLotKind = 'PAID' | 'BONUS';
export type TokenLotSource = 'PURCHASE' | 'ADMIN_GRANT' | 'SIGNUP' | 'MIGRATION' | 'CONTRACT' | 'RESTORE';
export type TokenLotStatus = 'ACTIVE' | 'DEPLETED' | 'REFUND_PENDING' | 'REFUNDED' | 'EXPIRED';

export interface TokenLot {
  id: string;
  kind: TokenLotKind;
  source: TokenLotSource;
  granted: number;
  remaining: number;
  paid_won: number | null;
  unit_price_won?: number | null;
  purchased_at: Date | { toDate: () => Date };
  expires_at: Date | { toDate: () => Date } | null;
  payment_id: string | null;
  status: TokenLotStatus;
  notice_sent_at?: Date | { toDate: () => Date } | null;
  expired_tokens?: number;
  expired_at?: Date | { toDate: () => Date } | null;
  refund_request_id?: string;
  refunded_tokens?: number;
  refund_won?: number;
  refunded_at?: Date | { toDate: () => Date } | null;
  grant_reason?: string;
  granted_by?: string;
  idempotency_key?: string;
  migration?: { raw_balance: number | null; note: string };
  created_at?: Date | { toDate: () => Date };
  updated_at?: Date | { toDate: () => Date };
}

export interface TokenAllocation {
  lot_id: string;
  kind: TokenLotKind;
  amount: number;
}

export interface GrantTokenLotParams {
  id: string;
  kind: TokenLotKind;
  source: TokenLotSource;
  granted: number;
  paid_won: number | null;
  purchased_at: Date | { toDate: () => Date };
  expires_at: Date | { toDate: () => Date } | null;
  payment_id: string | null;
  grant_reason?: string;
  granted_by?: string;
  idempotency_key?: string;
}

export interface GrantLedgerParams {
  id?: string;
  type: string;
  description: string;
  uid?: string | null;
  idempotency_key?: string;
  ref?: { type: string; id: string };
}

export const PAID_VALID_MONTHS = 60;
export const BONUS_VALID_MONTHS = 12;
export const REFUND_FULL_DAYS = 7;
export const REFUND_RATE_NUM = BigInt(9);
export const REFUND_RATE_DEN = BigInt(10);
export const EXPIRY_NOTICE_DAYS = 30;
export const DEFAULT_SIGNUP_TOKENS = 10000;
export const TOKEN_LIABILITY_ALERT_WON = 2_000_000_000;

function toDate(d: any): Date | null {
  if (!d) return null;
  if (d instanceof Date) return d;
  if (typeof d.toDate === 'function') return d.toDate();
  return new Date(d);
}

export function expiresAtFor(kind: TokenLotKind, from: Date): Date {
  return kstEndOfDayAfter(from, { months: kind === 'PAID' ? PAID_VALID_MONTHS : BONUS_VALID_MONTHS });
}

export type RefundRule = 'FULL_7D' | 'PARTIAL_90';
export type RefundQuoteErrorCode = 'NOT_REFUNDABLE_BONUS' | 'NO_PAYMENT' | 'INVALID_STATE' | 'NOTHING_TO_REFUND' | 'EXPIRED';

export type RefundQuote =
  | { eligible: true; rule: RefundRule; won: number; code?: undefined }
  | { eligible: false; code: RefundQuoteErrorCode; rule?: undefined; won?: undefined };

export function quoteRefund(lot: TokenLot, now: Date): RefundQuote {
  if (lot.kind !== 'PAID') return { eligible: false, code: 'NOT_REFUNDABLE_BONUS' };
  if (!lot.payment_id || lot.paid_won === null || lot.paid_won === undefined) return { eligible: false, code: 'NO_PAYMENT' };
  if (lot.status !== 'ACTIVE' && lot.status !== 'DEPLETED') return { eligible: false, code: 'INVALID_STATE' };
  if (lot.remaining === 0) return { eligible: false, code: 'NOTHING_TO_REFUND' };
  const expDate = toDate(lot.expires_at);
  if (expDate && expDate.getTime() <= now.getTime()) return { eligible: false, code: 'EXPIRED' };

  const purchDate = toDate(lot.purchased_at) || now;
  const deadline7d = kstEndOfDayAfter(purchDate, { days: REFUND_FULL_DAYS });
  if (now.getTime() <= deadline7d.getTime() && lot.remaining === lot.granted) {
    if (lot.paid_won <= 0) return { eligible: false, code: 'NOTHING_TO_REFUND' };
    return { eligible: true, rule: 'FULL_7D', won: lot.paid_won };
  }

  const wonBig = (BigInt(lot.remaining) * BigInt(lot.paid_won) * REFUND_RATE_NUM) / (BigInt(lot.granted) * REFUND_RATE_DEN);
  const won = Number(wonBig);
  if (won <= 0) return { eligible: false, code: 'NOTHING_TO_REFUND' };
  return { eligible: true, rule: 'PARTIAL_90', won };
}

export async function readActiveLots(t: FirebaseFirestore.Transaction, companyRef: FirebaseFirestore.DocumentReference): Promise<TokenLot[]> {
  const lotsQuery = companyRef.collection('TokenLots').where('status', '==', 'ACTIVE');
  const lotsSnap = await t.get(lotsQuery);
  return lotsSnap.docs.map((doc) => ({ id: doc.id, ...(doc.data() as any) }));
}

export function writeLotGrant(
  t: FirebaseFirestore.Transaction,
  companyRef: FirebaseFirestore.DocumentReference,
  state: { migrated: boolean; balance: number; activeLotsRemainingSum?: number },
  lot: GrantTokenLotParams,
  ledger: GrantLedgerParams
): { lotId: string; ledgerId: string; balanceAfter: number } {
  const ledgerRef = ledger.id ? companyRef.collection('CoinTransactions').doc(ledger.id) : companyRef.collection('CoinTransactions').doc();

  if (!state.migrated) {
    const balanceAfter = state.balance + lot.granted;
    t.update(companyRef, { ai_token_balance: balanceAfter });
    t.set(ledgerRef, {
      type: ledger.type,
      amount: lot.granted,
      status: 'COMPLETED',
      description: ledger.description,
      uid: ledger.uid ?? null,
      allocations: [],
      balance_after: balanceAfter,
      legacy: true,
      created_at: FieldValue.serverTimestamp(),
      ...(ledger.idempotency_key ? { idempotency_key: ledger.idempotency_key } : {}),
      ...(ledger.ref ? { ref: ledger.ref } : {}),
    });
    return { lotId: '', ledgerId: ledgerRef.id, balanceAfter };
  }

  const lotRef = companyRef.collection('TokenLots').doc(lot.id);
  const unitPrice = lot.paid_won && lot.granted ? lot.paid_won / lot.granted : null;
  t.set(lotRef, {
    kind: lot.kind,
    source: lot.source,
    granted: lot.granted,
    remaining: lot.granted,
    paid_won: lot.paid_won ?? null,
    unit_price_won: unitPrice,
    purchased_at: lot.purchased_at,
    expires_at: lot.expires_at ?? null,
    payment_id: lot.payment_id ?? null,
    status: 'ACTIVE',
    notice_sent_at: null,
    created_at: FieldValue.serverTimestamp(),
    updated_at: FieldValue.serverTimestamp(),
    ...(lot.grant_reason ? { grant_reason: lot.grant_reason } : {}),
    ...(lot.granted_by ? { granted_by: lot.granted_by } : {}),
    ...(lot.idempotency_key ? { idempotency_key: lot.idempotency_key } : {}),
  });

  const activeBase = state.activeLotsRemainingSum !== undefined ? state.activeLotsRemainingSum : state.balance;
  const balanceAfter = activeBase + lot.granted;
  t.update(companyRef, { ai_token_balance: balanceAfter });

  t.set(ledgerRef, {
    type: ledger.type,
    amount: lot.granted,
    status: 'COMPLETED',
    description: ledger.description,
    uid: ledger.uid ?? null,
    allocations: [{ lot_id: lot.id, kind: lot.kind, amount: lot.granted }],
    balance_after: balanceAfter,
    created_at: FieldValue.serverTimestamp(),
    ...(ledger.idempotency_key ? { idempotency_key: ledger.idempotency_key } : {}),
    ...(ledger.ref ? { ref: ledger.ref } : {}),
  });

  return { lotId: lot.id, ledgerId: ledgerRef.id, balanceAfter };
}
