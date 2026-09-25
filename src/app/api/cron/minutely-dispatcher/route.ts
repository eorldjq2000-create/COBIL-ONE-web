import { apiError } from '@/lib/apiErrorResponse';
import { NextResponse } from 'next/server';
import { isAuthorizedCron } from '@/lib/cronAuth';
import { GET as sweepOcrJobs } from '../sweep-ocr-jobs/route';
import { GET as tokenLots } from '../token-lots/route';
import { GET as outboxRelay } from '../outbox-relay/route';

export const dynamic = 'force-dynamic';

async function dispatchCron(request: Request) {
  // Cron 비밀키 검증
  if (!isAuthorizedCron(request)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const results: Record<string, number> = {};

    // 1. OCR 찌꺼기 청소
    const ocrRes = await sweepOcrJobs(request);
    results.sweepOcrJobs = ocrRes.status;

    // 2. 토큰 만료/알림/발행잔액 (09:00~09:04 KST 사이에만 호출)
    const kstDate = new Date(Date.now() + 9 * 60 * 60 * 1000);
    const kstHour = kstDate.getUTCHours();
    const kstMinute = kstDate.getUTCMinutes();
    if (kstHour === 9 && kstMinute >= 0 && kstMinute <= 4) {
      const tokenLotsRes = await tokenLots(request);
      results.tokenLots = tokenLotsRes.status;
    }

    // 3. 오프라인 큐 트랜잭션 릴레이 (Phase 8)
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
