import { apiError } from '@/lib/apiErrorResponse';
import { NextResponse } from 'next/server';
import { isAuthorizedCron } from '@/lib/cronAuth';
import { getAdminDb } from '@/lib/firebase-admin';
import { refundOcrLock } from '@/services/tokens/ocrTokenLock';

export const maxDuration = 60;

export async function GET(req: Request) {
  try {
    if (!isAuthorizedCron(req)) {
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

      try {
        const result = await refundOcrLock(adminDb, company_code, idempotencyKey, {
          description: '타임아웃 유령 작업 자동 환불',
          keyStatus: 'REFUNDED',
        });
        if (result.refunded) {
          refundedCount++;
        }
      } catch (error) {
        console.error(`Failed to sweep job ${idempotencyKey}:`, error);
      }
    }));

    return NextResponse.json({ success: true, message: 'Swept stuck jobs', count: refundedCount });
  } catch (error: any) {
    return apiError(error);
  }
}
