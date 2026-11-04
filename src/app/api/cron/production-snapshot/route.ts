import { apiError } from '@/lib/apiErrorResponse';
import { NextResponse } from 'next/server';
import { isAuthorizedCron } from '@/lib/cronAuth';
import { generateProductionSnapshot } from '@/services/production-snapshot.service';
import { adminDb } from '@/lib/firebase-admin';
import { withCronRun } from '@/lib/cron/withCronRun';

export const maxDuration = 60; // Vercel Hobby/Pro Max Duration
export const dynamic = 'force-dynamic';

async function handleGet(request: Request) {
  try {
    if (!isAuthorizedCron(request)) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    // Get current KST date
    const now = new Date();
    const kstOffset = 9 * 60 * 60 * 1000;
    const kstDate = new Date(now.getTime() + kstOffset);
    
    // We want to generate the snapshot for the current month
    const year = kstDate.getUTCFullYear();
    const month = String(kstDate.getUTCMonth() + 1).padStart(2, '0');
    const targetMonth = `${year}-${month}`;

    const companiesSnap = await adminDb.collection('Companies').get();
    
    const results = [];
    for (const doc of companiesSnap.docs) {
      const company_code = doc.id;
      try {
        await generateProductionSnapshot(company_code, targetMonth);
        results.push({ company: company_code, status: 'success' });
      } catch (err: any) {
        console.error(`[ProductionSnapshot] Error for ${company_code}:`, err);
        results.push({ company: company_code, status: 'error', error: '생산 스냅샷 생성 실패' });
      }
    }

    return NextResponse.json({ success: true, targetMonth, results, processed: results.length });
  } catch (error: any) {
    return apiError(error, '생산 스냅샷 생성 중 서버 오류가 발생했습니다.', 500);
  }
}

export const GET = withCronRun('production-snapshot', handleGet);
