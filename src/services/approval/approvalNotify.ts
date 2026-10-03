import { NotificationTriggerService } from '@/services/notification-trigger.service';
import type { ApprovalNoticePayload } from '@/lib/approval/types';
import { getActiveProxyUids } from '@/lib/approval/activeDelegations';

/**
 * 결재 단계 및 상태 변경에 따른 알림 생성 및 발송 모듈
 * - REVIEW #11: 트랜잭션 성공 후 발송, 목록(pending_uids)이 진실 원천이며 실패는 로그 기록
 * - REVIEW #12: 발송 전 모든 수신자의 company_code 검증 (타사 유출 원천 차단)
 */
export function buildApprovalNotice(
  event: 'CREATE' | 'STEP_ADVANCE' | 'COMPLETED' | 'REJECTED',
  params: {
    docId: string;
    collectionName: string;
    title: string;
    recipients: string[];
    actorUid?: string;
    reason?: string;
  }
): ApprovalNoticePayload {
  const targetRecipients = (params.recipients || [])
    .filter((uid) => Boolean(uid) && uid !== params.actorUid);

  return {
    event,
    docId: params.docId,
    collectionName: params.collectionName,
    title: params.title || '결재 문서',
    recipients: Array.from(new Set(targetRecipients)),
    actorUid: params.actorUid,
    reason: params.reason,
  };
}

export async function sendApprovalNotices(
  firestore: any,
  company_code: string,
  notices: ApprovalNoticePayload[]
): Promise<void> {
  if (!notices || notices.length === 0 || !company_code) {
    return;
  }

  await new Promise((resolve) => setTimeout(resolve, 0));

  for (const notice of notices) {
    try {
      if (!notice.recipients || notice.recipients.length === 0) continue;

      const expandedRecipients: string[] = [...notice.recipients];
      for (const rUid of notice.recipients) {
        try {
          const proxyUids = await getActiveProxyUids(firestore, company_code, rUid);
          if (Array.isArray(proxyUids) && proxyUids.length > 0) {
            expandedRecipients.push(...proxyUids);
          }
        } catch (e) {
          console.warn(`[approvalNotify] Failed to get active proxies for ${rUid}:`, e);
        }
      }
      const uniqueRecipients = Array.from(new Set(expandedRecipients));

      // REVIEW #12: 수신자 회사 소속 검증
      const verifiedRecipients: string[] = [];
      for (const rUid of uniqueRecipients) {
        try {
          const userDoc = await firestore?.collection?.('Users')?.doc?.(rUid)?.get?.();
          if (userDoc?.exists && userDoc?.data?.()?.company_code === company_code) {
            verifiedRecipients.push(rUid);
          } else {
            console.warn(`[approvalNotify] Recipient ${rUid} not in company ${company_code}. Notice skipped.`);
          }
        } catch (e) {
          console.warn(`[approvalNotify] Failed to verify user ${rUid}:`, e);
        }
      }

      if (verifiedRecipients.length === 0) continue;

      let title = '';
      let message = '';
      let type: 'INFO' | 'SUCCESS' | 'WARNING' = 'INFO';

      switch (notice.event) {
        case 'CREATE':
        case 'STEP_ADVANCE':
          title = `[결재 요청] ${notice.title}`;
          message = '새로운 결재 문서가 도착했습니다. 승인 또는 반려를 진행해 주세요.';
          type = 'INFO';
          break;
        case 'COMPLETED':
          title = `[결재 완료] ${notice.title}`;
          message = '상신하신 결재 문서가 최종 승인되었습니다.';
          type = 'SUCCESS';
          break;
        case 'REJECTED':
          title = `[결재 반려] ${notice.title}`;
          message = notice.reason ? `사유: ${notice.reason}` : '상신하신 결재 문서가 반려되었습니다.';
          type = 'WARNING';
          break;
      }

      const link = `/mobile/approval?c=${encodeURIComponent(notice.collectionName)}&id=${encodeURIComponent(notice.docId)}`;

      await NotificationTriggerService.sendNotification(company_code, {
        title,
        message,
        type,
        link,
        recipients: verifiedRecipients,
      });
    } catch (err) {
      // REVIEW #11: 실패는 기록만
      console.warn('[approvalNotify] Failed to send approval notice:', err);
    }
  }
}
