import { describe, it, expect, vi, beforeEach } from 'vitest';
import { processApprovalRequest } from './approvalProcessing';
import { getAdminDb } from '@/lib/firebase-admin';

vi.mock('@/lib/firebase-admin', () => ({
  getAdminDb: vi.fn(),
}));

describe('approvalProcessing AP-1 (Parallel, Concurrent & Overrides)', () => {
  const company_code = 'COMP-AP1';
  let mockDocData: any;
  let mockUsersMap: Map<string, any>;
  let mockDb: any;

  beforeEach(() => {
    vi.clearAllMocks();
    mockUsersMap = new Map();

    mockUsersMap.set('u_approver1', {
      user_name: '김팀장', rank: '팀장', company_code, is_approved: true, role: 'staff'
    });
    mockUsersMap.set('u_approver2', {
      user_name: '이팀장', rank: '팀장', company_code, is_approved: true, role: 'staff'
    });
    mockUsersMap.set('u_approver3', {
      user_name: '박팀장', rank: '팀장', company_code, is_approved: true, role: 'staff'
    });
    mockUsersMap.set('u_ceo', {
      user_name: '최대표', rank: '대표', company_code, is_approved: true, role: 'master'
    });

    mockDocData = {
      id: 'doc-par-1',
      doc_type: '기안서',
      title: '합의 결재 문서',
      requester_uid: 'u_drafter',
      status: 'PENDING',
      current_step_index: 0,
      approval_line: [
        {
          uid: 'u_approver1',
          name: '합의 1단계',
          rank: '합의',
          status: 'PENDING',
          mode: 'ALL',
          approvers: [
            { uid: 'u_approver1', name: '김팀장', rank: '팀장', status: 'PENDING' },
            { uid: 'u_approver2', name: '이팀장', rank: '팀장', status: 'PENDING' },
          ],
        },
      ],
    };

    mockDb = {
      collection: (col: string) => ({
        doc: (docId: string) => {
          if (col === 'Users') {
            return {
              get: vi.fn().mockImplementation(async () => {
                const u = mockUsersMap.get(docId);
                return { exists: Boolean(u), data: () => u };
              }),
            };
          }
          if (col === 'Companies') {
            return {
              collection: (subCol: string) => ({
                doc: (_subDocId: string) => ({
                  get: vi.fn().mockImplementation(async () => {
                    if (subCol === 'Settings') return { exists: false, data: () => null };
                    return { exists: true, data: () => mockDocData };
                  }),
                  update: vi.fn().mockImplementation((updates: any) => {
                    mockDocData = { ...mockDocData, ...updates };
                  }),
                  set: vi.fn(),
                }),
              }),
            };
          }
          return {};
        },
      }),
      runTransaction: vi.fn((cb: any) => {
        const tx = {
          get: vi.fn().mockImplementation(async (ref: any) => {
            return ref.get();
          }),
          update: vi.fn().mockImplementation((ref: any, updates: any) => {
            mockDocData = { ...mockDocData, ...updates };
          }),
          set: vi.fn(),
        };
        return cb(tx);
      }),
    };

    vi.mocked(getAdminDb).mockReturnValue(mockDb);
  });

  it('ALL mode: step completes and doc APPROVED when all approvers approve', async () => {
    // 1st approval
    const res1 = await processApprovalRequest(
      company_code, 'Approvals', 'doc-par-1', 'u_approver1', 'APPROVED', '1차 승인'
    );
    expect((res1 as Record<string, unknown>).stepDone).toBe(false);
    expect(mockDocData.status).toBe('PENDING');
    expect(mockDocData.approval_line[0].approvers[0].status).toBe('APPROVED');
    expect(mockDocData.pending_uids).toEqual(['u_approver2']);

    // 2nd approval
    const res2 = await processApprovalRequest(
      company_code, 'Approvals', 'doc-par-1', 'u_approver2', 'APPROVED', '2차 승인'
    );
    expect((res2 as Record<string, unknown>).stepDone).toBe(true);
    expect(mockDocData.status).toBe('APPROVED');
    expect(mockDocData.approval_line[0].status).toBe('APPROVED');
    expect(mockDocData.content_hash).toBeDefined();
    expect(mockDocData.pending_uids).toEqual([]);
  });

  it('ANY mode: first approver completes step and second approver receives 200 ALREADY_COMPLETED (REVIEW #18)', async () => {
    mockDocData.approval_line[0].mode = 'ANY';

    const res1 = await processApprovalRequest(
      company_code, 'Approvals', 'doc-par-1', 'u_approver1', 'APPROVED', 'ANY 승인'
    );
    expect((res1 as Record<string, unknown>).stepDone).toBe(true);
    expect(mockDocData.status).toBe('APPROVED');
    expect(mockDocData.approval_line[0].approvers[1].status).toBe('SKIPPED');
    expect(mockDocData.approval_line[0].approvers[1].skip_reason).toBe('SKIPPED_BY_ANY');

    // 2nd approver tries to approve already completed ANY step
    const res2 = await processApprovalRequest(
      company_code, 'Approvals', 'doc-par-1', 'u_approver2', 'APPROVED', '뒤늦은 승인'
    );
    expect(res2.success).toBe(true);
    expect((res2 as Record<string, unknown>).code).toBe('ALREADY_COMPLETED');
  });

  it('1 member rejection immediately marks document REJECTED', async () => {
    const res = await processApprovalRequest(
      company_code, 'Approvals', 'doc-par-1', 'u_approver1', 'REJECTED', '반려 사유'
    );
    expect((res as Record<string, unknown>).status).toBe('REJECTED');
    expect(mockDocData.status).toBe('REJECTED');
    expect(mockDocData.pending_uids).toEqual([]);
  });

  it('representative can override approve parallel step (REVIEW #16)', async () => {
    const res = await processApprovalRequest(
      company_code, 'Approvals', 'doc-par-1', 'u_ceo', 'APPROVED', '대표 직권 승인'
    );
    expect((res as Record<string, unknown>).status).toBe('APPROVED');
    expect(mockDocData.status).toBe('APPROVED');
    expect(mockDocData.approval_line[0].status).toBe('SKIPPED');
    expect(mockDocData.approval_line[0].skip_reason).toBe('대표 직권승인');
  });

  it('signature data url exceeding 200KB throws 400 SIGNATURE_TOO_LARGE (REVIEW #7)', async () => {
    const largeSig = 'data:image/png;base64,' + 'A'.repeat(210 * 1024);
    await expect(
      processApprovalRequest(
        company_code, 'Approvals', 'doc-par-1', 'u_approver1', 'APPROVED', '서명 승인',
        false, undefined, largeSig
      )
    ).rejects.toThrowError('서명 데이터 크기가 제한(200KB)을 초과했습니다.');
  });
});
