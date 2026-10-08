import { describe, it, expect, vi, beforeEach } from 'vitest';
import { processApprovalRequest } from './approvalProcessing';
import { getAdminDb } from '@/lib/firebase-admin';

const mocks = vi.hoisted(() => ({ emitWebhook: vi.fn(), sendApprovalNotices: vi.fn() }));

vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: vi.fn() }));
vi.mock('@/lib/webhooks/emitWebhook', () => ({ emitWebhook: mocks.emitWebhook }));
vi.mock('./approvalNotify', async (importOriginal) => {
  const actual: any = await importOriginal();
  return { ...actual, sendApprovalNotices: mocks.sendApprovalNotices.mockResolvedValue(undefined) };
});

describe('services/approval/approvalProcessing - Webhook Emission', () => {
  const company_code = 'COMP-A';
  let mockDocData: any;
  let mockUsersMap: Map<string, any>;
  let mockDb: any;

  beforeEach(() => {
    vi.clearAllMocks();
    mockUsersMap = new Map();
    mockUsersMap.set('u_ceo', { user_name: '최대표', rank: '대표', company_code, is_approved: true, role: 'master' });
    mockUsersMap.set('u_approver1', { user_name: '김팀장', rank: '팀장', company_code, is_approved: true, role: 'staff' });
    mockUsersMap.set('u_approver2', { user_name: '이팀장', rank: '팀장', company_code, is_approved: true, role: 'staff' });

    mockDb = {
      collection: (col: string) => ({
        doc: (docId: string) => {
          if (col === 'Users') {
            return { get: vi.fn().mockImplementation(async () => ({ exists: mockUsersMap.has(docId), data: () => mockUsersMap.get(docId) })) };
          }
          if (col === 'Companies') {
            return {
              collection: (subCol: string) => ({
                doc: () => ({
                  get: vi.fn().mockImplementation(async () => subCol === 'Settings' ? { exists: false, data: () => null } : { exists: true, data: () => mockDocData }),
                  update: vi.fn().mockImplementation((updates: any) => { mockDocData = { ...mockDocData, ...updates }; }),
                  set: vi.fn(),
                }),
              }),
            };
          }
          return {};
        },
      }),
      runTransaction: vi.fn((cb: any) => cb({
        get: vi.fn().mockImplementation(async (ref: any) => ref.get()),
        update: vi.fn().mockImplementation((ref: any, updates: any) => { mockDocData = { ...mockDocData, ...updates }; }),
        set: vi.fn(),
      })),
    };
    vi.mocked(getAdminDb).mockReturnValue(mockDb);
  });

  it('1. 단순 승인 → emitWebhook 1회', async () => {
    mockDocData = { status: 'PENDING', requester_uid: 'req1', approval_line: [] };
    const res = await processApprovalRequest(company_code, 'Approvals', 'doc-simple-1', 'u_ceo', 'APPROVED');
    expect(res.success).toBe(true);
    expect(mocks.emitWebhook).toHaveBeenCalledTimes(1);
    expect(mocks.emitWebhook).toHaveBeenCalledWith(
      company_code, 'approval.completed', 'Approvals/doc-simple-1',
      { object: 'approval', id: 'doc-simple-1', collection: 'Approvals', status: 'APPROVED' }
    );
  });

  it('2. 마지막 단계 승인 → emitWebhook 1회', async () => {
    mockDocData = {
      status: 'PENDING', requester_uid: 'req1', current_step_index: 0,
      approval_line: [{ uid: 'u_approver1', name: '김팀장', status: 'PENDING' }],
    };
    const res = await processApprovalRequest(company_code, 'Approvals', 'doc-last-1', 'u_approver1', 'APPROVED');
    expect(res.success).toBe(true);
    expect(mocks.emitWebhook).toHaveBeenCalledTimes(1);
    expect(mocks.emitWebhook).toHaveBeenCalledWith(
      company_code, 'approval.completed', 'Approvals/doc-last-1',
      { object: 'approval', id: 'doc-last-1', collection: 'Approvals', status: 'APPROVED' }
    );
  });

  it('3. 합의(병렬) 마지막 단계 완료 → 2차 승인 시 1회, 1차(일부) 승인 시 0회', async () => {
    mockDocData = {
      status: 'PENDING', requester_uid: 'req1', current_step_index: 0,
      approval_line: [{
        uid: 'u_approver1', name: '합의 단계', status: 'PENDING', mode: 'ALL',
        approvers: [
          { uid: 'u_approver1', name: '김팀장', status: 'PENDING' },
          { uid: 'u_approver2', name: '이팀장', status: 'PENDING' },
        ],
      }],
    };
    const res1 = await processApprovalRequest(company_code, 'Approvals', 'doc-par-1', 'u_approver1', 'APPROVED');
    expect((res1 as any).stepDone).toBe(false);
    expect(mocks.emitWebhook).toHaveBeenCalledTimes(0);

    const res2 = await processApprovalRequest(company_code, 'Approvals', 'doc-par-1', 'u_approver2', 'APPROVED');
    expect((res2 as any).stepDone).toBe(true);
    expect(mocks.emitWebhook).toHaveBeenCalledTimes(1);
  });

  it('4. 단계 진행(중간 단계) → emitWebhook 0회', async () => {
    mockDocData = {
      status: 'PENDING', requester_uid: 'req1', current_step_index: 0,
      approval_line: [{ uid: 'u_approver1', name: '김팀장', status: 'PENDING' }, { uid: 'u_approver2', name: '이팀장', status: 'PENDING' }],
    };
    const res = await processApprovalRequest(company_code, 'Approvals', 'doc-mid-1', 'u_approver1', 'APPROVED');
    expect(res.success).toBe(true);
    expect(mockDocData.status).toBe('PENDING');
    expect(mocks.emitWebhook).not.toHaveBeenCalled();
  });

  it('5. 반려 → emitWebhook 0회', async () => {
    mockDocData = { status: 'PENDING', requester_uid: 'req1', approval_line: [] };
    const res = await processApprovalRequest(company_code, 'Approvals', 'doc-rej-1', 'u_ceo', 'REJECTED', '반려 사유');
    expect(res.success).toBe(true);
    expect(mocks.emitWebhook).not.toHaveBeenCalled();
  });

  it('6. 예약(RESERVE) → emitWebhook 0회', async () => {
    mockDocData = {
      status: 'PENDING', requester_uid: 'req1', current_step_index: 0,
      approval_line: [{ uid: 'u_approver1', name: '김팀장', status: 'PENDING' }, { uid: 'u_approver2', name: '이팀장', status: 'PENDING' }],
    };
    const res = await processApprovalRequest(company_code, 'Approvals', 'doc-res-1', 'u_approver2', 'RESERVE');
    expect(res.success).toBe(true);
    expect(mocks.emitWebhook).not.toHaveBeenCalled();
  });

  it('7. ALREADY_COMPLETED → emitWebhook 0회', async () => {
    mockDocData = {
      status: 'APPROVED', requester_uid: 'req1', current_step_index: 0,
      approval_line: [{
        uid: 'u_approver1', status: 'APPROVED', mode: 'ANY',
        approvers: [{ uid: 'u_approver1', status: 'APPROVED' }, { uid: 'u_approver2', status: 'PENDING' }],
      }],
    };
    const res = await processApprovalRequest(company_code, 'Approvals', 'doc-ac-1', 'u_approver2', 'APPROVED');
    expect((res as any).code).toBe('ALREADY_COMPLETED');
    expect(mocks.emitWebhook).not.toHaveBeenCalled();
  });

  it('8. Workflow_Docs 완료 1회 vs 중간 0회', async () => {
    mockDocData = {
      status: 'IN_PROGRESS', requester_uid: 'req1', current_step_order: 1, total_steps: 2,
      approval_line: [{ stepOrder: 1, approverUid: 'u_approver1', status: 'PENDING' }, { stepOrder: 2, approverUid: 'u_approver2', status: 'PENDING' }],
    };
    const resMid = await processApprovalRequest(company_code, 'Workflow_Docs', 'wf-1', 'u_approver1', 'APPROVED');
    expect((resMid as any).status).not.toBe('COMPLETED');
    expect(mocks.emitWebhook).toHaveBeenCalledTimes(0);

    const resLast = await processApprovalRequest(company_code, 'Workflow_Docs', 'wf-1', 'u_approver2', 'APPROVED');
    expect((resLast as any).status).toBe('COMPLETED');
    expect(mocks.emitWebhook).toHaveBeenCalledTimes(1);
    expect(mocks.emitWebhook).toHaveBeenCalledWith(
      company_code, 'approval.completed', 'Workflow_Docs/wf-1',
      { object: 'approval', id: 'wf-1', collection: 'Workflow_Docs', status: 'COMPLETED' }
    );
  });
});
