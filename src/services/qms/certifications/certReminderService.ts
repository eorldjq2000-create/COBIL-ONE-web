import { NotificationTriggerService, type NotificationPayload } from '@/services/notification-trigger.service';
import { calculateCertificationUrgency } from '@/lib/qms/certifications/urgency';
import type { CertificationRecord } from '@/lib/qms/certifications/types';

export interface ScanRemindersResult {
  totalChecked: number;
  remindersSent: number;
  notifiedCertIds: string[];
}

export async function scanAndSendCertificationReminders(
  adminDb: any,
  company_code: string,
  baseDate?: Date | string
): Promise<ScanRemindersResult> {
  const collRef = adminDb
    .collection('Companies')
    .doc(company_code)
    .collection('qms_certifications');

  const snap = await collRef.where('status', 'in', ['ACTIVE', 'AUDIT_PENDING']).get();
  let remindersSent = 0;
  const notifiedCertIds: string[] = [];

  for (const doc of snap.docs) {
    const cert = { id: doc.id, ...doc.data() } as CertificationRecord & {
      reminders_sent?: Record<string, string>;
    };

    const calc = calculateCertificationUrgency(
      cert.expires,
      cert.surveillance_dates || [],
      baseDate
    );

    const alreadySent = cert.reminders_sent || {};
    const milestonesToNotify: string[] = [];

    // 만료 D-60 / D-30 검사
    if (calc.daysUntilExpires <= 30 && calc.daysUntilExpires >= 0) {
      if (!alreadySent['EXPIRE_D30']) milestonesToNotify.push('EXPIRE_D30');
    } else if (calc.daysUntilExpires <= 60 && calc.daysUntilExpires > 30) {
      if (!alreadySent['EXPIRE_D60']) milestonesToNotify.push('EXPIRE_D60');
    }

    // 사후심사 D-60 / D-30 검사
    if (calc.daysUntilSurveillance !== null) {
      if (calc.daysUntilSurveillance <= 30 && calc.daysUntilSurveillance >= 0) {
        if (!alreadySent['SURVEILLANCE_D30']) milestonesToNotify.push('SURVEILLANCE_D30');
      } else if (calc.daysUntilSurveillance <= 60 && calc.daysUntilSurveillance > 30) {
        if (!alreadySent['SURVEILLANCE_D60']) milestonesToNotify.push('SURVEILLANCE_D60');
      }
    }

    if (milestonesToNotify.length > 0) {
      const summary = `${cert.type} · ${cert.body} · 만료 ${cert.expires}`;
      const survText = calc.nextSurveillanceDate
        ? ` (사후심사: ${calc.nextSurveillanceDate}, D-${calc.daysUntilSurveillance})`
        : '';

      const payload: NotificationPayload = {
        title: `[품질인증] ${cert.name} 기한 알림`,
        message: `${summary}${survText} - 심사 준비 및 갱신 서류를 확인하세요.`,
        type: 'WARNING',
        link: '/production/qc/certifications',
      };

      try {
        await NotificationTriggerService.sendNotification(company_code, payload);
        remindersSent++;
        notifiedCertIds.push(cert.id);

        const updatedSent = { ...alreadySent };
        const nowIso = new Date().toISOString();
        milestonesToNotify.forEach((m) => {
          updatedSent[m] = nowIso;
        });

        await doc.ref.update({
          reminders_sent: updatedSent,
          last_reminder_at: nowIso,
        });
      } catch (err: unknown) {
        console.warn(`[CertReminders] 알림 발송 실패 (cert: ${cert.id}):`, err);
      }
    }
  }

  return {
    totalChecked: snap.docs.length,
    remindersSent,
    notifiedCertIds,
  };
}
