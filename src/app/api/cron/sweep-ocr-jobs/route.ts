import { apiError } from '@/lib/apiErrorResponse';
import { NextResponse } from 'next/server';
import { isAuthorizedCron } from '@/lib/cronAuth';
import { getAdminDb } from '@/lib/firebase-admin';
import { refundOcrLock } from '@/services/tokens/ocrTokenLock';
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

    if (snapshot.empty) {
      return NextResponse.json({ success: true, message: 'No stuck jobs found', count: 0 });
    }

    let refundedCount = 0;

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

    return NextResponse.json({ success: true, message: 'Swept stuck jobs', count: refundedCount });
  } catch (error: any) {
    return apiError(error);
  }
}

export const GET = withCronRun('sweep-ocr-jobs', handleGet);
