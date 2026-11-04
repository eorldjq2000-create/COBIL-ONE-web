import { NextRequest, NextResponse } from 'next/server';
import { withCronRun } from '@/lib/cron/withCronRun';
import { isAuthorizedCron } from '@/lib/cronAuth';
import { getAdminDb } from '@/lib/firebase-admin';
import { NotificationTriggerService } from '@/services/notification-trigger.service';
import { getRemainingDaysKST } from '@/lib/privacy/deadline';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

async function handleGet(request: Request) {
  if (!isAuthorizedCron(request)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const adminDb = getAdminDb();
    const snap = await adminDb
      .collection('PrivacyRequests')
      .where('status', 'in', ['RECEIVED', 'FORWARDED', 'IN_PROGRESS'])
      .get();

    let alertsSent = 0;
    const now = new Date();

    for (const doc of snap.docs) {
      const data = doc.data() as {
        company_code: string;
        type: string;
        subject_ref: string;
        due_at: string;
        deadline_alert_sent?: { d3?: boolean; d1?: boolean; overdue?: boolean };
      };

      if (!data.due_at || !data.company_code) continue;

      const remaining = getRemainingDaysKST(data.due_at, now);
      const sent = data.deadline_alert_sent || {};
      const updates: Record<string, any> = {};

      if (remaining === 3 && !sent.d3) {
        await NotificationTriggerService.sendNotification(data.company_code, {
          title: '[기한 알림] 개인정보 요구 처리 기한 D-3',
          message: `정보주체 요구(${data.type}, ${data.subject_ref}) 처리 기한이 3일 남았습니다.`,
          type: 'WARNING',
        });
        updates['deadline_alert_sent.d3'] = true;
        alertsSent++;
      } else if (remaining === 1 && !sent.d1) {
        await NotificationTriggerService.sendNotification(data.company_code, {
          title: '[긴급] 개인정보 요구 처리 기한 D-1',
          message: `정보주체 요구(${data.type}, ${data.subject_ref}) 처리 기한이 내일 만료됩니다.`,
          type: 'WARNING',
        });
        updates['deadline_alert_sent.d1'] = true;
        alertsSent++;
      } else if (remaining <= 0 && !sent.overdue) {
        await NotificationTriggerService.sendNotification(data.company_code, {
          title: '[초과 경고] 개인정보 요구 처리 기한 초과',
          message: `정보주체 요구(${data.type}, ${data.subject_ref}) 법정 처리 기한(10일)이 초과되었습니다.`,
          type: 'ERROR',
        });
        updates['deadline_alert_sent.overdue'] = true;
        alertsSent++;
      }

      if (Object.keys(updates).length > 0) {
        updates.updated_at = now.toISOString();
        await doc.ref.update(updates);
      }
    }

    return NextResponse.json({
      success: true,
      processed: snap.docs.length,
      alerts_sent: alertsSent,
    });
  } catch {
    return NextResponse.json({ error: 'CRON_EXECUTION_FAILED' }, { status: 500 });
  }
}

export const GET = withCronRun('privacy-request-deadlines', handleGet);
