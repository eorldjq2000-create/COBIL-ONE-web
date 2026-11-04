import crypto from 'crypto';
import { NextRequest, NextResponse } from 'next/server';
import { apiError } from '@/lib/apiErrorResponse';
import { isAuthorizedCron } from '@/lib/cronAuth';
import { getAdminDb } from '@/lib/firebase-admin';
import { toKstDateString } from '@/lib/kst';
import { purgeExpired, sealRecent } from '@/lib/audit/accessLogSeal';
import { sendSecurityAlert } from '@/utils/alertWebhook';
import { withCronRun } from '@/lib/cron/withCronRun';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

/** 접속기록 일일 봉인(sha256 → WORM 체인) + 730일 지난 버킷 삭제 + 합산 해시 외부 웹훅 증인 */
async function handleGet(request: Request | NextRequest) {
  if (!isAuthorizedCron(request)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const db = getAdminDb();
    const now = new Date();
    const companies = await db.collection('Companies').get();
    const combined = crypto.createHash('sha256');
    let sealed = 0;
    let purged = 0;
    let failed = 0;

    const ids = companies.docs
      .filter((d) => d.data()?.status !== 'PURGED')
      .map((d) => d.id)
      .sort();

    for (const cc of ids) {
      try {
        for (const s of await sealRecent(db, cc, now)) {
          combined.update(`${cc}:${s.day}:${s.digest}\n`);
          sealed++;
        }
        purged += await purgeExpired(db, cc, now);
      } catch (err) {
        failed++;
        console.error(`[access-log-seal] ${cc} failed:`, err);
      }
    }

    const digest = combined.digest('hex');
    if (sealed > 0 || failed > 0) {
      await sendSecurityAlert(
        `ACCESS_LOG_SEAL ${toKstDateString(now)} companies=${ids.length} sealed=${sealed} purged=${purged} failed=${failed} digest=${digest}`,
        { action: 'ACCESS_LOG_SEAL' }
      ).catch((err) => console.error('[access-log-seal] webhook failed:', err));
    }

    return NextResponse.json(
      { success: failed === 0, companies: ids.length, sealed, purged, failed, digest, processed: sealed },
      { status: failed === 0 ? 200 : 500 }
    );
  } catch (error: unknown) {
    return apiError(error);
  }
}

export const GET = withCronRun('access-log-seal', handleGet);
