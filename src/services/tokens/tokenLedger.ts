import { FieldValue } from 'firebase-admin/firestore';
import { TokenLot, TokenAllocation, TokenError, planConsumption } from '@/lib/tokens/tokenPolicy';
import { addAiUsageLog, AiFeatureType } from '@/lib/ai/aiUsageLog';
import { readRestoreState, writeRestore, RestoreState, RestoreTokensRequest } from './tokenRestore';

export { readRestoreState, writeRestore, type RestoreState, type RestoreTokensRequest, TokenError };

export interface TokenState {
  companyRef: any; companyData: Record<string, any>; migrated: boolean; balance: number; activeLots: TokenLot[];
}
export interface ConsumeTokensRequest {
  amount: number; type: string; description: string; uid?: string | null; status?: 'PROCESSING' | 'COMPLETED';
  idempotency_key?: string; ref?: { type: string; id: string }; usage?: { feature: AiFeatureType; meta?: Record<string, unknown> };
}
export interface GrantTokenLotParams {
  id: string; kind: 'PAID' | 'BONUS'; source: 'PURCHASE' | 'ADMIN_GRANT' | 'SIGNUP' | 'MIGRATION' | 'CONTRACT' | 'RESTORE';
  granted: number; paid_won: number | null; purchased_at: Date | { toDate: () => Date }; expires_at: Date | { toDate: () => Date } | null;
  payment_id: string | null; grant_reason?: string; granted_by?: string; idempotency_key?: string;
}
export interface GrantLedgerParams {
  type: string; description: string; uid?: string | null; idempotency_key?: string; ref?: { type: string; id: string };
}

export async function readTokenState(t: any, db: any, cc: string): Promise<TokenState> {
  const companyRef = db.collection('Companies').doc(cc);
  const lotsQuery = companyRef.collection('TokenLots').where('status', '==', 'ACTIVE');
  const [companySnap, lotsSnap] = await Promise.all([t.get(companyRef), t.get(lotsQuery)]);

  if (!companySnap.exists) throw new TokenError('COMPANY_NOT_FOUND', 'Company not found');
  const companyData = companySnap.data() || {};
  const migrated = Boolean(companyData.token_lots_migrated_at);
  const activeLots: TokenLot[] = lotsSnap.docs.map((doc: any) => ({ id: doc.id, ...doc.data() }));
  const balance = migrated
    ? activeLots.reduce((acc, l) => acc + (l.remaining || 0), 0)
    : typeof companyData.ai_token_balance === 'number' ? companyData.ai_token_balance : 10000;

  return { companyRef, companyData, migrated, balance, activeLots };
}

export function writeConsume(
  t: any, db: any, state: TokenState, req: ConsumeTokensRequest
): { ledgerId: string; allocations: TokenAllocation[]; balanceAfter: number } {
  if (!Number.isInteger(req.amount) || req.amount <= 0) {
    throw new TokenError('INVALID_AMOUNT', 'Amount must be a positive integer');
  }
  const ledgerRef = state.companyRef.collection('CoinTransactions').doc();

  if (!state.migrated) {
    if (state.balance < req.amount) throw new TokenError('INSUFFICIENT_TOKENS', 'Insufficient token balance');
    const balanceAfter = state.balance - req.amount;
    t.update(state.companyRef, { ai_token_balance: balanceAfter });
    t.set(ledgerRef, {
      type: req.type, amount: -req.amount, status: req.status || 'COMPLETED', description: req.description,
      uid: req.uid ?? null, allocations: [], balance_after: balanceAfter, legacy: true,
      created_at: FieldValue.serverTimestamp(),
      ...(req.idempotency_key ? { idempotency_key: req.idempotency_key } : {}),
      ...(req.ref ? { ref: req.ref } : {}),
    });
    if (req.usage) {
      addAiUsageLog(t, state.companyRef, {
        feature: req.usage.feature, tokens: req.amount, uid: req.uid || 'system', meta: req.usage.meta,
      });
    }
    return { ledgerId: ledgerRef.id, allocations: [], balanceAfter };
  }

  const { allocations, after } = planConsumption(state.activeLots, req.amount);
  for (const [lotId, remaining] of after.entries()) {
    const lotRef = state.companyRef.collection('TokenLots').doc(lotId);
    t.update(lotRef, remaining === 0 ? { remaining: 0, status: 'DEPLETED' } : { remaining });
  }

  let balanceAfter = 0;
  for (const lot of state.activeLots) {
    balanceAfter += after.has(lot.id) ? after.get(lot.id)! : lot.remaining;
  }
  t.update(state.companyRef, { ai_token_balance: balanceAfter });

  t.set(ledgerRef, {
    type: req.type, amount: -req.amount, status: req.status || 'COMPLETED', description: req.description,
    uid: req.uid ?? null, allocations, balance_after: balanceAfter, created_at: FieldValue.serverTimestamp(),
    ...(req.idempotency_key ? { idempotency_key: req.idempotency_key } : {}),
    ...(req.ref ? { ref: req.ref } : {}),
  });

  if (req.usage) {
    addAiUsageLog(t, state.companyRef, {
      feature: req.usage.feature, tokens: req.amount, uid: req.uid || 'system', meta: req.usage.meta,
    });
  }
  return { ledgerId: ledgerRef.id, allocations, balanceAfter };
}

