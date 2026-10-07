import { Firestore } from 'firebase-admin/firestore';
import { logWORMEvent } from '@/lib/audit/wormLogger';
import { NotificationTriggerService } from '@/services/notification-trigger.service';
import { maskEmail } from '@/lib/security/masking';

export interface RecoverAuditParams {
  adminDb: Firestore;
  company_code: string;
  newUid: string;
  oldUid: string;
  oldData: Record<string, any>;
  email?: string;
}

export async function recordRecoverAudit({
  adminDb,
  company_code,
  newUid,
  oldUid,
  oldData,
  email,
}: RecoverAuditParams): Promise<void> {
  // 1. WORM 감사 로그 기록
  try {
    const customPermissionsKeys =
      oldData.custom_permissions && typeof oldData.custom_permissions === 'object'
        ? Object.keys(oldData.custom_permissions)
        : [];

    await logWORMEvent({
      company_code,
      operator_uid: newUid,
      actionType: 'UPDATE',
      targetModule: 'ACCOUNT_RECOVERY',
      targetId: newUid,
      reason: '동일 인증 이메일 계정 승계',
      changesBefore: {
        uid: oldUid,
        role: oldData.role,
        rank: oldData.rank,
        custom_permissions: customPermissionsKeys,
      },
      changesAfter: {
        uid: newUid,
      },
    });
  } catch (wormError) {
    console.error('[recover-account] WORM audit log failed:', wormError);
  }

  // 2. 회사 대표(master) 알림 전송 (승계된 본인 제외)
  try {
    const masterDocs = await adminDb
      .collection('Users')
      .where('company_code', '==', company_code)
      .where('role', '==', 'master')
      .get();

    const recipients = masterDocs.docs
      .map((d) => d.id?.trim())
      .filter((id): id is string => Boolean(id && id !== newUid && id !== oldUid));

    if (recipients.length > 0) {
      const rawEmail = oldData.email || email || '';
      const masked = rawEmail ? maskEmail(rawEmail) : '***';
      await NotificationTriggerService.sendNotification(company_code, {
        title: '계정 복구 승계',
        message: `${masked} 계정의 복구 승계가 완료되었습니다.`,
        type: 'INFO',
        recipients,
      });
    }
  } catch (notifError) {
    console.error('[recover-account] master notification failed:', notifError);
  }
}
