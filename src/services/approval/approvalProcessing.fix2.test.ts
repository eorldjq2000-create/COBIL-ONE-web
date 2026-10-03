import { describe, it, expect, vi, beforeEach } from 'vitest';
import { processApprovalRequest } from './approvalProcessing';
import { getAdminDb } from '@/lib/firebase-admin';
import * as expenseDocModule from './expenseDoc';
import { NotificationTriggerService } from '@/services/notification-trigger.service';

vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: vi.fn() }));
vi.mock('./expenseDoc', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./expenseDoc')>();
  return {
    ...actual,
    isExpenseDoc: vi.fn((data: any) => Boolean(data?.is_expense_doc)),
    postApprovedExpenseJournal: vi.fn(async (_db, _t, _comp, _data, _uid, _docId, posted) => {
      posted.push({ department_id: 'd1', account_code: '80100', date: '2026-10-03', amount: 50000 });
    }),
  };
});
vi.mock('@/services/notification-trigger.service', () => ({
  NotificationTriggerService: { sendNotification: vi.fn().mockResolvedValue({ success: true }) },
}));
vi.mock('@/services/budget/expenseBudgetGate', () => ({
  notifyBudgetCrossing: vi.fn().mockResolvedValue(undefined),
}));

describe('approvalProcessing attempt 2 (fix2)', () => {
  const company_code = 'COMP-FIX2';
  const docId = 'doc-fix2-1';
  let mockDocData: any;
  let mockUsersMap: Map<string, any>;
  let mockDb: any;

  beforeEach(() => {
    vi.clearAllMocks();
    mockUsersMap = new Map([
      ['u_app1', { user_name: '합의자1', rank: '과장', company_code, is_approved: true, role: 'staff' }],
      ['u_app2', { user_name: '합의자2', rank: '차장', company_code, is_approved: true, role: 'staff' }],
      ['u_drafter', { user_name: '기안자', rank: '사원', company_code, is_approved: true, role: 'staff' }],
      ['u_ceo', { user_name: '최대표', rank: '대표', company_code, is_approved: true, role: 'master' }],
    ]);

    mockDocData = {
      id: docId, doc_type: '지출결의서', title: '비품 지출', is_expense_doc: true,
      requester_uid: 'u_drafter', status: 'PENDING', current_step_index: 0,
      approval_line: [{
        uid: 'u_app1', name: '합의 단계', rank: '합의', status: 'PENDING', mode: 'ALL',
        approvers: [
          { uid: 'u_app1', name: '합의자1', rank: '과장', status: 'PENDING' },
          { uid: 'u_app2', name: '합의자2', rank: '차장', status: 'PENDING' },
        ],
      }],
    };

    mockDb = {
      collection: (col: string) => ({
        doc: (id: string) => {
          if (col === 'Users') {
            return { get: vi.fn(async () => { const u = mockUsersMap.get(id); return { exists: Boolean(u), data: () => u }; }) };
          }
          if (col === 'Companies') {
            return {
              collection: (subCol: string) => ({
                doc: () => ({
                  get: vi.fn(async () => ({ exists: subCol !== 'Settings', data: () => subCol === 'Settings' ? null : JSON.parse(JSON.stringify(mockDocData)) })),
                  update: vi.fn((up: any) => { mockDocData = { ...mockDocData, ...up }; }),
                  set: vi.fn(),
                }),
              }),
            };
          }
          return {};
        },
      }),
      runTransaction: vi.fn(async (cb: any) => {
        const tx = {
          get: vi.fn(async (ref: any) => ref.get()),
          update: vi.fn((_ref: any, up: any) => { mockDocData = { ...mockDocData, ...up }; }),
          set: vi.fn(),
        };
        return cb(tx);
      }),
    };

    vi.mocked(getAdminDb).mockReturnValue(mockDb);
  });

  it('handles concurrent ALL approvals with transaction retry: 2 approvals, 1 journal, 1 notice', async () => {
    // 1st approver approves
    const res1 = await processApprovalRequest(company_code, 'Approvals', docId, 'u_app1', 'APPROVED', '1차 합의');
    expect(res1.success).toBe(true);
    expect('stepDone' in res1 && res1.stepDone).toBe(false);
    expect(mockDocData.status).toBe('PENDING');
    expect(expenseDocModule.postApprovedExpenseJournal).toHaveBeenCalledTimes(0);

    // 2nd approver transaction runs with simulated retry on conflict
    mockDb.runTransaction = vi.fn(async (cb: any) => {
      const staleDoc = {
        ...mockDocData, status: 'PENDING',
        approval_line: [{
          ...mockDocData.approval_line[0], status: 'PENDING',
          approvers: [
            { uid: 'u_app1', name: '합의자1', rank: '과장', status: 'PENDING' },
            { uid: 'u_app2', name: '합의자2', rank: '차장', status: 'PENDING' },
          ],
        }],
      };
      const staleTx = {
        get: vi.fn(async (ref: any) => {
          const res = await ref.get();
          return (ref.id === docId || res.data()?.doc_type) ? { exists: true, data: () => JSON.parse(JSON.stringify(staleDoc)) } : res;
        }),
        update: vi.fn(),
        set: vi.fn(),
      };
      await cb(staleTx);

      const freshTx = {
        get: vi.fn(async (ref: any) => {
          const res = await ref.get();
          return (ref.id === docId || res.data()?.doc_type) ? { exists: true, data: () => JSON.parse(JSON.stringify(mockDocData)) } : res;
        }),
        update: vi.fn((_ref: any, up: any) => { mockDocData = { ...mockDocData, ...up }; }),
        set: vi.fn(),
      };
      return cb(freshTx);
    });

    const res2 = await processApprovalRequest(company_code, 'Approvals', docId, 'u_app2', 'APPROVED', '2차 합의');

    expect(res2.success).toBe(true);
    expect('status' in res2 && res2.status).toBe('APPROVED');
    expect(mockDocData.status).toBe('APPROVED');

    const approvers = mockDocData.approval_line[0].approvers;
    expect(approvers[0].status).toBe('APPROVED');
    expect(approvers[1].status).toBe('APPROVED');

    expect(expenseDocModule.postApprovedExpenseJournal).toHaveBeenCalledTimes(1);
    expect(NotificationTriggerService.sendNotification).toHaveBeenCalledTimes(1);
  });

  it('rejects approval on already REJECTED doc with 400 (HEAD parity)', async () => {
    mockDocData.status = 'REJECTED';
    await expect(processApprovalRequest(company_code, 'Approvals', docId, 'u_app1', 'APPROVED'))
      .rejects.toThrow('이미 처리 완료된 결재 문서입니다.');
  });

  it('short-circuits completed ANY step with 200 ALREADY_COMPLETED when doc is APPROVED', async () => {
    mockDocData.status = 'APPROVED';
    mockDocData.approval_line = [{
      mode: 'ANY', status: 'APPROVED',
      approvers: [
        { uid: 'u_app1', status: 'APPROVED' },
        { uid: 'u_app2', status: 'SKIPPED_BY_ANY' },
      ],
    }];
    const res = await processApprovalRequest(company_code, 'Approvals', docId, 'u_app2', 'APPROVED');
    expect('code' in res && res.code).toBe('ALREADY_COMPLETED');
    expect(res.success).toBe(true);
  });

  it('throws 400 DOCUMENT_TOO_LARGE when updated doc exceeds 900KB', async () => {
    const hugeComment = 'A'.repeat(910 * 1024);
    await expect(processApprovalRequest(company_code, 'Approvals', docId, 'u_app1', 'APPROVED', hugeComment))
      .rejects.toThrow('문서 전체 크기가 제한(900KB)을 초과했습니다.');
  });

  it('throws 400 when rejection comment is empty under REQUIRE_COMMENT_ON_REJECT', async () => {
    await expect(processApprovalRequest(company_code, 'Approvals', docId, 'u_app1', 'REJECTED', '   '))
      .rejects.toThrow('반려 시 의견 작성이 필수입니다.');
  });
});
