import { describe, it, expect, vi, beforeEach } from 'vitest';
import { buildApprovalNotice, sendApprovalNotices } from './approvalNotify';
import { NotificationTriggerService } from '@/services/notification-trigger.service';

vi.mock('@/services/notification-trigger.service', () => ({
  NotificationTriggerService: {
    sendNotification: vi.fn().mockResolvedValue(undefined),
  },
}));

describe('approvalNotify service (REVIEW #11, #12)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('buildApprovalNotice excludes actorUid from recipients', () => {
    const notice = buildApprovalNotice('CREATE', {
      docId: 'doc1',
      collectionName: 'Approvals',
      title: '휴가 신청',
      recipients: ['u1', 'u2', 'actor1'],
      actorUid: 'actor1',
    });

    expect(notice.recipients).toEqual(['u1', 'u2']);
    expect(notice.event).toBe('CREATE');
    expect(notice.title).toBe('휴가 신청');
  });

  it('sendApprovalNotices sends notification only to verified company members (REVIEW #12)', async () => {
    const mockDb = {
      collection: vi.fn((colName: string) => {
        if (colName === 'Users') {
          return {
            doc: vi.fn((uid: string) => ({
              get: vi.fn().mockResolvedValue({
                exists: true,
                data: () => ({
                  company_code: uid === 'u_external' ? 'other_corp' : 'CO_123',
                }),
              }),
            })),
          };
        }
        return {};
      }),
    };

    const notices = [
      buildApprovalNotice('CREATE', {
        docId: 'doc_100',
        collectionName: 'Approvals',
        title: '신규 장비 구매',
        recipients: ['u_valid1', 'u_external', 'u_valid2'],
        actorUid: 'u_actor',
      }),
    ];

    await sendApprovalNotices(mockDb, 'CO_123', notices);

    expect(NotificationTriggerService.sendNotification).toHaveBeenCalledTimes(1);
    expect(NotificationTriggerService.sendNotification).toHaveBeenCalledWith(
      'CO_123',
      expect.objectContaining({
        title: '[결재 요청] 신규 장비 구매',
        recipients: ['u_valid1', 'u_valid2'],
        link: '/mobile/approval?c=Approvals&id=doc_100',
      })
    );
  });

  it('sendApprovalNotices does not throw when sending fails (REVIEW #11)', async () => {
    vi.mocked(NotificationTriggerService.sendNotification).mockRejectedValueOnce(
      new Error('FCM Network error')
    );

    const mockDb = {
      collection: vi.fn(() => ({
        doc: vi.fn(() => ({
          get: vi.fn().mockResolvedValue({
            exists: true,
            data: () => ({ company_code: 'CO_123' }),
          }),
        })),
      })),
    };

    const notices = [
      buildApprovalNotice('COMPLETED', {
        docId: 'doc_200',
        collectionName: 'Approvals',
        title: '지출결의서 완료',
        recipients: ['requester_1'],
      }),
    ];

    await expect(sendApprovalNotices(mockDb, 'CO_123', notices)).resolves.not.toThrow();
  });
});
