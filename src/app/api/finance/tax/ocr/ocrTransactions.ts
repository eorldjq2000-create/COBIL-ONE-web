import { FieldValue } from 'firebase-admin/firestore';
import type { DocumentReference, Firestore } from 'firebase-admin/firestore';

export interface LockParams {
  adminDb: Firestore;
  idempotencyRef: DocumentReference;
  companyRef: DocumentReference;
  company_code: string;
  idempotencyKey: string;
}

export async function lockOcrTransaction({
  adminDb,
  idempotencyRef,
  companyRef,
  company_code,
  idempotencyKey,
}: LockParams): Promise<{ coinLogId: string }> {
  let coinLogId = '';
  await adminDb.runTransaction(async (t) => {
    const companyDoc = await t.get(companyRef);
    if (!companyDoc.exists) throw new Error('Company not found');
    const currentCoins = companyDoc.data()?.ai_token_balance ?? 10000;
    if (currentCoins < 10) throw new Error('Insufficient coins');

    // eslint-disable-next-line no-restricted-syntax -- IdempotencyKeys 문서의 기존 스키마 키(sweep-ocr-jobs/route.ts가 읽음)
    t.create(idempotencyRef, {
      status: 'PROCESSING',
      created_at: FieldValue.serverTimestamp(),
      // eslint-disable-next-line no-restricted-syntax -- IdempotencyKeys 문서의 기존 스키마 키(sweep-ocr-jobs/route.ts가 읽음)
      companyCode: company_code,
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
      description: '세금계산서 OCR 분석',
      // eslint-disable-next-line no-restricted-syntax -- CoinTransactions 문서의 기존 스키마 키(AiCoinHistorySection.tsx가 읽음)
      createdAt: FieldValue.serverTimestamp(),
      idempotencyKey: idempotencyKey,
    });
  });

  return { coinLogId };
}

export interface CompleteParams {
  adminDb: Firestore;
  idempotencyRef: DocumentReference;
  coinLogId: string;
}

export async function completeOcrTransaction({
  adminDb,
  idempotencyRef,
  coinLogId,
}: CompleteParams): Promise<void> {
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

export interface RefundParams {
  adminDb: Firestore;
  idempotencyRef: DocumentReference;
  companyRef: DocumentReference;
  coinLogId: string;
  company_code: string;
  idempotencyKey: string;
}

export async function refundOcrTransaction({
  adminDb,
  idempotencyRef,
  companyRef,
  coinLogId,
  company_code,
  idempotencyKey,
}: RefundParams): Promise<void> {
  try {
    await adminDb.runTransaction(async (t) => {
      const doc = await t.get(idempotencyRef);
      if (doc.exists && doc.data()?.status === 'PROCESSING') {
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
          description: '세금계산서 분석 시스템 오류 환불',
          // eslint-disable-next-line no-restricted-syntax -- CoinTransactions 문서의 기존 스키마 키(AiCoinHistorySection.tsx가 읽음)
          createdAt: FieldValue.serverTimestamp(),
          idempotencyKey: idempotencyKey,
        });
      }
    });
  } catch (refundError) {
    console.error('Failed to refund OCR coins:', refundError);
  }
}
