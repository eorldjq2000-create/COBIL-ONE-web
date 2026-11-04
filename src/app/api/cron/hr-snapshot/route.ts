import { apiError } from '@/lib/apiErrorResponse';
import { NextResponse } from 'next/server';
import { isAuthorizedCron } from '@/lib/cronAuth';
import { adminDb } from '@/lib/firebase-admin';
import { generateHrSnapshot } from '@/services/hr-snapshot.service';
import { withCronRun } from '@/lib/cron/withCronRun';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

async function handleGet(request: Request) {
  try {
    if (!isAuthorizedCron(request)) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { searchParams } = new URL(request.url);
    const now = new Date();
    const kstMonth = new Date(now.getTime() + 9 * 60 * 60 * 1000).toISOString().slice(0, 7);
    const targetMonth = searchParams.get('month') || kstMonth;

    const companiesSnap = await adminDb.collection('Companies').get();

    const promises = companiesSnap.docs.map(doc => 
      generateHrSnapshot(doc.id, targetMonth)
    );

    await Promise.allSettled(promises);

    return NextResponse.json({ 
      success: true, 
      processed: companiesSnap.size,
      message: `HR snapshots generated for ${companiesSnap.size} companies for month ${targetMonth}`
    });
  } catch (error: any) {
    return apiError(error);
  }
}

export const GET = withCronRun('hr-snapshot', handleGet);
