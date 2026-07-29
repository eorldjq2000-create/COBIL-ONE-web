import { NextResponse } from 'next/server';
import { GET as purgeExpiredSar } from '../purge-expired-sar/route';
import { GET as dailyBriefing } from '../daily-briefing/route';
import { GET as sweepAuditLogs } from '../sweep-audit-logs/route';

export const dynamic = 'force-dynamic';

export async function GET(request: any) {
  try {
    const now = new Date();
    // KST는 UTC+9
    const kstOffset = 9 * 60 * 60 * 1000;
    const kstTime = new Date(now.getTime() + kstOffset);
    const hour = kstTime.getUTCHours(); 

    const results: Record<string, number> = {};

    // 1. 새벽 2시 (KST) - 전방위 감사 로그 스윕
    if (hour === 2) {
      const res = await sweepAuditLogs(request);
      results.sweepAuditLogs = res.status;
    }
    
    // 2. 오후 6시 (KST) - 파기 기한 지난 개인정보 삭제
    if (hour === 18) {
      const res = await purgeExpiredSar(request);
      results.purgeExpiredSar = res.status;
    }

    // 3. 밤 11시 (KST) - 데일리 브리핑
    if (hour === 23) {
      const res = await dailyBriefing(request);
      results.dailyBriefing = res.status;
    }

    return NextResponse.json({ success: true, kstHour: hour, results });
  } catch (error: any) {
    console.error('[Hourly Dispatcher] Error:', error);
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}
