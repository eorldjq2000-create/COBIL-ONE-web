import { FieldValue } from 'firebase-admin/firestore';
import { getBalanceForPrecheck } from './tokenPrecheck';
import { consumeTokens, readTokenState, writeConsume, readRestoreState, writeRestore } from './tokenLedger';
import { DEFAULT_PRICING, getTaxInvoiceTokensPerIssue } from '@/lib/billing/pricingDefaults';

export interface TaxInvoiceBalanceCheckResult {
  ok: boolean;
  balance: number;
  required: number;
  error?: 'INSUFFICIENT_TOKENS';
  message?: string;
}

export interface ConsumeTaxInvoiceTokensParams {
  invoiceId: string;
  attempt: number;
  uid?: string | null;
  tokens?: number;
}

export interface ConsumeTaxInvoiceTokensResult {
  ok: boolean;
  ledgerId?: string;
  balanceAfter?: number;
  alreadyConsumed?: boolean;
}

export interface ReserveTaxInvoiceTokenParams {
  invoiceId: string;
  attempt: number;
  uid?: string | null;
  tokens?: number;
}

export interface ReserveTaxInvoiceTokenResult {
  ok: boolean;
  ledgerId?: string;
  tokens: number;
  alreadyReserved?: boolean;
  idempotencyKey: string;
}

export function getTaxInvoiceIdempotencyKey(invoiceId: string, attempt: number): string {
  return `tax-inv-${invoiceId}-attempt-${attempt}`;
}

/** 요금표 한 곳(SystemConfig/Pricing)에서 세금계산서 발행 단가를 읽는다 */
export async function getTaxInvoiceTokenPrice(reader: any): Promise<number> {
  try {
    let pSnap: any;
    if (reader.collection) {
      pSnap = await reader.collection('SystemConfig').doc('Pricing').get();
    } else if (typeof reader.get === 'function') {
      const docRef = reader.db ? reader.db.collection('SystemConfig').doc('Pricing') : null;
      pSnap = docRef ? await reader.get(docRef) : null;
    }
    const pData = pSnap?.exists ? pSnap.data() : null;
    return getTaxInvoiceTokensPerIssue(pData);
  } catch {
    return DEFAULT_PRICING.tax_invoice_tokens_per_issue;
  }
}

/** 세금계산서 발행 전 토큰 잔액 사전 검증 */
export async function checkTaxInvoiceTokenBalance(
  db: any,
  cc: string,
  requiredTokens?: number
): Promise<TaxInvoiceBalanceCheckResult> {
  const balance = await getBalanceForPrecheck(db, cc);
  const required = requiredTokens !== undefined ? requiredTokens : await getTaxInvoiceTokenPrice(db);

  if (balance < required) {
    return {
      ok: false,
      balance,
      required,
      error: 'INSUFFICIENT_TOKENS',
      message: 'AI 토큰 잔액이 부족합니다. 토큰을 충전하거나 발행 대장에 수동 기록하세요.',
    };
  }

  return { ok: true, balance, required };
}

/** 발행 시작 트랜잭션에서 복수/단수 토큰 예약 (모든 읽기 완료 후 모든 쓰기 수행) */
export async function reserveTaxInvoiceTokenLocksInTx(
  t: any,
  db: any,
  cc: string,
  items: ReserveTaxInvoiceTokenParams[]
): Promise<ReserveTaxInvoiceTokenResult[]> {
  if (items.length === 0) return [];

  const idemKeys = items.map((it) => getTaxInvoiceIdempotencyKey(it.invoiceId, it.attempt));
  const idemRefs = idemKeys.map((k) => db.collection('IdempotencyKeys').doc(k));

  // 1. 모든 읽기 수행
  const keySnaps = await Promise.all(idemRefs.map((ref) => t.get(ref)));
  const needsReservation = keySnaps.some((s) => !s.exists);

  let state: any = null;
  if (needsReservation) {
    state = await readTokenState(t, db, cc);
  }

  // 2. 모든 쓰기 수행
  const results: ReserveTaxInvoiceTokenResult[] = [];
  const createFn = typeof t.create === 'function' ? t.create.bind(t) : t.set.bind(t);

  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    const keySnap = keySnaps[i];
    const idempotencyKey = idemKeys[i];
    const idempotencyRef = idemRefs[i];

    if (keySnap.exists) {
      const keyData = keySnap.data() || {};
      results.push({
        ok: true,
        ledgerId: keyData.ledger_id,
        tokens: typeof keyData.tokens === 'number' ? keyData.tokens : 200,
        alreadyReserved: true,
        idempotencyKey,
      });
      continue;
    }

    const tokens = item.tokens !== undefined ? item.tokens : 200;
    const consumeRes = writeConsume(t, db, state, {
      amount: tokens,
      type: 'TAX_INVOICE_ISSUE',
      status: 'PROCESSING',
      description: '전자세금계산서 발행 토큰 예약',
      uid: item.uid ?? null,
      idempotency_key: idempotencyKey,
      ref: { type: 'TaxInvoices', id: item.invoiceId },
    });
    state.balance = consumeRes.balanceAfter;
    if (state.migrated && consumeRes.allocations?.length > 0) {
      for (const alloc of consumeRes.allocations) {
        const lot = state.activeLots?.find((l: any) => l.id === alloc.lot_id);
        if (lot) lot.remaining -= alloc.amount;
      }
    }
    const ledgerId = consumeRes.ledgerId;

    createFn(idempotencyRef, {
      status: 'TI_RESERVED',
      created_at: FieldValue.serverTimestamp(),
      company_code: cc,
      uid: item.uid ?? null,
      ledger_id: ledgerId,
      tokens,
      invoice_id: item.invoiceId,
      attempt: item.attempt,
    });

    results.push({
      ok: true,
      ledgerId,
      tokens,
      alreadyReserved: false,
      idempotencyKey,
    });
  }

  return results;
}

