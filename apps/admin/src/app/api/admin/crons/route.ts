import { NextRequest, NextResponse } from 'next/server';
import { adminDb } from '@/lib/firebase-admin';
import { verifyAdmin, createErrorResponse } from '@/lib/auth/verifyAdmin';

export const dynamic = 'force-dynamic';

const KNOWN_SCHEDULES: Record<string, string> = {
  'minutely-dispatcher': '0 0 * * * (매일 00:00 UTC)',
  'sweep-audit-logs': '0 17 * * * (매일 17:00 UTC)',
  'purge-expired-sar': '0 9 * * * (매일 09:00 UTC)',
  'daily-briefing': '0 14 * * * (매일 14:00 UTC)',
  'worm-log-archive': '0 2 * * * (매일 02:00 UTC)',
  'worm-log-purge': '0 3 * * * (매일 03:00 UTC)',
  'purge-staff-invites': '30 18 * * * (매일 18:30 UTC)',
  'token-lots': '0 15 * * * (매일 15:00 UTC)',
  'parcel-tracking': '0 1 * * * (매일 01:00 UTC)',
  'expire-subscriptions': '0 0 * * * (매일 00:00 UTC)',
  'access-log-seal': '매분 (dispatcher)',
  'company-purge': '매분 (dispatcher)',
  'edi-sweep': '매분 (dispatcher)',
  'trade-sweep': '매분 (dispatcher)',
  'lot-reconcile-scan': '매분 (dispatcher)',
  'outbox-relay': '매분 (dispatcher)',
  'sweep-ocr-jobs': '매분 (dispatcher)',
  'tax-invoice-sync': '수동 / 상태 동기화',
  'firestore-backup': '매일 1회 (DPA 백업)',
  'finance-snapshot': '매월 1일 (재무 스냅샷)',
  'hr-snapshot': '매월 1일 (인사 스냅샷)',
  'inventory-snapshot': '매월 1일 (재고 스냅샷)',
  'production-snapshot': '매월 1일 (생산 스냅샷)',
  'sales-snapshot': '매월 1일 (매출 스냅샷)',
};

export async function GET(req: NextRequest) {
  try {
    await verifyAdmin(req);

    const snapshot = await adminDb.collection('CronRuns').get();
    const docMap = new Map<string, any>();
    snapshot.docs.forEach((doc) => {
      docMap.set(doc.id, doc.data());
    });

    const allNames = Array.from(new Set([...Object.keys(KNOWN_SCHEDULES), ...docMap.keys()])).sort();

    const now = Date.now();
    const TWENTY_FOUR_HOURS_MS = 24 * 60 * 60 * 1000;

    const crons = allNames.map((name) => {
      const data = docMap.get(name) || {};
      const schedule = KNOWN_SCHEDULES[name] || '수동 / 비정기';
      
      let lastRunDate: Date | null = null;
      if (data.last_run_at) {
        if (typeof data.last_run_at.toDate === 'function') lastRunDate = data.last_run_at.toDate();
        else if (data.last_run_at instanceof Date) lastRunDate = data.last_run_at;
        else lastRunDate = new Date(data.last_run_at);
      }

      let lastOkDate: Date | null = null;
      if (data.last_ok_at) {
        if (typeof data.last_ok_at.toDate === 'function') lastOkDate = data.last_ok_at.toDate();
        else if (data.last_ok_at instanceof Date) lastOkDate = data.last_ok_at;
        else lastOkDate = new Date(data.last_ok_at);
      }

      let status: 'OK' | 'FAIL' | 'IDLE' = 'IDLE';
      if (data.last_ok === false) {
        status = 'FAIL';
      } else if (lastRunDate && now - lastRunDate.getTime() < TWENTY_FOUR_HOURS_MS) {
        status = 'OK';
      } else {
        status = 'IDLE';
      }

      return {
        name,
        schedule,
        last_run_at: lastRunDate ? lastRunDate.toISOString() : null,
        last_ok: typeof data.last_ok === 'boolean' ? data.last_ok : null,
        consecutive_failures: Number(data.consecutive_failures ?? 0),
        last_ok_at: lastOkDate ? lastOkDate.toISOString() : null,
        last_ms: typeof data.last_ms === 'number' ? data.last_ms : null,
        last_processed: typeof data.last_processed === 'number' ? data.last_processed : null,
        status,
      };
    });

    return NextResponse.json({ success: true, crons });
  } catch (error: any) {
    const status = error?.status || 401;
    return createErrorResponse('CRONS_FETCH_FAILED', status);
  }
}
