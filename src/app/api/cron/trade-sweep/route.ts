import { NextResponse } from 'next/server';
import { isAuthorizedCron } from '@/lib/cronAuth';
import { getAdminDb } from '@/lib/firebase-admin';
import {
  SWEEP_BUDGET_MS,
  sweepStuckExtractions,
} from '@/services/trade/tradeSweepRun';
import { sweepExpiredTradeIdempotency } from '@/services/trade/tradeIdemSweep';
import { withCronRun } from '@/lib/cron/withCronRun';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

async function handleTradeSweep(req: Request) {
  if (!isAuthorizedCron(req)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const db = getAdminDb();
  const steps: any[] = [];

  const t0 = Date.now();
  let refundOk = false;

  try {
    const refundRes = await sweepStuckExtractions(db, {
      nowMs: t0,
      deadlineMs: t0 + SWEEP_BUDGET_MS,
    });
    steps.push({ step: 'refund', ok: true, ...refundRes });
    refundOk = true;
  } catch {
    console.error('[trade-sweep] step failed', 'refund');
    steps.push({ step: 'refund', ok: false, code: 'STEP_FAILED' });
  }

  try {
    const idemRes = await sweepExpiredTradeIdempotency(db, {
      nowMs: Date.now(),
    });
    steps.push({ step: 'idem', ok: true, ...idemRes });
  } catch {
    console.error('[trade-sweep] step failed', 'idem');
    steps.push({ step: 'idem', ok: false, code: 'STEP_FAILED' });
  }

  if (!refundOk) {
    return NextResponse.json(
      { error: 'TRADE_SWEEP_FAILED', steps },
      { status: 500 }
    );
  }

  return NextResponse.json({ success: true, steps });
}

export const GET = withCronRun('trade-sweep', handleTradeSweep);
export const POST = withCronRun('trade-sweep', handleTradeSweep);
