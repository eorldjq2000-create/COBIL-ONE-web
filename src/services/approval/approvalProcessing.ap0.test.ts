import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  getAdminDb: vi.fn(),
  resolveApproverAuth: vi.fn(),
}));

vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: mocks.getAdminDb }));
vi.mock('firebase-admin/firestore', () => ({
  FieldValue: {
    serverTimestamp: vi.fn(() => 'server-timestamp'),
    arrayUnion: vi.fn((v) => v),
    increment: vi.fn((v) => v),
  },
}));
vi.mock('./approvalAuth', () => ({ resolveApproverAuth: mocks.resolveApproverAuth }));

import { processApprovalRequest } from './approvalProcessing';
import { createApprovalRequest } from './approvalCreation';

describe('approvalProcessing (AP-0)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  const setupMockTx = (docData: Record<string, unknown>, userData?: Record<string, unknown>) => {
    let writeCount = 0;
    const mockTransaction = {
      get: vi.fn().mockImplementation((ref: { docId?: string; _type?: string }) => {
        if (ref.docId === 'approval_policy') {
          return Promise.resolve({ exists: false, data: () => null });
        }
        if (ref._type === 'Users') {
          return Promise.resolve({
            exists: true,
            data: () => userData || {
              company_code: 'COMP-A',
              is_approved: true,
              rank: '대표',
              role: 'master',
              user_name: '대표자',
            },
          });
        }
        return Promise.resolve({ exists: true, data: () => docData });
      }),
      update: vi.fn().mockImplementation((_ref: unknown, updateData: Record<string, unknown>) => {
        writeCount++;
        Object.assign(docData, updateData);
      }),
      set: vi.fn().mockImplementation(() => {
        writeCount++;
      }),
    };

    let autoId = 1;
    const createDocMock = (colName: string, docId?: string): Record<string, unknown> => ({
      _type: colName,
      docId: docId || `mock-${colName}-${autoId++}`,
      collection: vi.fn((subCol: string) => ({
        doc: vi.fn((subDocId?: string) => createDocMock(subCol, subDocId)),
      })),
      get: vi.fn().mockResolvedValue({
        empty: true,
        docs: [],
        exists: true,
        data: () => ({ company_code: 'COMP-A', is_approved: true }),
      }),
      where: vi.fn().mockReturnThis(),
      limit: vi.fn().mockReturnThis(),
    });

    mocks.getAdminDb.mockReturnValue({
      collection: vi.fn((colName: string) => ({
        doc: vi.fn((docId?: string) => createDocMock(colName, docId)),
        where: vi.fn().mockReturnValue({
          limit: vi.fn().mockReturnValue({
            get: vi.fn().mockResolvedValue({ empty: true, docs: [] }),
          }),
        }),
      })),
      runTransaction: vi.fn((cb: (t: typeof mockTransaction) => Promise<unknown>) => cb(mockTransaction)),
    });

    mocks.resolveApproverAuth.mockResolvedValue({
      isMyTurn: true,
      approverName: '대표자',
      skipReason: '',
    });

    return { mockTransaction, getWriteCount: () => writeCount };
  };

  it("EXPENSE 생성 시 금액 검증 적용 (비정상 금액 전달 시 400 거부)", async () => {
    setupMockTx({});
    const invalidPayload = {
      doc_type: 'EXPENSE',
      title: '법인 경비',
      amount: -1000,
      approval_line: [],
    };
    await expect(
      createApprovalRequest('COMP-A', invalidPayload, 'u1')
    ).rejects.toThrow('지출결의서는 1원 이상의 양의 정수 금액이어야 합니다');
  });

  it("제목에 '지출결의'만 있는 일반 문서는 승인 시 회계 전표를 생성하지 않는다", async () => {
    const generalDoc = {
      doc_type: '일반기안',
      title: '3월 지출결의 관련 품의',
      amount: 500000,
      requester_uid: 'staff-1',
      approval_line: [],
      status: 'PENDING',
    };
    const { mockTransaction } = setupMockTx(generalDoc);

    const res = await processApprovalRequest(
      'COMP-A', 'Approvals', 'doc-gen-1', 'ceo-uid', 'APPROVED'
    );
    expect(res.success).toBe(true);

    const expenseCalls = mockTransaction.set.mock.calls.filter(
      (call: unknown[]) => (call[0] as { _type?: string })?._type === 'Expenses'
    );
    const journalCalls = mockTransaction.set.mock.calls.filter(
      (call: unknown[]) => (call[0] as { _type?: string })?._type === 'JournalEntries'
    );
    expect(expenseCalls.length).toBe(0);
    expect(journalCalls.length).toBe(0);
  });

  it("대표가 같은 expected_step_index로 2회 요청 시 두 번째는 409 및 쓰기 0회", async () => {
    const multiStepDoc = {
      doc_type: '일반기안',
      title: '다단계 품의서',
      current_step_index: 0,
      requester_uid: 'staff-1',
      status: 'PENDING',
      approval_line: [
        { uid: 'manager-1', status: 'PENDING', name: '팀장' },
        { uid: 'ceo-uid', status: 'PENDING', name: '대표' },
      ],
    };
    const { mockTransaction, getWriteCount } = setupMockTx(multiStepDoc);

    // 1회차 요청 (화면이 본 0단계 승인)
    const res1 = await processApprovalRequest(
      'COMP-A', 'Approvals', 'doc-multi-1', 'ceo-uid', 'APPROVED',
      '1차 승인', false, '대표자', undefined, 0
    );
    expect(res1.success).toBe(true);
    expect(multiStepDoc.current_step_index).toBe(1);
    const writesAfterFirst = getWriteCount();
    expect(writesAfterFirst).toBeGreaterThan(0);

    // 2회차 중복 요청 (더블클릭 등으로 화면이 여전히 0단계로 요청)
    await expect(
      processApprovalRequest(
        'COMP-A', 'Approvals', 'doc-multi-1', 'ceo-uid', 'APPROVED',
        '2차 중복 승인', false, '대표자', undefined, 0
      )
    ).rejects.toMatchObject({
      status: 409,
      code: 'STEP_ALREADY_PROCESSED',
    });

    // 두 번째 실패 요청으로 인한 추가 쓰기 0회 검증
    expect(getWriteCount()).toBe(writesAfterFirst);
    // 다음 단계(대표 단계, index 1)가 직권 자동 승인되지 않고 PENDING으로 남아있음
    expect(multiStepDoc.approval_line[1].status).toBe('PENDING');
  });

  it("expected_step_index 미전송 옛 호출은 기존과 동일하게 동작", async () => {
    const legacyDoc = {
      doc_type: '일반기안',
      title: '레거시 품의서',
      current_step_index: 0,
      requester_uid: 'staff-1',
      status: 'PENDING',
      approval_line: [
        { uid: 'manager-1', status: 'PENDING', name: '팀장' },
      ],
    };
    setupMockTx(legacyDoc);

    const res = await processApprovalRequest(
      'COMP-A', 'Approvals', 'doc-legacy-1', 'ceo-uid', 'APPROVED'
    );
    expect(res.success).toBe(true);
  });
});
