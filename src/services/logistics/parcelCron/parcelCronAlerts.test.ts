import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  notifyManualRequired,
  notifyOrphanFound,
  notifyOrphanGiveUp,
} from './parcelCronAlerts';
import { NotificationTriggerService } from '@/services/notification-trigger.service';

describe('parcelCronAlerts', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('notifyManualRequired: 문구에 전체 운송장 번호 없고 끝 4자리만 포함, 수령인 없음', async () => {
    const fullTracking = '689123456789';
    let sentPayload: any = null;
    const sendNotificationMock = vi.fn().mockImplementation(async (_cc, payload) => {
      sentPayload = payload;
    });

    await notifyManualRequired('CO01', 'iss_123456', fullTracking, {
      sendNotification: sendNotificationMock,
    });

    expect(sendNotificationMock).toHaveBeenCalledTimes(1);
    expect(sentPayload).not.toBeNull();
    expect(sentPayload.type).toBe('WARNING');
    expect(sentPayload.link).toBe('/logistics/shipments');
    expect(sentPayload.message).toContain('6789');
    expect(sentPayload.message).not.toContain(fullTracking);
    expect(sentPayload.message).not.toContain('홍길동');
    expect(sentPayload.recipients).toBeUndefined();
  });

  it('notifyOrphanFound: 문구에 끝 4자리 포함 및 WARNING 타입', async () => {
    const fullTracking = '987654321098';
    let sentPayload: any = null;
    const sendNotificationMock = vi.fn().mockImplementation(async (_cc, payload) => {
      sentPayload = payload;
    });

    await notifyOrphanFound('CO01', 'iss_999999', fullTracking, {
      sendNotification: sendNotificationMock,
    });

    expect(sendNotificationMock).toHaveBeenCalledTimes(1);
    expect(sentPayload.type).toBe('WARNING');
    expect(sentPayload.link).toBe('/logistics/shipments');
    expect(sentPayload.message).toContain('1098');
    expect(sentPayload.message).not.toContain(fullTracking);
  });

  it('notifyOrphanGiveUp: 문구에 끝 4자리 포함 및 WARNING 타입', async () => {
    const fullTracking = '112233445566';
    let sentPayload: any = null;
    const sendNotificationMock = vi.fn().mockImplementation(async (_cc, payload) => {
      sentPayload = payload;
    });

    await notifyOrphanGiveUp('CO01', 'iss_888888', fullTracking, {
      sendNotification: sendNotificationMock,
    });

    expect(sendNotificationMock).toHaveBeenCalledTimes(1);
    expect(sentPayload.type).toBe('WARNING');
    expect(sentPayload.link).toBe('/logistics/shipments');
    expect(sentPayload.message).toContain('5566');
    expect(sentPayload.message).not.toContain(fullTracking);
  });

  it('sendNotification 실패 시 오류 삼킴 및 정해진 로그만 출력', async () => {
    const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const sendNotificationMock = vi.fn().mockRejectedValue(new Error('Network error'));

    await expect(
      notifyManualRequired('CO01', 'iss_err', '12345678', {
        sendNotification: sendNotificationMock,
      })
    ).resolves.toBeUndefined();

    expect(consoleErrorSpy).toHaveBeenCalledWith('[parcel-cron] notify failed', 'manual_required');
    consoleErrorSpy.mockRestore();
  });

  it('NotificationTriggerService 기본 호출 실패 시에도 오류 삼킴', async () => {
    const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const serviceSpy = vi.spyOn(NotificationTriggerService, 'sendNotification').mockRejectedValue(new Error('DB failure'));

    await expect(
      notifyOrphanFound('CO01', 'iss_def', '12345678')
    ).resolves.toBeUndefined();

    expect(consoleErrorSpy).toHaveBeenCalledWith('[parcel-cron] notify failed', 'orphan_found');
    serviceSpy.mockRestore();
    consoleErrorSpy.mockRestore();
  });
});
