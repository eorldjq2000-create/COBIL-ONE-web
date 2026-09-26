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

export const PAID_VALID_MONTHS = 60;
export const BONUS_VALID_MONTHS = 12;
export const REFUND_FULL_DAYS = 7;
export const REFUND_RATE_NUM = BigInt(9);
export const REFUND_RATE_DEN = BigInt(10);
export const EXPIRY_NOTICE_DAYS = 30;
export const DEFAULT_SIGNUP_TOKENS = 10000;

export type TokenErrorCode = 'INSUFFICIENT_TOKENS' | 'COMPANY_NOT_FOUND' | 'INVALID_AMOUNT' | 'INVALID_STATE';

export class TokenError extends Error {
  readonly code: TokenErrorCode;
  constructor(code: TokenErrorCode, message?: string) {
    super(message ? `${code}: ${message}` : code);
    this.name = 'TokenError';
    this.code = code;
  }
}

function toDate(d: any): Date | null {
  if (!d) return null;
  if (d instanceof Date) return d;
  if (d.toDate) return d.toDate();
  return new Date(d);
}

export function expiresAtFor(kind: TokenLotKind, from: Date): Date {
  return kstEndOfDayAfter(from, { months: kind === 'PAID' ? PAID_VALID_MONTHS : BONUS_VALID_MONTHS });
}

export function planConsumption(
  lots: TokenLot[],
  amount: number
): { allocations: TokenAllocation[]; after: Map<string, number> } {
  if (!Number.isInteger(amount) || amount <= 0) {
    throw new TokenError('INVALID_AMOUNT', 'Amount must be a positive integer');
  }

  const activeLots = lots.filter((l) => l.status === 'ACTIVE' && l.remaining > 0);
  activeLots.sort((a, b) => {
    if (a.kind !== b.kind) return a.kind === 'BONUS' ? -1 : 1;
    const aExp = a.expires_at ? toDate(a.expires_at)!.getTime() : Infinity;
    const bExp = b.expires_at ? toDate(b.expires_at)!.getTime() : Infinity;
    if (aExp !== bExp) return aExp - bExp;
    const aPurch = toDate(a.purchased_at)?.getTime() ?? 0;
    const bPurch = toDate(b.purchased_at)?.getTime() ?? 0;
    if (aPurch !== bPurch) return aPurch - bPurch;
    return a.id.localeCompare(b.id);
  });

  let needed = amount;
  const allocations: TokenAllocation[] = [];
  const after = new Map<string, number>();

  for (const lot of activeLots) {
    if (needed <= 0) break;
    const take = Math.min(lot.remaining, needed);
    allocations.push({ lot_id: lot.id, kind: lot.kind, amount: take });
    after.set(lot.id, lot.remaining - take);
    needed -= take;
  }

  if (needed > 0) throw new TokenError('INSUFFICIENT_TOKENS', 'Insufficient token balance');
  return { allocations, after };
}

export interface RestoreLotUpdate {
  lot_id: string;
  remaining: number;
  status: TokenLotStatus;
  restored_amount: number;
}

export interface RestorePlan {
  lotUpdates: RestoreLotUpdate[];
  fallbackBonusAmount: number;
}

export function planRestore(allocations: TokenAllocation[], lotsById: Map<string, TokenLot>, now: Date): RestorePlan {
  const lotRemainingMap = new Map<string, { lot: TokenLot; restored: number }>();
  let fallbackBonusAmount = 0;

  for (const alloc of allocations) {
    const lot = lotsById.get(alloc.lot_id);
    const expDate = lot?.expires_at ? toDate(lot.expires_at) : null;
    const isAlive = lot && (lot.status === 'ACTIVE' || lot.status === 'DEPLETED');
    const notExpired = !expDate || expDate.getTime() > now.getTime();

    if (lot && isAlive && notExpired) {
      const current = lotRemainingMap.get(lot.id) || { lot, restored: 0 };
      const currentRemaining = lot.remaining + current.restored;
      const room = Math.max(0, lot.granted - currentRemaining);
      const toLot = Math.min(alloc.amount, room);
      current.restored += toLot;
      lotRemainingMap.set(lot.id, current);
      fallbackBonusAmount += alloc.amount - toLot;
    } else {
      fallbackBonusAmount += alloc.amount;
    }
  }

  const lotUpdates: RestoreLotUpdate[] = [];
  for (const [lotId, { lot, restored }] of lotRemainingMap.entries()) {
    if (restored > 0) {
      lotUpdates.push({ lot_id: lotId, remaining: lot.remaining + restored, status: 'ACTIVE', restored_amount: restored });
    }
  }
  return { lotUpdates, fallbackBonusAmount };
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

export function quoteRefundOrThrow(lot: TokenLot, now: Date): { rule: RefundRule; won: number } {
  const quote = quoteRefund(lot, now);
  if (!quote.eligible) throw new TokenError('INVALID_STATE', quote.code);
  return { rule: quote.rule, won: quote.won };
}
