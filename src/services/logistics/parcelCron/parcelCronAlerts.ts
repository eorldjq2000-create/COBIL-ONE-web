import { NotificationTriggerService } from '@/services/notification-trigger.service';

export interface AlertDeps {
  sendNotification?: (
    company_code: string,
    payload: {
      title: string;
      message: string;
      type: 'INFO' | 'WARNING' | 'ERROR' | 'SUCCESS';
      link?: string;
      recipients?: string[];
    },
    transaction?: any
  ) => Promise<void>;
}

function extractLast4(trackingNumber?: string, fallbackId?: string): string {
  if (trackingNumber && trackingNumber.length >= 4) {
    return trackingNumber.slice(-4);
  }
  if (trackingNumber && trackingNumber.length > 0) {
    return trackingNumber;
  }
  if (fallbackId && fallbackId.length >= 4) {
    return fallbackId.slice(-4);
  }
  return fallbackId || '';
}

export async function notifyManualRequired(
  cc: string,
  issueId: string,
  trackingNumber?: string,
  deps?: AlertDeps
): Promise<void> {
  const sender = deps?.sendNotification || NotificationTriggerService.sendNotification;
  const last4 = extractLast4(trackingNumber, issueId);
  try {
    await sender(cc, {
      title: '[택배] 송장 수동 처리 필요',
      message: `운송장 (...${last4}) 수동 처리가 필요합니다.`,
      type: 'WARNING',
      link: '/logistics/shipments',
    });
  } catch {
    console.error('[parcel-cron] notify failed', 'manual_required');
  }
}

export async function notifyOrphanFound(
  cc: string,
  issueId: string,
  trackingNumber?: string,
  deps?: AlertDeps
): Promise<void> {
  const sender = deps?.sendNotification || NotificationTriggerService.sendNotification;
  const last4 = extractLast4(trackingNumber, issueId);
  try {
    await sender(cc, {
      title: '[택배] 고아 송장 감지',
      message: `운송장 (...${last4}) 고아 송장이 확인되어 취소를 시도합니다.`,
      type: 'WARNING',
      link: '/logistics/shipments',
    });
  } catch {
    console.error('[parcel-cron] notify failed', 'orphan_found');
  }
}

export async function notifyOrphanGiveUp(
  cc: string,
  issueId: string,
  trackingNumber?: string,
  deps?: AlertDeps
): Promise<void> {
  const sender = deps?.sendNotification || NotificationTriggerService.sendNotification;
  const last4 = extractLast4(trackingNumber, issueId);
  try {
    await sender(cc, {
      title: '[택배] 고아 송장 취소 실패',
      message: `운송장 (...${last4}) 취소 5회 실패로 수동 처리가 필요합니다.`,
      type: 'WARNING',
      link: '/logistics/shipments',
    });
  } catch {
    console.error('[parcel-cron] notify failed', 'orphan_giveup');
  }
}
