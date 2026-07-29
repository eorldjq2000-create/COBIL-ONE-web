import { NextResponse } from 'next/server';
import { GET as sweepOcrJobs } from '../sweep-ocr-jobs/route';
import { GET as outboxRelay } from '../outbox-relay/route';

export const dynamic = 'force-dynamic';

export async function GET(request: any) {
  try {
    const results: Record<string, number> = {};

    // 1. OCR 찌꺼기 청소
    const ocrRes = await sweepOcrJobs(request);
    results.sweepOcrJobs = ocrRes.status;

    // 2. 오프라인 큐 트랜잭션 릴레이 (Phase 8)
    const outboxRes = await outboxRelay(request);
    results.outboxRelay = outboxRes.status;

    return NextResponse.json({ success: true, results });
  } catch (error: any) {
    console.error('[Minutely Dispatcher] Error:', error);
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}
