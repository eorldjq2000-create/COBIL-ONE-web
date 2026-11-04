import { NextResponse } from 'next/server';
import { FieldValue } from 'firebase-admin/firestore';
import { isAuthorizedCron } from '@/lib/cronAuth';
import { getAdminDb } from '@/lib/firebase-admin';
import { toKstDateString } from '@/lib/kst';
import { openTaxProvider } from '@/lib/finance/taxInvoice/issueFlow/providerGate.server';
import { runTaxSync } from '@/lib/finance/taxInvoice/issueFlow/syncCron';
import { withCronRun } from '@/lib/cron/withCronRun';

export const maxDuration = 60;

/** 발행 진행 중·국세청 전송 대기 세금계산서 상태 동기화. 키가 없으면 아무것도 하지 않는다 */
async function handleTaxSync(req: Request) {
  if (!isAuthorizedCron(req)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  try {
    const db = getAdminDb();
    const gate = await openTaxProvider(db);
    if (!gate.ok) {
      return NextResponse.json({ skipped: 'PROVIDER_NOT_CONFIGURED', scanned: 0, changed: 0, failed: 0 }, { status: 200 });
    }
    const summary = await runTaxSync({
      db,
      provider: gate.provider,
      mode: gate.mode,
      nowMs: () => Date.now(),
      todayKst: () => toKstDateString(),
      serverTimestamp: () => FieldValue.serverTimestamp(),
      loadHolidays: async () => [],
    });
    return NextResponse.json(summary, { status: 200 });
  } catch {
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}

export const GET = withCronRun('tax-invoice-sync', handleTaxSync);
export const POST = withCronRun('tax-invoice-sync', handleTaxSync);
