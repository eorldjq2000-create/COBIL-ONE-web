import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ getAdminDb: vi.fn(), resolveApproverAuth: vi.fn() }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: mocks.getAdminDb }));
vi.mock('firebase-admin/firestore', () => ({
  FieldValue: { serverTimestamp: vi.fn(() => 'server-timestamp'), arrayUnion: vi.fn((v) => v), increment: vi.fn((v) => v) },
}));
vi.mock('./approvalAuth', () => ({ resolveApproverAuth: mocks.resolveApproverAuth }));

import { processApprovalRequest } from './approvalProcessing';

function setup(docData: any) {
  const tx = {
    get: vi.fn().mockImplementation((ref: any) => {
      if (ref.docId === 'approval_policy') return Promise.resolve({ exists: false, data: () => null });
      if (ref._type === 'Users') {
        return Promise.resolve({ exists: true, data: () => ({ company_code: 'COMP-A', is_approved: true, rank: '사원', role: 'STAFF' }) });
      }
      return Promise.resolve({ exists: true, data: () => docData });
    }),
    update: vi.fn(),
    set: vi.fn(),
  };
  let n = 1;
  const docMock = (col: string, id?: string): any => ({
    _type: col, docId: id || `auto-${n++}`,
    collection: vi.fn((sub: string) => ({ doc: vi.fn((sid?: string) => docMock(sub, sid)) })),
  });
  mocks.getAdminDb.mockReturnValue({
    collection: vi.fn((c: string) => ({ doc: vi.fn((id?: string) => docMock(c, id)) })),
    runTransaction: vi.fn((cb: any) => cb(tx)),
  });
  mocks.resolveApproverAuth.mockResolvedValue({ isMyTurn: true, approverName: 'A', skipReason: '' });
  return tx;
}

const docUpdate = (tx: any) => tx.update.mock.calls.map((c: any[]) => c[1]).find((u: any) => 'approval_line' in u);

describe('결재 처리 — 참여자 목록 누적 (BR-C3)', () => {
  beforeEach(() => vi.clearAllMocks());

  it('다음 단계 진행 → 기존 원소 유지 + 결재선 참여자 포함', async () => {
    const tx = setup({
      status: 'PENDING', requester_uid: 'R', current_step_index: 0, participant_uids: ['OLD', 'R'],
      approval_line: [{ uid: 'A1', status: 'PENDING' }, { uid: 'A2', status: 'PENDING' }],
    });
    await processApprovalRequest('COMP-A', 'Approvals', 'd1', 'A1', 'APPROVED', 'ok');
    const u = docUpdate(tx);
    expect(u.participant_uids).toEqual(expect.arrayContaining(['OLD', 'R', 'A1', 'A2']));
  });

  it('최종 승인 → participant_uids 유지', async () => {
    const tx = setup({
      status: 'PENDING', requester_uid: 'R', current_step_index: 0, participant_uids: ['R', 'X'],
      approval_line: [{ uid: 'A1', status: 'PENDING' }],
    });
    await processApprovalRequest('COMP-A', 'Approvals', 'd1', 'A1', 'APPROVED', 'ok');
    expect(docUpdate(tx).participant_uids).toEqual(expect.arrayContaining(['R', 'X', 'A1']));
  });

  it('반려 → participant_uids 유지(감소 없음)', async () => {
    const tx = setup({
      status: 'PENDING', requester_uid: 'R', current_step_index: 0, participant_uids: ['R', 'GONE'],
      approval_line: [{ uid: 'A1', status: 'PENDING' }],
    });
    await processApprovalRequest('COMP-A', 'Approvals', 'd1', 'A1', 'REJECTED', 'no');
    expect(docUpdate(tx).participant_uids).toEqual(expect.arrayContaining(['R', 'GONE', 'A1']));
  });

  it('휴가신청서(LeaveRequests) → participant_uids 안 씀', async () => {
    const tx = setup({
      status: 'PENDING', requester_uid: 'R', current_step_index: 0,
      approval_line: [{ uid: 'A1', status: 'PENDING' }],
    });
    await processApprovalRequest('COMP-A', 'LeaveRequests', 'd1', 'A1', 'REJECTED', 'no');
    expect(docUpdate(tx)).not.toHaveProperty('participant_uids');
  });
});
