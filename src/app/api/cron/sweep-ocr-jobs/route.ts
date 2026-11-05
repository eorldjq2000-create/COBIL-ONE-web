import { apiError } from '@/lib/apiErrorResponse';
import { NextResponse } from 'next/server';
import { isAuthorizedCron } from '@/lib/cronAuth';
import { getAdminDb } from '@/lib/firebase-admin';
import { refundOcrLock } from '@/services/tokens/ocrTokenLock';
import { refundTaxInvoiceTokenLock } from '@/services/tokens/tokenConsumers';
import { withCronRun } from '@/lib/cron/withCronRun';

export const maxDuration = 60;

async function handleGet(req: Request) {
  try {
    if (!isAuthorizedCron(req)) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const adminDb = getAdminDb();
    const timeoutThreshold = new Date(Date.now() - 1 * 60 * 1000);

    const snapshot = await adminDb.collection('IdempotencyKeys')
      .where('status', '==', 'PROCESSING')
      .where('created_at', '<', timeoutThreshold)
      .limit(100)
      .get();

    let refundedCount = 0;

    if (!snapshot.empty) {
      await Promise.all(snapshot.docs.map(async (docSnapshot) => {
        const idempotencyKey = docSnapshot.id;
        const data = docSnapshot.data();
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
    }

    // AUDFIXB 8: 7일 경과한 세금계산서 미정산 예약(TI_RESERVED) 자동 환원 출구 제공
    let tiRefundedCount = 0;
    const tiTimeoutThreshold = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
    const tiSnapshot = await adminDb.collection('IdempotencyKeys')
      .where('status', '==', 'TI_RESERVED')
      .where('created_at', '<', tiTimeoutThreshold)
      .limit(100)
      .get();

    if (!tiSnapshot.empty) {
      await Promise.all(tiSnapshot.docs.map(async (docSnapshot) => {
        const idempotencyKey = docSnapshot.id;
        const data = docSnapshot.data();
        const company_code = data.companyCode || data.company_code;

        if (!company_code) return;

        try {
          const result = await refundTaxInvoiceTokenLock(adminDb, company_code, idempotencyKey, {
            description: '7일 경과 세금계산서 미정산 예약 자동 환원',
            keyStatus: 'FAILED',
          });
          if (result.refunded) {
            tiRefundedCount++;
          }
        } catch (error) {
          // 환원 throw 는 FAILED 로 묶지 말고 예약을 남겨 재시도한다
          console.error(`Failed to sweep expired TI reservation ${idempotencyKey}:`, error);
        }
      }));
    }

    return NextResponse.json({
      success: true,
      message: 'Swept stuck jobs',
      count: refundedCount + tiRefundedCount,
      ocr_count: refundedCount,
      ti_count: tiRefundedCount,
    });
  } catch (error: any) {
    return apiError(error);
  }
}

export const GET = withCronRun('sweep-ocr-jobs', handleGet);