export function writeGrant(
  t: any, db: any, state: TokenState, lot: GrantTokenLotParams, ledger: GrantLedgerParams
): { lotId: string; ledgerId: string } {
  const ledgerRef = state.companyRef.collection('CoinTransactions').doc();

  if (!state.migrated) {
    const balanceAfter = state.balance + lot.granted;
    t.update(state.companyRef, { ai_token_balance: balanceAfter });
    t.set(ledgerRef, {
      type: ledger.type, amount: lot.granted, status: 'COMPLETED', description: ledger.description,
      uid: ledger.uid ?? null, allocations: [], balance_after: balanceAfter, legacy: true,
      created_at: FieldValue.serverTimestamp(),
      ...(ledger.idempotency_key ? { idempotency_key: ledger.idempotency_key } : {}),
      ...(ledger.ref ? { ref: ledger.ref } : {}),
    });
    return { lotId: '', ledgerId: ledgerRef.id };
  }

  const lotRef = state.companyRef.collection('TokenLots').doc(lot.id);
  const unitPrice = lot.paid_won && lot.granted ? lot.paid_won / lot.granted : null;
  t.set(lotRef, {
    kind: lot.kind, source: lot.source, granted: lot.granted, remaining: lot.granted,
    paid_won: lot.paid_won ?? null, unit_price_won: unitPrice, purchased_at: lot.purchased_at,
    expires_at: lot.expires_at ?? null, payment_id: lot.payment_id ?? null, status: 'ACTIVE',
    notice_sent_at: null, created_at: FieldValue.serverTimestamp(), updated_at: FieldValue.serverTimestamp(),
    ...(lot.grant_reason ? { grant_reason: lot.grant_reason } : {}),
    ...(lot.granted_by ? { granted_by: lot.granted_by } : {}),
    ...(lot.idempotency_key ? { idempotency_key: lot.idempotency_key } : {}),
  });

  const balanceAfter = state.balance + lot.granted;
  t.update(state.companyRef, { ai_token_balance: balanceAfter });

  t.set(ledgerRef, {
    type: ledger.type, amount: lot.granted, status: 'COMPLETED', description: ledger.description,
    uid: ledger.uid ?? null, allocations: [{ lot_id: lot.id, kind: lot.kind, amount: lot.granted }],
    balance_after: balanceAfter, created_at: FieldValue.serverTimestamp(),
    ...(ledger.idempotency_key ? { idempotency_key: ledger.idempotency_key } : {}),
    ...(ledger.ref ? { ref: ledger.ref } : {}),
  });

  return { lotId: lot.id, ledgerId: ledgerRef.id };
}

export async function consumeTokens(db: any, cc: string, req: ConsumeTokensRequest) {
  return db.runTransaction(async (t: any) => {
    const state = await readTokenState(t, db, cc);
    return writeConsume(t, db, state, req);
  });
}

export async function restoreTokens(db: any, cc: string, ledgerId: string | null, req: RestoreTokensRequest) {
  return db.runTransaction(async (t: any) => {
    const rs = await readRestoreState(t, db, cc, ledgerId);
    return writeRestore(t, db, rs, req);
  });
}
