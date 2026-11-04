import { withCronRun } from '@/lib/cron/withCronRun';
import { NextResponse } from 'next/server';
import { isAuthorizedCron } from '@/lib/cronAuth';
import { getAdminDb } from '@/lib/firebase-admin';
import {
  EDI_SWEEP_LEASE_BUDGET_MS,
  EDI_SWEEP_RAW_BUDGET_MS,
  EDI_SWEEP_LEASE_BATCH,
  EDI_SWEEP_RAW_BATCH,
  type SweepStepResult,
} from '@/services/scm/edi/sweep/ediSweepShared';
import { sweepExpiredSendLeases } from '@/services/scm/edi/sweep/ediLeaseSweep';
import { sweepExpiredRaw } from '@/services/scm/edi/sweep/ediRawExpirySweep';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

async function handleEdiSweep(req: Request) {
  if (!isAuthorizedCron(req)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const db = getAdminDb();
  const steps: SweepStepResult[] = [];

  const t0 = Date.now();
  try {
    const leaseRes = await sweepExpiredSendLeases(db, {
      nowMs: t0,
      deadlineMs: t0 + EDI_SWEEP_LEASE_BUDGET_MS,
      limit: EDI_SWEEP_LEASE_BATCH,
    });
    steps.push(leaseRes);
  } catch {
    console.error('[edi-sweep] step failed', 'lease');
    steps.push({ step: 'lease', ok: false, processed: 0, skipped: 0, code: 'STEP_FAILED' });
  }

  const t1 = Date.now();
  try {
    const rawRes = await sweepExpiredRaw(db, {
      nowMs: t1,
      deadlineMs: t1 + EDI_SWEEP_RAW_BUDGET_MS,
      limit: EDI_SWEEP_RAW_BATCH,
    });
    steps.push(rawRes);
  } catch {
    console.error('[edi-sweep] step failed', 'raw');
    steps.push({ step: 'raw', ok: false, processed: 0, skipped: 0, code: 'STEP_FAILED' });
  }

  return NextResponse.json({ success: true, steps });
}

async function handleGet(req: Request) {
  return handleEdiSweep(req);
}

export async function POST(req: Request) {
  return handleEdiSweep(req);
}

export const GET = withCronRun('edi-sweep', handleGet);
