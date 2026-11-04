import { NextResponse } from 'next/server';
import { isAuthorizedCron } from '@/lib/cronAuth';
import { getAdminDb } from '@/lib/firebase-admin';
import { processTokenExpiry } from '@/services/tokens/tokenExpiry';
import { apiError } from '@/lib/apiErrorResponse';
import { withCronRun } from '@/lib/cron/withCronRun';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

async function handleGet(req: Request) {
  try {
    if (!isAuthorizedCron(req)) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const db = getAdminDb();
    const result = await processTokenExpiry(db);

    return NextResponse.json({
      success: true,
      ...result,
    });
  } catch (error: unknown) {
    return apiError(error);
  }
}

export const GET = withCronRun('token-lots', handleGet);
