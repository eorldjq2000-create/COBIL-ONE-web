import { describe, it, expect, vi, beforeEach } from 'vitest';
import { withdrawApprovalRequest, resubmitApprovalRequest, ApprovalWithdrawError } from './approvalWithdraw';
import { getAdminDb } from '@/lib/firebase-admin';

vi.mock('@/lib/firebase-admin', () => ({
  getAdminDb: vi.fn(),
}));

describe('approvalWithdraw AP-1 (Parallel step withdraw & resubmit)', () => {
  const company_code = 'COMP-W1';
  const requesterUid = 'user-req';
  let mockDocData: any;
  let mockDb: any;

  beforeEach(() => {
    vi.clearAllMocks();

    mockDocData = {
      id: 'doc-wd-1',
      doc_type: '기안서',
      title: '합의 회수 테스트',
      requester_uid: requesterUid,
      status: 'PENDING',
      current_step_index: 0,
      approval_line: [
        {
          uid: 'u1',
          name: '합의 1단계',
          rank: '합의',
          status: 'PENDING',
          mode: 'ALL',
          approvers: [
            { uid: 'u1', name: '김합의', status: 'PENDING' },
            { uid: 'u2', name: '이합의', status: 'PENDING' },
          ],
        },
      ],
    };

    mockDb = {
      collection: vi.fn(() => ({
        doc: vi.fn(() => ({
          collection: vi.fn(() => ({
            doc: vi.fn(() => ({
              get: vi.fn().mockResolvedValue({
                exists: true,
                data: () => mockDocData,
              }),
            })),
          })),
        })),
      })),
      runTransaction: vi.fn(async (cb: any) => {
        const tx = {
          get: vi.fn().mockResolvedValue({
            exists: true,
            data: () => mockDocData,
          }),
          update: vi.fn().mockImplementation((_ref: any, updates: any) => {
            mockDocData = { ...mockDocData, ...updates };
          }),
          set: vi.fn(),
        };
        return cb(tx);
      }),
    };

    vi.mocked(getAdminDb).mockReturnValue(mockDb);
  });

  it('allows withdrawal when all parallel approvers are PENDING', async () => {
    const res = await withdrawApprovalRequest(
      company_code, 'Approvals', 'doc-wd-1', requesterUid, '회수합니다'
    );

    expect(res.success).toBe(true);
    expect(res.status).toBe('WITHDRAWN');
    expect(mockDocData.status).toBe('WITHDRAWN');
    expect(mockDocData.pending_uids).toEqual([]);
  });

  it('blocks withdrawal with 409 ALREADY_IN_REVIEW if any parallel approver has acted', async () => {
    mockDocData.approval_line[0].approvers[0].status = 'APPROVED';
    mockDocData.approval_line[0].approvers[0].actedAt = '2026-10-03T10:00:00Z';

    await expect(
      withdrawApprovalRequest(company_code, 'Approvals', 'doc-wd-1', requesterUid)
    ).rejects.toThrowError(ApprovalWithdrawError);

    try {
      await withdrawApprovalRequest(company_code, 'Approvals', 'doc-wd-1', requesterUid);
    } catch (err: unknown) {
      const e = err as ApprovalWithdrawError;
      expect(e.status).toBe(409);
      expect(e.code).toBe('ALREADY_IN_REVIEW');
    }
  });

  it('resubmits document and completely resets all parallel approvers to PENDING', async () => {
    mockDocData.status = 'REJECTED';
    mockDocData.approval_line[0].status = 'REJECTED';
    mockDocData.approval_line[0].approvers[0].status = 'APPROVED';
    mockDocData.approval_line[0].approvers[0].stamp_url = 'data:sig1';
    mockDocData.approval_line[0].approvers[1].status = 'REJECTED';
    mockDocData.approval_line[0].approvers[1].comment = '반려의견';
    mockDocData.approval_line[0].decision_kind = 'OVERRIDE_REJECT';

    const res = await resubmitApprovalRequest(
      company_code, 'Approvals', 'doc-wd-1', requesterUid, { title: '보완된 기안' }
    );

    expect(res.success).toBe(true);
    expect(res.status).toBe('PENDING');
    expect(mockDocData.status).toBe('PENDING');
    expect(mockDocData.current_step_index).toBe(0);
    expect(mockDocData.pending_uids).toEqual(['u1', 'u2']);

    const step = mockDocData.approval_line[0];
    expect(step.status).toBe('PENDING');
    expect(step.decision_kind).toBeUndefined();
    expect(step.approvers[0].status).toBe('PENDING');
    expect(step.approvers[0].stamp_url).toBeUndefined();
    expect(step.approvers[1].status).toBe('PENDING');
    expect(step.approvers[1].comment).toBeUndefined();
  });
});
