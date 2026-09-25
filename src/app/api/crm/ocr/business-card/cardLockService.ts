import { FieldValue } from 'firebase-admin/firestore';
import type { Firestore } from 'firebase-admin/firestore';
import { addAiUsageLog } from '@/lib/ai/aiUsageLog';

interface AcquireCardLockParams {
  adminDb: Firestore;
  company_code: string;
  idempotencyKey: string;
  uid: string;
}

export async function acquireCardLock({
  adminDb,
  company_code,
  idempotencyKey,
  uid,
}: AcquireCardLockParams): Promise<{ coinLogId: string }> {
  const idempotencyRef = adminDb.collection('IdempotencyKeys').doc(idempotencyKey);
  const companyRef = adminDb.collection('Companies').doc(company_code);
  let coinLogId = '';

  await adminDb.runTransaction(async (t) => {
    // 🚀 [Phase 6] OCR Rate Limiting (Token Bucket 방어)
    const rateLimitRef = adminDb.collection('Companies').doc(company_code).collection('RateLimits').doc(uid);
    const rateLimitDoc = await t.get(rateLimitRef);
    const now = Date.now();
    
    if (rateLimitDoc.exists) {
      const rateData = rateLimitDoc.data();
      const lastRequestTime = rateData?.lastRequestTime?.toMillis ? rateData.lastRequestTime.toMillis() : 0;
      if (now - lastRequestTime < 10000) {
        // 10초 이내 중복 요청 차단
        throw new Error('RATE_LIMIT_EXCEEDED');
      }
    }
    
    t.set(rateLimitRef, { lastRequestTime: FieldValue.serverTimestamp() }, { merge: true });

    const companyDoc = await t.get(companyRef);
    if (!companyDoc.exists) throw new Error('Company not found');
    const currentCoins = companyDoc.data()?.ai_token_balance ?? 10000;
    if (currentCoins < 10) throw new Error('Insufficient coins');

    t.create(idempotencyRef, {
      status: 'PROCESSING',
      created_at: FieldValue.serverTimestamp(),
      company_code: company_code,
      uid: uid,
    });

    t.update(companyRef, { ai_token_balance: FieldValue.increment(-10) });

    const coinLogRef = adminDb.collection('CoinTransactions').doc();
    coinLogId = coinLogRef.id;
    t.set(coinLogRef, {
      status: 'PROCESSING',
      // eslint-disable-next-line no-restricted-syntax -- CoinTransactions 문서의 기존 스키마 키(AiCoinHistorySection.tsx가 읽음)
      companyCode: company_code,
      amount: -10,
      type: 'USAGE',
      description: '명함 OCR 분석',
      // eslint-disable-next-line no-restricted-syntax -- CoinTransactions 문서의 기존 스키마 키(AiCoinHistorySection.tsx가 읽음)
      createdAt: FieldValue.serverTimestamp(),
      idempotencyKey: idempotencyKey
    });

    addAiUsageLog(t, companyRef, {
      feature: 'card_ocr',
      tokens: 10,
      uid,
      meta: { idempotencyKey },
    });
  });

  return { coinLogId };
}

export async function completeCardLock(
  adminDb: Firestore,
  idempotencyKey: string,
  coinLogId: string
) {
  const idempotencyRef = adminDb.collection('IdempotencyKeys').doc(idempotencyKey);
  await adminDb.runTransaction(async (t) => {
    const doc = await t.get(idempotencyRef);
    if (doc.exists && doc.data()?.status === 'PROCESSING') {
      t.update(idempotencyRef, { status: 'COMPLETED' });
      if (coinLogId) {
        t.update(adminDb.collection('CoinTransactions').doc(coinLogId), { status: 'COMPLETED' });
      }
    }
  });
}

export async function refundCardLock(
  adminDb: Firestore,
  company_code: string,
  idempotencyKey: string,
  coinLogId: string
) {
  const idempotencyRef = adminDb.collection('IdempotencyKeys').doc(idempotencyKey);
  const companyRef = adminDb.collection('Companies').doc(company_code);

  try {
    await adminDb.runTransaction(async (t) => {
      const doc = await t.get(idempotencyRef);
      if (doc.exists && doc.data()?.status === 'PROCESSING') {
        const refundUid = doc.data()?.uid || '';
        t.update(idempotencyRef, { status: 'FAILED' });
        t.update(companyRef, { ai_token_balance: FieldValue.increment(10) });
        if (coinLogId) {
          t.update(adminDb.collection('CoinTransactions').doc(coinLogId), { status: 'FAILED' });
        }
        
        const coinLogRef = adminDb.collection('CoinTransactions').doc();
        t.set(coinLogRef, {
          // eslint-disable-next-line no-restricted-syntax -- CoinTransactions 문서의 기존 스키마 키(AiCoinHistorySection.tsx가 읽음)
          companyCode: company_code,
          amount: 10,
          type: 'REFUND',
          description: '명함 분석 시스템 오류 환불',
          // eslint-disable-next-line no-restricted-syntax -- CoinTransactions 문서의 기존 스키마 키(AiCoinHistorySection.tsx가 읽음)
          createdAt: FieldValue.serverTimestamp(),
          idempotencyKey: idempotencyKey
        });

        addAiUsageLog(t, companyRef, {
          feature: 'card_ocr',
          tokens: -10,
          uid: refundUid,
          meta: { idempotencyKey, status: 'REFUND' },
        });
      }
    });
  } catch (refundError) {
    console.error('Failed to refund OCR coins:', refundError);
  }
}
