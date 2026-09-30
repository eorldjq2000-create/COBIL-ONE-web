import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ getAdminDb: vi.fn() }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: mocks.getAdminDb }));
vi.mock('firebase-admin/firestore', () => ({
  FieldValue: { serverTimestamp: vi.fn(() => 'server-timestamp') },
}));

import { createApprovalRequest } from './approvalCreation';
import { buildGeneralApprovalPayload } from '@/components/approval/approval-form/useApprovalFormSubmit';

describe('services/approval/approvalCreation', () => {
  beforeAll(async () => {
    await import('@/services/budget/expenseBudgetGate');
    await import('@/services/leave/prepareLeaveRequest');
  }, 30000);

  beforeEach(() => { vi.clearAllMocks(); });

  const createDbMock = (addMock = vi.fn().mockResolvedValue({ id: 'appr-new' }), userDocs: any[] = [], userDocData: any = null) => {
    mocks.getAdminDb.mockReturnValue({
      collection: vi.fn((name: string) => {
        if (name === 'Users') {
          return {
            where: vi.fn().mockReturnThis(), limit: vi.fn().mockReturnThis(),
            get: vi.fn().mockResolvedValue({ empty: userDocs.length === 0, docs: userDocs }),
            doc: vi.fn(() => ({ get: vi.fn().mockResolvedValue({ exists: userDocData !== false, data: () => userDocData || { company_code: 'COMP-A' } }) })),
          };
        }
        return {
          doc: vi.fn(() => ({
            collection: vi.fn(() => ({
              where: vi.fn().mockReturnThis(), limit: vi.fn().mockReturnThis(),
              get: vi.fn().mockResolvedValue({ empty: true, docs: [] }), add: addMock,
            })),
          })),
        };
      }),
    });
    return addMock;
  };

  it('returns existing document if idempotency_key is duplicate', async () => {
    const existingDoc = { id: 'appr-dup-1', data: () => ({}) };
    mocks.getAdminDb.mockReturnValue({
      collection: vi.fn(() => ({ doc: vi.fn(() => ({ collection: vi.fn(() => ({
        where: vi.fn().mockReturnThis(), limit: vi.fn().mockReturnThis(),
        get: vi.fn().mockResolvedValue({ empty: false, docs: [existingDoc] }),
      })) })) })),
    });
    const result = await createApprovalRequest('COMP-A', { idempotency_key: 'key-duplicate' }, 'user-1');
    expect(result.isDuplicate).toBe(true);
    expect(result.id).toBe('appr-dup-1');
  });

  it('creates a new approval request and automatically populates CEO when approval line is empty', async () => {
    const ceoDoc = { id: 'ceo-uid', data: () => ({ user_name: 'CEO Boss', rank: '대표', role: 'master' }) };
    const addMock = createDbMock(vi.fn().mockResolvedValue({ id: 'appr-new-777' }), [ceoDoc]);
    const result = await createApprovalRequest('COMP-A', { title: 'Budget Request', amount: 1000 }, 'req-1');
    expect(result.id).toBe('appr-new-777');
    expect(addMock).toHaveBeenCalledWith(expect.objectContaining({
      requester_uid: 'req-1',
      approval_line: expect.arrayContaining([expect.objectContaining({ uid: 'ceo-uid', status: 'PENDING' })]),
    }));
  });

  it('overwrites client-specified uid, status, pending_since with server-determined values', async () => {
    const addMock = createDbMock(vi.fn().mockResolvedValue({ id: 'appr-new-888' }));
    const malicious = {
      title: 'Vacation', uid: 'victim', requester_uid: 'victim', status: 'APPROVED',
      pending_since: '2020-01-01T00:00:00.000Z', current_step_index: 99,
      approval_line: [{ approverUid: 'manager-1', status: 'PENDING' }],
    };
    const result = await createApprovalRequest('COMP-A', malicious, 'real-requester-uid');
    expect(result.id).toBe('appr-new-888');
    expect(addMock).toHaveBeenCalledWith(expect.objectContaining({
      uid: 'real-requester-uid', requester_uid: 'real-requester-uid', status: 'PENDING', current_step_index: 0,
    }));
  });

  it('rejects creation when requester is included in the approval line with 400', async () => {
    createDbMock();
    const payload = { title: 'Self-approval', approval_line: [{ approverUid: 'req-1', status: 'PENDING' }] };
    await expect(createApprovalRequest('COMP-A', payload, 'req-1')).rejects.toThrow('기안자 본인은 결재선에 포함될 수 없습니다');
  });

  it('routes doc_type === 휴가신청서 to LeaveRequests with validated leave fields', async () => {
    const addMock = createDbMock(vi.fn().mockResolvedValue({ id: 'leave-req-123' }), [], { company_code: 'COMP-A', user_name: '신청자', join_date: '2025-01-01', work_type: '근무자' });
    const payload = { doc_type: '휴가신청서', title: '휴가신청서', type: 'SICK', start_date: '2026-10-01', end_date: '2026-10-01', reason: '병원 진료', approval_line: [{ approverUid: 'm1', status: 'PENDING' }], branch: '강남지점', is_enterprise_auto: false, unwanted_hacker_field: 'MALICIOUS' };
    const res = await createApprovalRequest('COMP-A', payload, 'u1');
    expect(res.id).toBe('leave-req-123');
    expect(addMock.mock.calls[0][0].doc_type).toBe('휴가신청서');
    expect(addMock.mock.calls[0][0].unwanted_hacker_field).toBeUndefined();
  });

  it('rejects 휴가신청서 when leave validation fails with 0 writes', async () => {
    const addMock = createDbMock(vi.fn(), [], { company_code: 'COMP-A', user_name: '신청자', join_date: null });
    const invalid = { doc_type: '휴가신청서', type: 'ANNUAL_DAY', start_date: '2026-10-01', end_date: '2026-10-01' };
    await expect(createApprovalRequest('COMP-A', invalid, 'u1')).rejects.toThrow();
    expect(addMock).toHaveBeenCalledTimes(0);
  });

  describe('지출결의 및 필드 허용 목록', () => {
    it('일반 기안에 card_transaction_id, status:APPROVED, evil_field 주입 시 저장 문서에서 제거된다', async () => {
      const addMock = createDbMock(vi.fn().mockResolvedValue({ id: 'appr-sanitized' }));
      const payload = { doc_type: '기안서', title: '정상 기안', content: '기안 상세', amount: 50000, branch: '강남본점', approval_line: [], card_transaction_id: 'injected-card-tx-id', status: 'APPROVED', evil_field: 'malicious_data' };
      await createApprovalRequest('COMP-A', payload, 'user-normal');
      const savedDoc = addMock.mock.calls[0][0];
      expect(savedDoc.title).toBe('정상 기안');
      expect(savedDoc.card_transaction_id).toBeUndefined();
      expect(savedDoc.evil_field).toBeUndefined();
      expect(savedDoc.status).toBe('PENDING');
      expect(savedDoc.requester_uid).toBe('user-normal');
    });

    it('options.cardTransactionId 가 전달되면 card_transaction_id가 저장된다', async () => {
      const addMock = createDbMock(vi.fn().mockResolvedValue({ id: 'appr-card-tx' }));
      await createApprovalRequest('COMP-A', { doc_type: '지출결의서', title: '[법인카드] 스타벅스', amount: 15000, approval_line: [] }, 'user-card', { cardTransactionId: 'card-tx-999' });
      expect(addMock.mock.calls[0][0].card_transaction_id).toBe('card-tx-999');
    });

    it('account_code: 101(자산)은 null 처리되고, 830(비용-소모품비)은 저장된다', async () => {
      const addMock = createDbMock(vi.fn().mockResolvedValue({ id: 'appr-acc' }));
      await createApprovalRequest('COMP-A', { title: '지출 1', account_code: '101', approval_line: [] }, 'u1');
      expect(addMock.mock.calls[0][0].account_code).toBeNull();
      await createApprovalRequest('COMP-A', { title: '지출 2', account_code: '830', approval_line: [] }, 'u1');
      expect(addMock.mock.calls[1][0].account_code).toBe('830');
    });

    it('일반 기안에 company_code OTHER 주입 시 payload 값이 아닌 함수 인자 company_code가 저장된다', async () => {
      const addMock = createDbMock(vi.fn().mockResolvedValue({ id: 'appr-comp' }));
      await createApprovalRequest('REAL-COMP', { title: '지출 기안', company_code: 'OTHER-MALICIOUS', approval_line: [] }, 'u1');
      expect(addMock.mock.calls[0][0].company_code).toBe('REAL-COMP');
    });

    describe('H1: 제출 payload 생성 함수 (buildGeneralApprovalPayload)', () => {
      it('지출결의서 + 830 선택 시 account_code는 830, is_enterprise_auto는 false', () => {
        const payload = buildGeneralApprovalPayload({ docType: '지출결의서', accountCode: '830', title: '소모품 구매', content: '상세', amount: '50000', isEnterpriseAuto: true });
        expect(payload.account_code).toBe('830');
        expect(payload.doc_type).toBe('지출결의서');
        expect(payload.is_enterprise_auto).toBe(false);
      });

      it('일반 기안서인 경우 account_code는 null', () => {
        const payload = buildGeneralApprovalPayload({ docType: '기안서', accountCode: '830', title: '일반 업무 기안', content: '내용', amount: '10000', isEnterpriseAuto: false });
        expect(payload.account_code).toBeNull();
      });
    });

    describe('M6: 자동 전결선 무시 및 단일 경로 보장', () => {
      it('지출결의서에 is_enterprise_auto: true를 전달해도 무시(false)되고 Approvals에 PENDING 저장', async () => {
        let savedCol = '';
        const addMock = vi.fn().mockResolvedValue({ id: 'appr-m6' });
        mocks.getAdminDb.mockReturnValue({
          collection: vi.fn((col: string) => col === 'Users' ? {
            where: vi.fn().mockReturnThis(), limit: vi.fn().mockReturnThis(),
            get: vi.fn().mockResolvedValue({ empty: true, docs: [] }),
            doc: vi.fn(() => ({ get: vi.fn().mockResolvedValue({ exists: true, data: () => ({ company_code: 'COMP-A' }) }) })),
          } : {
            doc: vi.fn(() => ({ collection: vi.fn((target: string) => { savedCol = target; return { where: vi.fn().mockReturnThis(), limit: vi.fn().mockReturnThis(), get: vi.fn().mockResolvedValue({ empty: true, docs: [] }), add: addMock }; }) })),
          }),
        });
        const res = await createApprovalRequest('COMP-A', { doc_type: '지출결의서', title: '자동전결 무시', amount: 500000, is_enterprise_auto: true, approval_line: [{ approverUid: 'a1', status: 'PENDING' }] }, 'user-req');
        expect(res.id).toBe('appr-m6');
        expect(savedCol).toBe('Approvals');
        expect(addMock.mock.calls[0][0].is_enterprise_auto).toBe(false);
        expect(addMock.mock.calls[0][0].status).toBe('PENDING');
      });
    });

    describe('M9: 지출결의서 금액 검증 (양의 정수)', () => {
      it.each([-50000, 0, 1500.5, null])('지출결의서에 비정상 금액(%s) 전달 시 400 거부 및 쓰기 0회', async (invalidAmount) => {
        const addMock = createDbMock();
        const payload = { doc_type: '지출결의서', title: '금액 검증', amount: invalidAmount, approval_line: [] };
        await expect(createApprovalRequest('COMP-A', payload, 'u1')).rejects.toThrow('지출결의서는 1원 이상의 양의 정수 금액이어야 합니다');
        expect(addMock).toHaveBeenCalledTimes(0);
      });
    });
  });
});