export async function reserveTaxInvoiceTokenLockInTx(
  t: any,
  db: any,
  cc: string,
  params: ReserveTaxInvoiceTokenParams
): Promise<ReserveTaxInvoiceTokenResult> {
  const [res] = await reserveTaxInvoiceTokenLocksInTx(t, db, cc, [params]);
  return res;
}

/** 발행 확정 시 토큰 예약 확정 (COMPLETED) */
export async function completeTaxInvoiceTokenLock(
  db: any,
  cc: string,
  idempotencyKey: string
): Promise<void> {
  const idempotencyRef = db.collection('IdempotencyKeys').doc(idempotencyKey);
  await db.runTransaction(async (t: any) => {
    const doc = await t.get(idempotencyRef);
    if (doc.exists && (doc.data()?.status === 'TI_RESERVED' || doc.data()?.status === 'PROCESSING')) {
      const data = doc.data();
      const targetLedgerId = data?.ledger_id;
      t.update(idempotencyRef, { status: 'COMPLETED' });
      if (targetLedgerId) {
        const ledgerRef = db.collection('Companies').doc(cc).collection('CoinTransactions').doc(targetLedgerId);
        t.update(ledgerRef, { status: 'COMPLETED' });
      }
    }
  });
}

/** 발행 실패 시 예약 토큰 환원 (FAILED/REFUNDED) */
export async function refundTaxInvoiceTokenLock(
  db: any,
  cc: string,
  idempotencyKey: string,
  opts?: { description?: string; keyStatus?: 'FAILED' | 'REFUNDED' }
): Promise<{ refunded: boolean; restored: number; ledgerId?: string }> {
  const keyStatus = opts?.keyStatus || 'FAILED';
  const description = opts?.description || '전자세금계산서 발행 실패 환원';
  const idempotencyRef = db.collection('IdempotencyKeys').doc(idempotencyKey);

  return db.runTransaction(async (t: any) => {
    const keySnap = await t.get(idempotencyRef);
    if (!keySnap.exists) {
      return { refunded: false, restored: 0 };
    }
    const keyData = keySnap.data() || {};
    if (keyData.status !== 'TI_RESERVED' && keyData.status !== 'PROCESSING') {
      return { refunded: false, restored: 0 };
    }

    const ledgerId = keyData.ledger_id ?? null;
    const tokens = typeof keyData.tokens === 'number' ? keyData.tokens : 200;
    const uid = keyData.uid || null;

    const rs = await readRestoreState(t, db, cc, ledgerId);
    t.update(idempotencyRef, { status: keyStatus });

    const restoreRes = writeRestore(t, db, rs, {
      amount: tokens,
      description,
      uid,
      finalStatus: keyStatus === 'REFUNDED' ? 'REFUNDED' : 'FAILED',
    });

    return { refunded: true, restored: restoreRes.restored, ledgerId: restoreRes.ledgerId };
  });
}

/** 세금계산서 발행 성공 시 토큰 차감 (직접 호출 호환성 유지) */
export async function consumeTaxInvoiceTokens(
  db: any,
  cc: string,
  params: ConsumeTaxInvoiceTokensParams
): Promise<ConsumeTaxInvoiceTokensResult> {
  const { invoiceId, attempt, uid, tokens } = params;
  const idempotencyKey = getTaxInvoiceIdempotencyKey(invoiceId, attempt);
  const idempotencyRef = db.collection('IdempotencyKeys').doc(idempotencyKey);

  try {
    const keySnap = await idempotencyRef.get();
    if (keySnap.exists) {
      const data = keySnap.data();
      if (data?.status === 'COMPLETED') {
        return { ok: true, alreadyConsumed: true };
      }
      if (data?.status === 'PROCESSING') {
        await completeTaxInvoiceTokenLock(db, cc, idempotencyKey);
        return { ok: true, ledgerId: data?.ledger_id };
      }
    }
  } catch {}

  const resolvedTokens = tokens !== undefined ? tokens : await getTaxInvoiceTokenPrice(db);

  try {
    const q = db
      .collection('Companies')
      .doc(cc)
      .collection('CoinTransactions')
      .where('idempotency_key', '==', idempotencyKey);

    const existingSnap = typeof q.limit === 'function' ? await q.limit(1).get() : await q.get();

    if (!existingSnap.empty) {
      return { ok: true, alreadyConsumed: true };
    }
  } catch {}

  const result = await consumeTokens(db, cc, {
    amount: resolvedTokens,
    type: 'TAX_INVOICE_ISSUE',
    description: '전자세금계산서 발행 토큰 차감',
    uid: uid ?? null,
    idempotency_key: idempotencyKey,
    ref: { type: 'TaxInvoices', id: invoiceId },
  });

  return {
    ok: true,
    ledgerId: result.ledgerId,
    balanceAfter: result.balanceAfter,
  };
}
