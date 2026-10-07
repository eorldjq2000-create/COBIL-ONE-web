import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ getAdminDb: vi.fn() }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: mocks.getAdminDb }));
vi.mock('firebase-admin/firestore', () => ({
  FieldValue: { serverTimestamp: vi.fn(() => 'server-timestamp') },
}));
vi.mock('@/services/leave/prepareLeaveRequest', () => ({
  prepareLeaveRequest: vi.fn().mockResolvedValue({
    data: {
      employee_name: '홍길동', type: 'ANNUAL', leave_bucket: 'ANNUAL', leave_hours: 8,
      start_date: '2026-10-10', end_date: '2026-10-10', reason: '휴식', holiday_check: null,
    },
  }),
}));

import { createApprovalRequest } from './approvalCreation';

// 기안자 Users 문서(branch_uid)만 다르게 주는 목. 생성은 idempotency_key 없이 .add 경로.
function dbWith(userDoc: any) {
  const addMock = vi.fn().mockResolvedValue({ id: 'new-doc' });
  const collNames: string[] = [];
  mocks.getAdminDb.mockReturnValue({
    collection: vi.fn((name: string) => {
      if (name === 'Users') {
        return {
          where: vi.fn().mockReturnThis(), limit: vi.fn().mockReturnThis(),
          get: vi.fn().mockResolvedValue({ empty: true, docs: [] }),
          doc: vi.fn(() => ({ get: vi.fn().mockResolvedValue({ exists: userDoc !== null, data: () => userDoc }) })),
        };
      }
      return {
        doc: vi.fn(() => ({
          get: vi.fn().mockResolvedValue({ exists: true, data: () => ({}) }),
          collection: vi.fn((sub: string) => {
            collNames.push(sub);
            return {
              where: vi.fn().mockReturnThis(), limit: vi.fn().mockReturnThis(),
              get: vi.fn().mockResolvedValue({ empty: true, docs: [] }), add: addMock,
            };
          }),
        })),
      };
    }),
  });
  return { addMock, collNames };
}

const line = [{ uid: 'A1' }, { approverUid: 'A2' }];

describe('결재 생성 — 작성자 지점·참여자 서버 기록 (BR-C3)', () => {
  beforeAll(async () => {
    await import('@/services/budget/expenseBudgetGate');
  }, 30000);
  beforeEach(() => vi.clearAllMocks());

  it('작성자 branch_uid B1 → 문서 branch_uid B1, participant_uids = 기안자+결재선', async () => {
    const { addMock } = dbWith({ company_code: 'COMP-A', branch_uid: 'B1' });
    await createApprovalRequest('COMP-A', { title: '기안', approval_line: line }, 'R1');
    const data = addMock.mock.calls[0][0];
    expect(data.branch_uid).toBe('B1');
    expect(data.participant_uids).toEqual(['A1', 'A2', 'R1']);
  });

  it('작성자 지점 없음 → HQ', async () => {
    const { addMock } = dbWith({ company_code: 'COMP-A' });
    await createApprovalRequest('COMP-A', { title: '기안', approval_line: line }, 'R1');
    expect(addMock.mock.calls[0][0].branch_uid).toBe('HQ');
  });

  it('payload 의 participant_uids·branch_uid 는 무시(서버 값)', async () => {
    const { addMock } = dbWith({ company_code: 'COMP-A', branch_uid: 'B1' });
    await createApprovalRequest('COMP-A', {
      title: '기안', approval_line: line, participant_uids: ['attacker'], branch_uid: 'B2',
    }, 'R1');
    const data = addMock.mock.calls[0][0];
    expect(data.branch_uid).toBe('B1');
    expect(data.participant_uids).not.toContain('attacker');
  });

  it('다른 필드는 그대로 — 두 필드만 추가된다', async () => {
    const { addMock } = dbWith({ company_code: 'COMP-A', branch_uid: 'B1' });
    await createApprovalRequest('COMP-A', { title: '기안', approval_line: line }, 'R1');
    const data = addMock.mock.calls[0][0];
    expect(data).toMatchObject({ title: '기안', requester_uid: 'R1', uid: 'R1', status: 'PENDING', approval_line: line });
    const keys = Object.keys(data);
    expect(keys[keys.length - 2]).toBe('branch_uid');
    expect(keys[keys.length - 1]).toBe('participant_uids');
  });

  it('휴가신청서(LeaveRequests) → 두 필드 없음', async () => {
    const { addMock, collNames } = dbWith({ company_code: 'COMP-A', branch_uid: 'B1' });
    await createApprovalRequest('COMP-A', { doc_type: '휴가신청서', title: '휴가', approval_line: [{ uid: 'A1' }] }, 'R1');
    expect(collNames).toContain('LeaveRequests');
    const data = addMock.mock.calls[0][0];
    expect(data).not.toHaveProperty('branch_uid');
    expect(data).not.toHaveProperty('participant_uids');
  });
});
