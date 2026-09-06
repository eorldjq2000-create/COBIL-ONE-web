import { apiError } from '@/lib/apiErrorResponse';
import { NextResponse } from 'next/server';
import { GET as sweepOcrJobs } from '../sweep-ocr-jobs/route';
import { GET as outboxRelay } from '../outbox-relay/route';

export const dynamic = 'force-dynamic';

async function dispatchCron(request: Request) {
  // Cron 비밀키 검증
  const authHeader = request.headers.get('authorization') || request.headers.get('Authorization');
  if (authHeader !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const results: Record<string, number> = {};

    // 1. OCR 찌꺼기 청소
    const ocrRes = await sweepOcrJobs(request);
    results.sweepOcrJobs = ocrRes.status;

    // 2. 오프라인 큐 트랜잭션 릴레이 (Phase 8)
    const outboxRes = await outboxRelay(request as any);
    results.outboxRelay = outboxRes.status;

    return NextResponse.json({ success: true, results });
  } catch (error: any) {
    return apiError(error);
  }
}

export async function GET(request: Request) {
  return dispatchCron(request);
}

export async function POST(request: Request) {
  return dispatchCron(request);
}
