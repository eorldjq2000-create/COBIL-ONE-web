import { describe, it, expect, vi, beforeEach } from 'vitest';
import { buildApprovalNotice, sendApprovalNotices } from './approvalNotify';
import { NotificationTriggerService } from '@/services/notification-trigger.service';
import { toKstDateString } from '@/lib/kst';

vi.mock('@/services/notification-trigger.service', () => ({
  NotificationTriggerService: {
    sendNotification: vi.fn().mockResolvedValue(undefined),
  },
}));

describe('services/approval/approvalNotify (proxy delegation)', () => {
  const company_code = 'COMP_NOTIFY';
  const managerUid = 'u_mgr';
  const proxyUid = 'u_proxy';
  const otherCompanyProxyUid = 'u_proxy_other';
  const today = toKstDateString();

  let userDocMap: Record<string, { company_code: string }>;
  let delegationDocs: Array<Record<string, unknown>>;

  const createMockDb = () => ({
    collection: (colName: string) => {
      if (colName === 'Users') {
        return {
          doc: (uid: string) => ({
            get: async () => ({
              exists: Boolean(userDocMap[uid]),
              data: () => userDocMap[uid] || {},
            }),
          }),
        };
      }
      if (colName === 'Companies') {
        return {
          doc: (compCode: string) => ({
            collection: (subName: string) => {
              if (subName === 'ProxyDelegations' && compCode === company_code) {
                return {
                  where: (field1: string, _op1: string, val1: unknown) => ({
                    where: (field2: string, _op2: string, val2: unknown) => ({
                      get: async () => ({
                        docs: delegationDocs
                          .filter((d) => d[field1] === val1 && d[field2] === val2)
                          .map((d) => ({ data: () => d })),
                      }),
                    }),
                  }),
                };
              }
              return { where: () => ({ where: () => ({ get: async () => ({ docs: [] }) }) }) };
            },
          }),
        };
      }
      return {};
    },
  });

  beforeEach(() => {
    vi.clearAllMocks();
    userDocMap = {
      [managerUid]: { company_code },
      [proxyUid]: { company_code },
      [otherCompanyProxyUid]: { company_code: 'OTHER_CORP' },
    };
    delegationDocs = [];
  });

  it('위임자에게 가는 알림이 활성 대리인에게도 1번씩 발송', async () => {
    delegationDocs = [{
      delegator_uid: managerUid, proxy_uid: proxyUid,
      start_date: today, end_date: today, status: 'ACTIVE',
    }];
    const notices = [buildApprovalNotice('CREATE', {
      docId: 'doc_1', collectionName: 'Approvals', title: '신규 기안서', recipients: [managerUid],
    })];

    const db = createMockDb();
    await sendApprovalNotices(db, company_code, notices);

    expect(NotificationTriggerService.sendNotification).toHaveBeenCalledTimes(1);
    expect(NotificationTriggerService.sendNotification).toHaveBeenCalledWith(
      company_code,
      expect.objectContaining({ title: '[결재 요청] 신규 기안서', recipients: [managerUid, proxyUid] })
    );
  });

  it('다른 회사 소속 대리인은 알림 발송 대상에서 제외', async () => {
    delegationDocs = [{
      delegator_uid: managerUid, proxy_uid: otherCompanyProxyUid,
      start_date: today, end_date: today, status: 'ACTIVE',
    }];
    const notices = [buildApprovalNotice('CREATE', {
      docId: 'doc_2', collectionName: 'Approvals', title: '신규 기안서', recipients: [managerUid],
    })];

    const db = createMockDb();
    await sendApprovalNotices(db, company_code, notices);

    expect(NotificationTriggerService.sendNotification).toHaveBeenCalledTimes(1);
    expect(NotificationTriggerService.sendNotification).toHaveBeenCalledWith(
      company_code,
      expect.objectContaining({ title: '[결재 요청] 신규 기안서', recipients: [managerUid] })
    );
  });

  it('위임자와 대리인이 이미 수신자에 포함되어 있어도 1번씩만 발송 (중복 제거)', async () => {
    delegationDocs = [{
      delegator_uid: managerUid, proxy_uid: proxyUid,
      start_date: today, end_date: today, status: 'ACTIVE',
    }];
    const notices = [buildApprovalNotice('CREATE', {
      docId: 'doc_3', collectionName: 'Approvals', title: '신규 기안서', recipients: [managerUid, proxyUid],
    })];

    const db = createMockDb();
    await sendApprovalNotices(db, company_code, notices);

    expect(NotificationTriggerService.sendNotification).toHaveBeenCalledTimes(1);
    expect(NotificationTriggerService.sendNotification).toHaveBeenCalledWith(
      company_code,
      expect.objectContaining({ recipients: [managerUid, proxyUid] })
    );
  });

  it('위임 기간이 지났거나 상태가 REVOKED 인 경우 대리인에게 알림 미발송', async () => {
    delegationDocs = [{
      delegator_uid: managerUid, proxy_uid: proxyUid,
      start_date: '2026-09-01', end_date: '2026-09-10', status: 'ACTIVE',
    }];
    const notices = [buildApprovalNotice('CREATE', {
      docId: 'doc_4', collectionName: 'Approvals', title: '신규 기안서', recipients: [managerUid],
    })];

    const db = createMockDb();
    await sendApprovalNotices(db, company_code, notices);

    expect(NotificationTriggerService.sendNotification).toHaveBeenCalledTimes(1);
    expect(NotificationTriggerService.sendNotification).toHaveBeenCalledWith(
      company_code,
      expect.objectContaining({ recipients: [managerUid] })
    );
  });
});
