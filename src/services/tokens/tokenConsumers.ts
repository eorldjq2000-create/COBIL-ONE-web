import { FieldValue } from 'firebase-admin/firestore';
import { readTokenState, writeConsume, readRestoreState, writeRestore } from './tokenLedger';
import {
  getTaxInvoiceIdempotencyKey,
  getTaxInvoiceTokenPrice,
  checkTaxInvoiceTokenBalance,
  type TaxInvoiceBalanceCheckResult,
  type ReserveTaxInvoiceTokenParams,
  type ReserveTaxInvoiceTokenResult,
} from './tokenPricing';

export {
  getTaxInvoiceIdempotencyKey,
  getTaxInvoiceTokenPrice,
  checkTaxInvoiceTokenBalance,
  type TaxInvoiceBalanceCheckResult,
  type ReserveTaxInvoiceTokenParams,
  type ReserveTaxInvoiceTokenResult,
};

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

    t.create(idempotencyRef, {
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

/** 발행 실패 또는 타임아웃 시 토큰 예약 환원 */
export async function refundTaxInvoiceTokenLock(
  db: any,
  cc: string,
  idempotencyKey: string,
  opts?: { description?: string; keyStatus?: 'REFUNDED' | 'FAILED' }
): Promise<{ refunded: boolean; restored: number; ledgerId?: string }> {
  const description = opts?.description || '전자세금계산서 발행 실패 환원';
  const keyStatus = opts?.keyStatus || 'FAILED';
  const idempotencyRef = db.collection('IdempotencyKeys').doc(idempotencyKey);

  return await db.runTransaction(async (t: any) => {
    const keyDoc = await t.get(idempotencyRef);
    if (!keyDoc.exists) return { refunded: false, restored: 0 };

    const data = keyDoc.data() || {};
    if (data.status !== 'TI_RESERVED' && data.status !== 'PROCESSING') {
      return { refunded: false, restored: 0 };
    }

    const ledgerId = data.ledger_id ?? null;
    const tokens = typeof data.tokens === 'number' ? data.tokens : 200;
    const uid = data.uid || null;

    const rs = await readRestoreState(t, db, cc, ledgerId);
    t.update(idempotencyRef, {
      status: keyStatus,
      refunded_at: FieldValue.serverTimestamp(),
    });

    const restoreRes = writeRestore(t, db, rs, {
      amount: tokens,
      description,
      uid,
      finalStatus: keyStatus === 'REFUNDED' ? 'REFUNDED' : 'FAILED',
    });

    return { refunded: true, restored: restoreRes.restored, ledgerId: restoreRes.ledgerId };
  });
}
