import { NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebase-admin';
import { FieldValue } from 'firebase-admin/firestore';

export const maxDuration = 60;

export async function GET(req: Request) {
  try {
    const authHeader = req.headers.get('authorization');
    if (authHeader !== `Bearer ${process.env.CRON_SECRET}`) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const adminDb = getAdminDb();
    
    // 1분(60000ms) 이상 경과한 PROCESSING 상태의 작업 검색 (Vercel Pro 최대 타임아웃 60초 기준)
    const timeoutThreshold = new Date(Date.now() - 1 * 60 * 1000);

    const snapshot = await adminDb.collection('IdempotencyKeys')
      .where('status', '==', 'PROCESSING')
      .where('created_at', '<', timeoutThreshold)
      .limit(100)
      .get();

    if (snapshot.empty) {
      return NextResponse.json({ success: true, message: 'No stuck jobs found', count: 0 });
    }

    let refundedCount = 0;

    // 병렬로 개별 트랜잭션 수행하여 원자성 확보 (조건부 락 검증)
    await Promise.all(snapshot.docs.map(async (docSnapshot) => {
      const idempotencyKey = docSnapshot.id;
      const data = docSnapshot.data();
      // eslint-disable-next-line no-restricted-syntax -- IdempotencyKeys 문서의 기존 필드 호환(crm/ocr/business-card 등이 썼던 키)
      const company_code = data.companyCode || data.company_code;

      if (!company_code) return;

      const idempotencyRef = adminDb.collection('IdempotencyKeys').doc(idempotencyKey);
      const companyRef = adminDb.collection('Companies').doc(company_code);

      try {
        await adminDb.runTransaction(async (t) => {
          // 상태 재검증 (TOCTOU 방지)
          const doc = await t.get(idempotencyRef);
          if (doc.exists && doc.data()?.status === 'PROCESSING') {
            t.update(idempotencyRef, { status: 'REFUNDED' });
            t.update(companyRef, { ai_token_balance: FieldValue.increment(10) });

            const coinLogRef = adminDb.collection('CoinTransactions').doc();
            t.set(coinLogRef, {
              // eslint-disable-next-line no-restricted-syntax -- CoinTransactions 문서의 기존 스키마 키(AiCoinHistorySection.tsx가 읽음)
              companyCode: company_code,
              amount: 10,
              type: 'REFUND',
              description: '타임아웃 유령 작업 자동 환불',
              // eslint-disable-next-line no-restricted-syntax -- CoinTransactions 문서의 기존 스키마 키(AiCoinHistorySection.tsx가 읽음)
              createdAt: FieldValue.serverTimestamp(),
              idempotencyKey: idempotencyKey
            });
            refundedCount++;
          }
        });
      } catch (error) {
        console.error(`Failed to sweep job ${idempotencyKey}:`, error);
      }
    }));

    return NextResponse.json({ success: true, message: 'Swept stuck jobs', count: refundedCount });
  } catch (error: any) {
    console.error('Sweep CRON Error:', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}
