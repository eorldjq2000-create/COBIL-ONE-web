import { FieldValue } from 'firebase-admin/firestore';
import { readTokenState, writeConsume, readRestoreState, writeRestore, TokenError } from './tokenLedger';
import { addAiUsageLog } from '@/lib/ai/aiUsageLog';

export { TokenError };

export interface AcquireOcrLockParams {
  cc: string;
  idempotencyKey: string;
  uid: string;
  description: string;
  usageFeature?: 'card_ocr' | 'journal_ocr';
  rateLimitUid?: string;
}

export interface RefundOcrLockOptions {
  description?: string;
  keyStatus?: 'FAILED' | 'REFUNDED';
  usageFeature?: 'card_ocr' | 'journal_ocr';
}

export async function acquireOcrLock(
  db: any,
  params: AcquireOcrLockParams
): Promise<{ ledgerId: string }> {
  const { cc, idempotencyKey, uid, description, usageFeature, rateLimitUid } = params;

  return db.runTransaction(async (t: any) => {
    let rateLimitRef: any = null;
    if (rateLimitUid) {
      rateLimitRef = db.collection('Companies').doc(cc).collection('RateLimits').doc(rateLimitUid);
      const rateLimitDoc = await t.get(rateLimitRef);
      if (rateLimitDoc.exists) {
        const rateData = rateLimitDoc.data();
        const rawTime = rateData?.lastRequestTime;
        const lastRequestTime = rawTime?.toMillis
          ? rawTime.toMillis()
          : (rawTime ? new Date(rawTime).getTime() : 0);
        if (Date.now() - lastRequestTime < 10000) {
          const err: any = new Error('RATE_LIMIT_EXCEEDED');
          err.code = 'RATE_LIMIT_EXCEEDED';
          throw err;
        }
      }
    }

    const state = await readTokenState(t, db, cc);

    if (rateLimitRef) {
      t.set(rateLimitRef, { lastRequestTime: FieldValue.serverTimestamp() }, { merge: true });
    }

    const { ledgerId } = writeConsume(t, db, state, {
      amount: 10,
      type: 'USAGE',
      status: 'PROCESSING',
      description,
      uid,
      idempotency_key: idempotencyKey,
      usage: usageFeature ? { feature: usageFeature, meta: { idempotencyKey } } : undefined,
    });

    const idempotencyRef = db.collection('IdempotencyKeys').doc(idempotencyKey);
    // eslint-disable-next-line no-restricted-syntax -- IdempotencyKeys 문서 스키마 규격
    t.create(idempotencyRef, {
      status: 'PROCESSING',
      created_at: FieldValue.serverTimestamp(),
      company_code: cc,
      // eslint-disable-next-line no-restricted-syntax -- 호환성 유지
      companyCode: cc,
      uid,
      ledger_id: ledgerId,
      tokens: 10,
      ...(usageFeature ? { usage_feature: usageFeature } : {}),
    });

    return { ledgerId };
  });
}

export async function completeOcrLock(
  db: any,
  cc: string,
  idempotencyKey: string,
  fallbackLedgerId?: string
): Promise<void> {
  const idempotencyRef = db.collection('IdempotencyKeys').doc(idempotencyKey);
  await db.runTransaction(async (t: any) => {
    const doc = await t.get(idempotencyRef);
    if (doc.exists && doc.data()?.status === 'PROCESSING') {
      const data = doc.data();
      const targetLedgerId = data?.ledger_id || fallbackLedgerId;
      t.update(idempotencyRef, { status: 'COMPLETED' });
      if (targetLedgerId) {
        const ledgerRef = db.collection('Companies').doc(cc).collection('CoinTransactions').doc(targetLedgerId);
        t.update(ledgerRef, { status: 'COMPLETED' });
      }
    }
  });
}

export async function refundOcrLock(
  db: any,
  cc: string,
  idempotencyKey: string,
  opts?: RefundOcrLockOptions
): Promise<{ refunded: boolean; restored: number; ledgerId?: string }> {
  const keyStatus = opts?.keyStatus || 'FAILED';
  const description = opts?.description || '문서 분석 시스템 오류 환불';
  const idempotencyRef = db.collection('IdempotencyKeys').doc(idempotencyKey);

  return db.runTransaction(async (t: any) => {
    const keySnap = await t.get(idempotencyRef);
    if (!keySnap.exists) {
      return { refunded: false, restored: 0 };
    }
    const keyData = keySnap.data() || {};
    if (keyData.status !== 'PROCESSING') {
      return { refunded: false, restored: 0 };
    }

    const ledgerId = keyData.ledger_id ?? null;
    const tokens = typeof keyData.tokens === 'number' ? keyData.tokens : 10;
    const uid = keyData.uid || null;
    const isCardOcr = opts?.usageFeature === 'card_ocr' || keyData.usage_feature === 'card_ocr';

    const rs = await readRestoreState(t, db, cc, ledgerId);

    t.update(idempotencyRef, { status: keyStatus });

    const restoreRes = writeRestore(t, db, rs, {
      amount: tokens,
      description,
      uid,
      finalStatus: keyStatus === 'REFUNDED' ? 'REFUNDED' : 'FAILED',
    });

    if (isCardOcr && uid) {
      addAiUsageLog(t, rs.companyRef, {
        feature: 'card_ocr',
        tokens: -tokens,
        uid,
        meta: { idempotencyKey, status: 'REFUND' },
      });
    }

    return { refunded: true, restored: restoreRes.restored, ledgerId: restoreRes.ledgerId };
  });
}
