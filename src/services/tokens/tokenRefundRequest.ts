import { FieldValue } from 'firebase-admin/firestore';
import { quoteRefund } from '@/lib/tokens/tokenPolicy';
import { readTokenState } from './tokenLedger';
import { logWORMEvent } from '@/lib/audit/wormLogger';

export type RefundStatus = 'REQUESTED' | 'PG_REQUESTED' | 'COMPLETED' | 'REJECTED' | 'CANCELLED';

export class TokenRefundError extends Error {
  constructor(public code: string, public statusCode: number) {
    super(code);
  }
}

export interface RefundRequestInput {
  cc: string; lot_id: string; idempotency_key: string; uid: string; role?: string;
}

export interface RefundRequestResult {
  request_id: string; rule: string; quote_won: number; tokens: number; status: RefundStatus;
}

// SPEC §4 환불 요청 트랜잭션 (읽기: 요청 문서 → 회사·ACTIVE → 대상 묶음)
export async function requestRefund(db: any, input: RefundRequestInput): Promise<RefundRequestResult> {
  const { cc, lot_id, idempotency_key, uid, role } = input;
  if (role && role !== 'master') throw new TokenRefundError('FORBIDDEN', 403);

  const requestId = `${cc}_${lot_id}`;
  const now = new Date();

  const result = await db.runTransaction(async (t: any) => {
    const requestRef = db.collection('TokenRefundRequests').doc(requestId);
    const requestSnap = await t.get(requestRef);

    if (requestSnap.exists) {
      const existing = requestSnap.data();
      const st: RefundStatus = existing.status;
      if (st === 'REQUESTED' || st === 'PG_REQUESTED') {
        return {
          request_id: requestId, rule: existing.rule, quote_won: existing.quote_won,
          tokens: existing.tokens, status: st, _idempotent: true,
        };
      }
    }

    const state = await readTokenState(t, db, cc);
    if (state.companyData?.token_contract_mode === 'INVOICED') {
      throw new TokenRefundError('CONTRACT_TERMS', 409);
    }

    const lotRef = state.companyRef.collection('TokenLots').doc(lot_id);
    const lotSnap = await t.get(lotRef);
    if (!lotSnap.exists) throw new TokenRefundError('LOT_NOT_FOUND', 400);

    const lot = { id: lot_id, ...lotSnap.data() };
    const quote = quoteRefund(lot, now);
    if (!quote.eligible) throw new TokenRefundError(quote.code, 400);

    let history: any[] = [];
    if (requestSnap.exists) {
      const prev = requestSnap.data() || {};
      const rawEntry: Record<string, any> = {
        status: prev.status,
        at: prev.processed_at || prev.requested_at,
        by: prev.processed_by || prev.requested_by,
        reject_reason: prev.reject_reason,
      };
      const entry: Record<string, any> = {};
      for (const [k, v] of Object.entries(rawEntry)) {
        if (v !== undefined) entry[k] = v;
      }
      history = [...(prev.history || []), entry].slice(-5);
    }

    const frozen = lot.remaining as number;
    let balanceAfter = 0;
    for (const al of state.activeLots) {
      if (al.id !== lot_id) balanceAfter += al.remaining;
    }

    t.update(lotRef, { status: 'REFUND_PENDING', refund_request_id: requestId, updated_at: FieldValue.serverTimestamp() });
    t.update(state.companyRef, { ai_token_balance: balanceAfter });

    const ledgerRef = state.companyRef.collection('CoinTransactions').doc();
    t.set(ledgerRef, {
      type: 'REFUND_REQUEST', amount: -frozen, status: 'COMPLETED', description: '환불 요청(동결)',
      uid, allocations: [{ lot_id, kind: lot.kind, amount: frozen }],
      balance_after: balanceAfter, created_at: FieldValue.serverTimestamp(), idempotency_key,
    });

    t.set(requestRef, {
      company_code: cc, lot_id, payment_id: lot.payment_id, paid_won: lot.paid_won, granted: lot.granted,
      tokens: frozen, rule: quote.rule, quote_won: quote.won, status: 'REQUESTED',
      requested_by: uid, requested_at: FieldValue.serverTimestamp(), idempotency_key, history,
    });

    return {
      request_id: requestId, rule: quote.rule, quote_won: quote.won, tokens: frozen,
      status: 'REQUESTED' as RefundStatus, _idempotent: false,
    };
  });

  if (!result._idempotent) {
    await logWORMEvent({
      company_code: cc, operator_uid: uid, actionType: 'CREATE', targetModule: 'TokenRefundRequests',
      targetId: requestId, reason: 'TOKEN_REFUND_REQUEST',
      changesAfter: { lot_id, rule: result.rule, quote_won: result.quote_won, tokens: result.tokens },
    }).catch(() => {});
  }

  const { _idempotent: _, ...clean } = result;
  return clean;
}

// SPEC §4 취소 트랜잭션 (REQUESTED만 가능 / PG_REQUESTED 이후 409)
export async function cancelRefund(db: any, cc: string, lot_id: string, uid: string, role?: string): Promise<void> {
  if (role && role !== 'master') throw new TokenRefundError('FORBIDDEN', 403);
  const requestId = `${cc}_${lot_id}`;

  await db.runTransaction(async (t: any) => {
    const requestRef = db.collection('TokenRefundRequests').doc(requestId);
    const requestSnap = await t.get(requestRef);
    if (!requestSnap.exists) throw new TokenRefundError('REQUEST_NOT_FOUND', 404);

    const reqData = requestSnap.data();
    if (reqData.status === 'PG_REQUESTED' || reqData.status === 'COMPLETED' || reqData.status !== 'REQUESTED') {
      throw new TokenRefundError('REFUND_IN_PROGRESS', 409);
    }

    const state = await readTokenState(t, db, cc);
    const lotRef = state.companyRef.collection('TokenLots').doc(lot_id);
    const lotSnap = await t.get(lotRef);

    const frozen: number = reqData.tokens;
    let balanceAfter = frozen;
    for (const al of state.activeLots) {
      if (al.id !== lot_id) balanceAfter += al.remaining;
    }

    t.update(requestRef, { status: 'CANCELLED', processed_at: FieldValue.serverTimestamp(), processed_by: uid });

    if (lotSnap.exists) {
      t.update(lotRef, { status: 'ACTIVE', updated_at: FieldValue.serverTimestamp() });
    }

    t.update(state.companyRef, { ai_token_balance: balanceAfter });

    const ledgerRef = state.companyRef.collection('CoinTransactions').doc();
    t.set(ledgerRef, {
      type: 'REFUND_CANCEL', amount: frozen, status: 'COMPLETED', description: '환불 요청 취소',
      uid, allocations: [{ lot_id, kind: lotSnap.exists ? lotSnap.data()?.kind : 'PAID', amount: frozen }],
      balance_after: balanceAfter, created_at: FieldValue.serverTimestamp(),
    });
  });

  await logWORMEvent({
    company_code: cc, operator_uid: uid, actionType: 'UPDATE', targetModule: 'TokenRefundRequests',
    targetId: requestId, reason: 'TOKEN_REFUND_CANCEL',
  }).catch(() => {});
}
