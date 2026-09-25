import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(), getAdminDb: vi.fn(),
  checkWritePermission: vi.fn(), createApprovalRequest: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: mocks.getAdminDb }));
vi.mock('firebase-admin/firestore', () => ({ FieldValue: { serverTimestamp: vi.fn(() => 'server-timestamp') } }));
vi.mock('@/utils/permissions', () => ({ checkWritePermission: mocks.checkWritePermission }));
vi.mock('@/services/approval/approvalCreation', () => ({ createApprovalRequest: mocks.createApprovalRequest }));

import { POST } from './route';

describe('POST /api/finance/cards/claim', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.checkWritePermission.mockResolvedValue(false);
  });

  const createRequest = (body: any) =>
    new NextRequest('http://localhost/api/finance/cards/claim', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });

  const setupTxDbMock = (txData: any = null, updateMock = vi.fn().mockResolvedValue({})) => {
    let currentData = txData;
    const txRefMock = {
      get: vi.fn().mockImplementation(() => Promise.resolve({ exists: currentData !== null, data: () => currentData })),
      update: vi.fn().mockImplementation((updates: any) => {
        if (currentData) currentData = { ...currentData, ...updates };
        return updateMock(updates);
      }),
    };
    mocks.getAdminDb.mockReturnValue({
      runTransaction: vi.fn().mockImplementation(async (cb: (t: any) => Promise<any>) => cb({
        get: vi.fn().mockImplementation(async (ref: any) => ref.get()),
        update: vi.fn().mockImplementation((ref: any, updates: any) => ref.update(updates)),
      })),
      collection: vi.fn(() => ({ doc: vi.fn(() => ({ collection: vi.fn(() => ({ doc: vi.fn(() => txRefMock) })) })) })),
    });
    return updateMock;
  };

  it('인증 실패 시 401 및 쓰기 0회', async () => {
    mocks.verifyUser.mockResolvedValue({ status: 401, error: 'Unauthorized' });
    const res = await POST(createRequest({ card_transaction_id: 'tx-1' }));
    expect(res.status).toBe(401);
    expect(mocks.createApprovalRequest).not.toHaveBeenCalled();
  });

  it('card_transaction_id 누락 시 400 및 쓰기 0회', async () => {
    mocks.verifyUser.mockResolvedValue({ status: 200, uid: 'user-1', userData: { company_code: 'COMP-A' } });
    const res = await POST(createRequest({}));
    expect(res.status).toBe(400);
    expect(mocks.createApprovalRequest).not.toHaveBeenCalled();
  });

  it('없는 거래 내역 404 반환 및 쓰기 0회', async () => {
    mocks.verifyUser.mockResolvedValue({ status: 200, uid: 'user-1', userData: { company_code: 'COMP-A' } });
    const updateMock = setupTxDbMock(null);
    const res = await POST(createRequest({ card_transaction_id: 'non-existent' }));
    expect(res.status).toBe(404);
    expect(updateMock).not.toHaveBeenCalled();
    expect(mocks.createApprovalRequest).not.toHaveBeenCalled();
  });

  it('소유자도 아니고 canWriteFinance 권한도 없는 경우 403 거부 및 쓰기 0회', async () => {
    mocks.verifyUser.mockResolvedValue({ status: 200, uid: 'hacker-uid', userData: { company_code: 'COMP-A', role: 'STAFF' } });
    mocks.checkWritePermission.mockResolvedValue(false);
    const updateMock = setupTxDbMock({ uid: 'other-user', amount: 50000, merchant_name: '식당', claimStatus: 'APPROVAL_NEEDED' });
    const res = await POST(createRequest({ card_transaction_id: 'tx-other' }));
    expect(res.status).toBe(403);
    expect(updateMock).not.toHaveBeenCalled();
    expect(mocks.createApprovalRequest).not.toHaveBeenCalled();
  });

  it.each(['CANCELLED', 'REJECTED'])('%s 거래 409 반환 및 쓰기 0회', async (cancelStatus) => {
    mocks.verifyUser.mockResolvedValue({ status: 200, uid: 'user-owner', userData: { company_code: 'COMP-A' } });
    const updateMock = setupTxDbMock({ uid: 'user-owner', amount: 50000, cancel_status: cancelStatus, claimStatus: 'APPROVAL_NEEDED' });
    const res = await POST(createRequest({ card_transaction_id: `tx-${cancelStatus}` }));
    expect(res.status).toBe(409);
    expect(updateMock).not.toHaveBeenCalled();
    expect(mocks.createApprovalRequest).not.toHaveBeenCalled();
  });

  it('이미 청구된 거래(claimStatus !== APPROVAL_NEEDED) 409 반환 및 쓰기 0회', async () => {
    mocks.verifyUser.mockResolvedValue({ status: 200, uid: 'user-owner', userData: { company_code: 'COMP-A' } });
    const updateMock = setupTxDbMock({ uid: 'user-owner', amount: 50000, cancel_status: 'NORMAL', claimStatus: 'APPROVAL_PENDING' });
    const res = await POST(createRequest({ card_transaction_id: 'tx-already' }));
    expect(res.status).toBe(409);
    expect(updateMock).not.toHaveBeenCalled();
    expect(mocks.createApprovalRequest).not.toHaveBeenCalled();
  });

  it('청구 금액(금액 - 취소액) <= 0 이면 409 반환 및 쓰기 0회', async () => {
    mocks.verifyUser.mockResolvedValue({ status: 200, uid: 'user-owner', userData: { company_code: 'COMP-A' } });
    const updateMock = setupTxDbMock({ uid: 'user-owner', amount: 50000, cancel_amount: 50000, claimStatus: 'APPROVAL_NEEDED' });
    const res = await POST(createRequest({ card_transaction_id: 'tx-zero-amount' }));
    expect(res.status).toBe(409);
    expect(updateMock).not.toHaveBeenCalled();
    expect(mocks.createApprovalRequest).not.toHaveBeenCalled();
  });

  it('정상 청구: 트랜잭션 CLAIMING 선점 후 기안 1건 생성 및 거래 문서 APPROVAL_PENDING 갱신', async () => {
    mocks.verifyUser.mockResolvedValue({ status: 200, uid: 'user-owner', userData: { company_code: 'COMP-A' } });
    mocks.createApprovalRequest.mockResolvedValue({ id: 'appr-new-123' });
    const txData = { uid: 'user-owner', card_no: '9401-1234-5678-4321', merchant_name: '알파문구', amount: 45000, cancel_amount: 5000, approved_at: '2026-09-25 14:30:00', account_code: '830', claimStatus: 'APPROVAL_NEEDED' };
    const updateMock = setupTxDbMock(txData);
    const res = await POST(createRequest({ card_transaction_id: 'tx-success-1' }));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.approval_id).toBe('appr-new-123');
    expect(mocks.createApprovalRequest).toHaveBeenCalledWith('COMP-A', expect.objectContaining({ doc_type: '지출결의서', title: '[법인카드] 알파문구', amount: 40000, content: expect.stringContaining('알파문구'), account_code: '830', idempotency_key: 'card-claim-tx-success-1-0', date: '2026-09-25' }), 'user-owner', { cardTransactionId: 'tx-success-1' });
    expect(updateMock).toHaveBeenNthCalledWith(1, expect.objectContaining({ claimStatus: 'CLAIMING' }));
    expect(updateMock).toHaveBeenNthCalledWith(2, expect.objectContaining({ claimStatus: 'APPROVAL_PENDING', approval_doc_id: 'appr-new-123' }));
  });

  it('동시 청구 2건(트랜잭션 목, 두 번째는 CLAIMING 을 봄) → 기안 1건·두 번째 409', async () => {
    mocks.verifyUser.mockResolvedValue({ status: 200, uid: 'user-owner', userData: { company_code: 'COMP-A' } });
    mocks.createApprovalRequest.mockResolvedValue({ id: 'appr-concurrent-first' });
    setupTxDbMock({ uid: 'user-owner', merchant_name: '카페', amount: 10000, claimStatus: 'APPROVAL_NEEDED' });
    const res1 = await POST(createRequest({ card_transaction_id: 'tx-concurrent' }));
    expect(res1.status).toBe(200);
    expect(mocks.createApprovalRequest).toHaveBeenCalledTimes(1);

    const res2 = await POST(createRequest({ card_transaction_id: 'tx-concurrent' }));
    expect(res2.status).toBe(409);
    expect(mocks.createApprovalRequest).toHaveBeenCalledTimes(1);
  });

  it('기안 실패 시 거래 APPROVAL_NEEDED 복구', async () => {
    mocks.verifyUser.mockResolvedValue({ status: 200, uid: 'user-owner', userData: { company_code: 'COMP-A' } });
    mocks.createApprovalRequest.mockRejectedValueOnce(new Error('결재 서버 기안 실패'));

    const txData = { uid: 'user-owner', merchant_name: '식당', amount: 30000, claimStatus: 'APPROVAL_NEEDED' };
    const updateMock = setupTxDbMock(txData);

    const res = await POST(createRequest({ card_transaction_id: 'tx-fail-recover' }));
    expect(res.status).toBe(500);
    expect(updateMock).toHaveBeenNthCalledWith(1, expect.objectContaining({ claimStatus: 'CLAIMING' }));
    expect(updateMock).toHaveBeenNthCalledWith(2, expect.objectContaining({ claimStatus: 'APPROVAL_NEEDED' }));
  });

  it('account_code 없는 거래는 가맹점 분류(classifyMerchant)로 8xx 계정 추론', async () => {
    mocks.verifyUser.mockResolvedValue({ status: 200, uid: 'user-owner', userData: { company_code: 'COMP-A' } });
    mocks.createApprovalRequest.mockResolvedValue({ id: 'appr-classified-1' });
    const txData = {
      uid: 'user-owner', card_no: '9401-1234-5678-4321', merchant_name: '스타벅스 강남점',
      amount: 12000, approved_at: '2026-09-25 09:00:00',
      claimStatus: 'APPROVAL_NEEDED',
    };
    setupTxDbMock(txData);

    const res = await POST(createRequest({ card_transaction_id: 'tx-classified' }));
    expect(res.status).toBe(200);
    expect(mocks.createApprovalRequest).toHaveBeenCalledWith(
      'COMP-A',
      expect.objectContaining({
        account_code: '811', idempotency_key: 'card-claim-tx-classified-0', date: '2026-09-25',
      }),
      'user-owner', { cardTransactionId: 'tx-classified' }
    );
  });

  it('H2 재청구: 반려 후 재청구(claim_attempt: 1) 시 새 idempotency_key로 새 기안 생성·거래 APPROVAL_PENDING·새 approval_doc_id 갱신', async () => {
    mocks.verifyUser.mockResolvedValue({ status: 200, uid: 'user-owner', userData: { company_code: 'COMP-A' } });
    mocks.createApprovalRequest.mockResolvedValue({ id: 'appr-new-attempt-2' });
    const txData = { uid: 'user-owner', card_no: '9401-1234-5678-4321', merchant_name: '알파문구', amount: 45000, approved_at: '2026-09-25 14:30:00', account_code: '830', claimStatus: 'APPROVAL_NEEDED', claim_attempt: 1 };
    const updateMock = setupTxDbMock(txData);

    const res = await POST(createRequest({ card_transaction_id: 'tx-reclaim-1' }));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.approval_id).toBe('appr-new-attempt-2');
    expect(mocks.createApprovalRequest).toHaveBeenCalledWith('COMP-A', expect.objectContaining({ idempotency_key: 'card-claim-tx-reclaim-1-1' }), 'user-owner', { cardTransactionId: 'tx-reclaim-1' });
    expect(updateMock).toHaveBeenNthCalledWith(2, expect.objectContaining({ claimStatus: 'APPROVAL_PENDING', approval_doc_id: 'appr-new-attempt-2' }));
  });

  it('approved_at 2026.09.26 13:00 형식 거래 청구 시 200 및 결재 문서 date 2026-09-26 정규화 전달', async () => {
    mocks.verifyUser.mockResolvedValue({ status: 200, uid: 'user-owner', userData: { company_code: 'COMP-A' } });
    mocks.createApprovalRequest.mockResolvedValue({ id: 'appr-dots-date' });
    setupTxDbMock({ uid: 'user-owner', merchant_name: '식당', amount: 20000, approved_at: '2026.09.26 13:00', claimStatus: 'APPROVAL_NEEDED' });
    const res = await POST(createRequest({ card_transaction_id: 'tx-dots' }));
    expect(res.status).toBe(200);
    expect(mocks.createApprovalRequest).toHaveBeenCalledWith('COMP-A', expect.objectContaining({ date: '2026-09-26' }), 'user-owner', { cardTransactionId: 'tx-dots' });
  });
});
