import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { POST } from './route';
import { verifyAdmin } from '@/lib/auth/verifyAdmin';
import { _resetRateLimitStore } from '@/lib/rateLimit';
import { cancelPaymentV2, getPaymentInfoV2 } from '@/lib/portone';

vi.mock('@/lib/auth/verifyAdmin', () => ({
  verifyAdmin: vi.fn(),
  createErrorResponse: (msg: string, status: number) => new Response(JSON.stringify({ error: msg }), { status, headers: { 'Content-Type': 'application/json' } }),
}));
vi.mock('@/lib/portone', () => ({ cancelPaymentV2: vi.fn(), getPaymentInfoV2: vi.fn() }));

const mockPaymentQueryGet = vi.fn(), mockPaymentDocUpdate = vi.fn();
const mockUserDocGet = vi.fn(), mockUserDocDirectUpdate = vi.fn();
const mockCompanyDocGet = vi.fn(), mockCompanyDocDirectUpdate = vi.fn();
const mockPendingDocGet = vi.fn(), mockBatchUpdate = vi.fn(), mockBatchCommit = vi.fn();
const userDocMap: Record<string, any> = {}, companyDocMap: Record<string, any> = {};

vi.mock('@/lib/firebase-admin', () => ({
  adminDb: {
    collection: vi.fn((col: string) => {
      if (col === 'payments') return { where: vi.fn().mockReturnThis(), limit: vi.fn().mockReturnThis(), get: mockPaymentQueryGet, doc: vi.fn((id: string) => ({ id, refPath: `payments/${id}`, update: mockPaymentDocUpdate })) };
      if (col === 'Users') return { doc: vi.fn((uid: string) => (userDocMap[uid] ??= { id: uid, get: mockUserDocGet, update: mockUserDocDirectUpdate })) };
      if (col === 'Companies') return { doc: vi.fn((cid: string) => (companyDocMap[cid] ??= { id: cid, get: mockCompanyDocGet, update: mockCompanyDocDirectUpdate })) };
      if (col === 'PendingPayments') return { doc: vi.fn((pid: string) => ({ id: pid, get: mockPendingDocGet })) };
      return {};
    }),
    batch: vi.fn(() => ({ update: mockBatchUpdate, commit: mockBatchCommit })),
  },
}));
vi.mock('firebase-admin/firestore', () => ({ FieldValue: { serverTimestamp: vi.fn(() => 'MOCK_SERVER_TIMESTAMP'), delete: vi.fn(() => 'MOCK_DELETE'), increment: vi.fn((n) => `MOCK_INCREMENT_${n}`) } }));

const adminSession = { uid: 'admin_1', email: 'admin@cobil.kr', role: 'ADMIN' as const, sessionToken: 'token123', superAdmin: true };
const postReq = (body: any) => new NextRequest('http://localhost:3000/api/admin/refund', { method: 'POST', body: JSON.stringify(body) });

describe('Admin Refund API Route', () => {
  beforeEach(() => {
    _resetRateLimitStore();
    vi.clearAllMocks();
    for (const k in userDocMap) delete userDocMap[k]; for (const k in companyDocMap) delete companyDocMap[k];
    mockCompanyDocGet.mockResolvedValue({ exists: false });
    mockPendingDocGet.mockResolvedValue({ exists: false, data: () => ({}) });
    vi.mocked(cancelPaymentV2).mockResolvedValue({ cancellation: { id: 'canc_def', status: 'SUCCEEDED', cancelledAt: '2026-09-25T00:00:00.000Z' } });
  });

  it('1. 관리자 인증 실패 시 401 반환 및 쓰기 0', async () => {
    vi.mocked(verifyAdmin).mockRejectedValue(new Error('AUTH_MISSING: Bearer token required'));
    const res = await POST(postReq({ paymentId: 'pay_123' }));
    expect(res.status).toBe(401);
    expect(mockBatchCommit).not.toHaveBeenCalled();
    expect(cancelPaymentV2).not.toHaveBeenCalled();
  });

  it('2. 결제 문서 부재 시 404 반환 및 쓰기 0', async () => {
    vi.mocked(verifyAdmin).mockResolvedValue(adminSession);
    mockPaymentQueryGet.mockResolvedValue({ empty: true, docs: [] });
    const res = await POST(postReq({ paymentId: 'non_existent' }));
    expect(res.status).toBe(404);
    expect(mockBatchCommit).not.toHaveBeenCalled();
    expect(cancelPaymentV2).not.toHaveBeenCalled();
  });

  it('3. 크레딧 결제(SERVICE_CREDITS / provider=credits) 시 409 반환 + PG 0 + 쓰기 0', async () => {
    vi.mocked(verifyAdmin).mockResolvedValue(adminSession);
    mockPaymentQueryGet.mockResolvedValue({ empty: false, docs: [{ id: 'p_cred', data: () => ({ payment_id: 'pay_cred', user_id: 'u_1', pay_method: 'SERVICE_CREDITS' }) }] });
    const res = await POST(postReq({ paymentId: 'pay_cred' }));
    expect(res.status).toBe(409);
    expect((await res.json()).error).toContain('크레딧 결제는 크레딧 조정으로');
    expect(cancelPaymentV2).not.toHaveBeenCalled();
    expect(mockBatchCommit).not.toHaveBeenCalled();
    expect(mockPaymentDocUpdate).not.toHaveBeenCalled();
  });

  it('4. 이미 환불 완료 (status: refunded, Users/Companies 모두 EXPIRED) -> PG 0, 멱등 성공', async () => {
    vi.mocked(verifyAdmin).mockResolvedValue(adminSession);
    mockPaymentQueryGet.mockResolvedValue({ empty: false, docs: [{ id: 'p_doc_1', data: () => ({ payment_id: 'pay_already', user_id: 'user_exp', status: 'refunded' }) }] });
    mockUserDocGet.mockResolvedValue({ exists: true, data: () => ({ subscriptionStatus: 'EXPIRED' }) });
    const res = await POST(postReq({ paymentId: 'pay_already' }));
    expect(res.status).toBe(200);
    expect((await res.json()).alreadyProcessed).toBe(true);
    expect(cancelPaymentV2).not.toHaveBeenCalled();
    expect(mockBatchCommit).not.toHaveBeenCalled();
  });

  it('5. 과거 부분 실패 복구 (옛 정원제, refunded 상태이나 구독 미만료) -> PG 0, EXPIRED 정규화', async () => {
    vi.mocked(verifyAdmin).mockResolvedValue(adminSession);
    mockPaymentQueryGet.mockResolvedValue({ empty: false, docs: [{ id: 'p_doc_2', data: () => ({ payment_id: 'pay_part', user_id: 'u_act', status: 'refunded', company_code: 'c_1' }) }] });
    mockUserDocGet.mockResolvedValue({ exists: true, data: () => ({ subscriptionStatus: 'ACTIVE', company_code: 'c_1' }) });
    mockCompanyDocGet.mockResolvedValue({ exists: true, data: () => ({ subscriptionStatus: 'ACTIVE' }) });
    const res = await POST(postReq({ paymentId: 'pay_part' }));
    expect(res.status).toBe(200);
    expect((await res.json()).normalized).toBe(true);
    expect(cancelPaymentV2).not.toHaveBeenCalled();
    expect(mockUserDocDirectUpdate).toHaveBeenCalledWith(expect.objectContaining({ subscriptionStatus: 'EXPIRED' }));
    expect(mockCompanyDocDirectUpdate).toHaveBeenCalledWith(expect.objectContaining({ subscriptionStatus: 'EXPIRED' }));
  });

  it('6. PG 실패 → 502 + batch 커밋 0회', async () => {
    vi.mocked(verifyAdmin).mockResolvedValue(adminSession);
    mockPaymentQueryGet.mockResolvedValue({ empty: false, docs: [{ id: 'p_doc_fail', data: () => ({ payment_id: 'pay_fail', user_id: 'user_1', status: 'success' }) }] });
    mockUserDocGet.mockResolvedValue({ exists: true, data: () => ({ subscriptionStatus: 'ACTIVE' }) });
    vi.mocked(cancelPaymentV2).mockRejectedValueOnce(new Error('PG network timeout'));
    const res = await POST(postReq({ paymentId: 'pay_fail' }));
    expect(res.status).toBe(502);
    expect((await res.json()).error).toContain('PAYMENT_CANCEL_FAILED');
    expect(mockBatchCommit).not.toHaveBeenCalled();
  });

  it('7. 옛 정원제 결제 환불 → Users·Companies subscriptionStatus: EXPIRED', async () => {
    vi.mocked(verifyAdmin).mockResolvedValue(adminSession);
    mockPaymentQueryGet.mockResolvedValue({ empty: false, docs: [{ id: 'p_norm', data: () => ({ payment_id: 'pay_norm', user_id: 'u_norm', company_code: 'c_1', status: 'success' }) }] });
    mockUserDocGet.mockResolvedValue({ exists: true, data: () => ({ subscriptionStatus: 'ACTIVE', company_code: 'c_1' }) });
    mockCompanyDocGet.mockResolvedValue({ exists: true, data: () => ({ subscriptionStatus: 'ACTIVE' }) });
    const res = await POST(postReq({ paymentId: 'pay_norm' }));
    expect(res.status).toBe(200);
    expect(mockBatchUpdate).toHaveBeenCalledWith(expect.objectContaining({ id: 'u_norm' }), expect.objectContaining({ subscriptionStatus: 'EXPIRED' }));
    expect(mockBatchUpdate).toHaveBeenCalledWith(expect.objectContaining({ id: 'c_1' }), expect.objectContaining({ subscriptionStatus: 'EXPIRED' }));
    expect(mockBatchCommit).toHaveBeenCalledTimes(1);
  });

  it('8. 모듈 결제 환불 → activeModules.finance REFUNDED + subscriptionStatus 변경 없음', async () => {
    vi.mocked(verifyAdmin).mockResolvedValue(adminSession);
    mockPaymentQueryGet.mockResolvedValue({ empty: false, docs: [{ id: 'p_mod', data: () => ({ payment_id: 'pay_mod', user_id: 'u_mod', company_code: 'c_1', status: 'success', purchased_modules: ['finance'] }) }] });
    mockUserDocGet.mockResolvedValue({ exists: true, data: () => ({ subscriptionStatus: 'ACTIVE', company_code: 'c_1' }) });
    mockCompanyDocGet.mockResolvedValue({ exists: true, data: () => ({ subscriptionStatus: 'ACTIVE', activeModules: { finance: { status: 'ACTIVE' }, sales: { status: 'ACTIVE' } } }) });

    const res = await POST(postReq({ paymentId: 'pay_mod' }));
    expect(res.status).toBe(200);
    expect(cancelPaymentV2).toHaveBeenCalledWith('pay_mod', 'Admin manual refund');
    expect(mockBatchUpdate).toHaveBeenCalledWith(expect.objectContaining({ id: 'c_1' }), expect.objectContaining({ 'activeModules.finance.status': 'REFUNDED', 'activeModules.finance.refund_payment_id': 'pay_mod' }));
    const companyCalls = mockBatchUpdate.mock.calls.filter((c: any) => c[0]?.id === 'c_1');
    expect(companyCalls[0][1].subscriptionStatus).toBeUndefined();
    expect(mockBatchCommit).toHaveBeenCalledTimes(1);
  });

  it('9. 모듈 결제 환불 (PendingPayments 폴백, 마지막 모듈) → expire true로 subscriptionStatus: EXPIRED', async () => {
    vi.mocked(verifyAdmin).mockResolvedValue(adminSession);
    mockPaymentQueryGet.mockResolvedValue({ empty: false, docs: [{ id: 'p_last', data: () => ({ payment_id: 'pay_last', user_id: 'u_last', company_code: 'c_last', status: 'success' }) }] });
    mockPendingDocGet.mockResolvedValue({ exists: true, data: () => ({ selectedModules: { finance: true } }) });
    mockUserDocGet.mockResolvedValue({ exists: true, data: () => ({ subscriptionStatus: 'ACTIVE', company_code: 'c_last' }) });
    mockCompanyDocGet.mockResolvedValue({ exists: true, data: () => ({ subscriptionStatus: 'ACTIVE', activeModules: { finance: { status: 'ACTIVE' } } }) });

    const res = await POST(postReq({ paymentId: 'pay_last' }));
    expect(res.status).toBe(200);
    expect(mockBatchUpdate).toHaveBeenCalledWith(expect.objectContaining({ id: 'c_last' }), expect.objectContaining({ 'activeModules.finance.status': 'REFUNDED', subscriptionStatus: 'EXPIRED' }));
  });

  it('10. 모듈 결제 환불 (core 포함) → 전체 모듈 회수 및 expireSubscription: true', async () => {
    vi.mocked(verifyAdmin).mockResolvedValue(adminSession);
    mockPaymentQueryGet.mockResolvedValue({ empty: false, docs: [{ id: 'p_core', data: () => ({ payment_id: 'pay_core', user_id: 'u_c', company_code: 'c_c', status: 'success', purchased_modules: ['core'] }) }] });
    mockUserDocGet.mockResolvedValue({ exists: true, data: () => ({ subscriptionStatus: 'ACTIVE', company_code: 'c_c' }) });
    mockCompanyDocGet.mockResolvedValue({ exists: true, data: () => ({ subscriptionStatus: 'ACTIVE', activeModules: { core: { status: 'ACTIVE' }, sales: { status: 'ACTIVE' } } }) });

    const res = await POST(postReq({ paymentId: 'pay_core' }));
    expect(res.status).toBe(200);
    expect(mockBatchUpdate).toHaveBeenCalledWith(expect.objectContaining({ id: 'c_c' }), expect.objectContaining({ 'activeModules.core.status': 'REFUNDED', 'activeModules.sales.status': 'REFUNDED', subscriptionStatus: 'EXPIRED' }));
  });

  it('11. 모듈 결제 멱등 성공 및 과거 부분 실패 정상화', async () => {
    vi.mocked(verifyAdmin).mockResolvedValue(adminSession);
    mockPaymentQueryGet.mockResolvedValue({ empty: false, docs: [{ id: 'p_idem', data: () => ({ payment_id: 'pay_idem', user_id: 'u_i', company_code: 'c_i', status: 'refunded', purchased_modules: ['finance'] }) }] });
    mockUserDocGet.mockResolvedValue({ exists: true, data: () => ({ subscriptionStatus: 'ACTIVE', company_code: 'c_i' }) });
    mockCompanyDocGet.mockResolvedValue({ exists: true, data: () => ({ subscriptionStatus: 'ACTIVE', activeModules: { finance: { status: 'REFUNDED' }, sales: { status: 'ACTIVE' } } }) });

    const res1 = await POST(postReq({ paymentId: 'pay_idem' }));
    expect(res1.status).toBe(200);
    expect((await res1.json()).alreadyProcessed).toBe(true);
    expect(cancelPaymentV2).not.toHaveBeenCalled();

    mockCompanyDocGet.mockResolvedValue({ exists: true, data: () => ({ subscriptionStatus: 'ACTIVE', activeModules: { finance: { status: 'ACTIVE' }, sales: { status: 'ACTIVE' } } }) });
    const res2 = await POST(postReq({ paymentId: 'pay_idem' }));
    expect(res2.status).toBe(200);
    expect((await res2.json()).normalized).toBe(true);
    expect(mockCompanyDocDirectUpdate).toHaveBeenCalledWith(expect.objectContaining({ 'activeModules.finance.status': 'REFUNDED' }));
  });

  it('12. PG_REQUESTED 상태 재시도 + PortOne 이미 취소됨 → PG 재호출 0회 & DB 마무리', async () => {
    vi.mocked(verifyAdmin).mockResolvedValue(adminSession);
    mockPaymentQueryGet.mockResolvedValue({ empty: false, docs: [{ id: 'p_retry', data: () => ({ payment_id: 'pay_retry', user_id: 'u_r', refund_state: 'PG_REQUESTED', status: 'success' }) }] });
    mockUserDocGet.mockResolvedValue({ exists: true, data: () => ({ subscriptionStatus: 'ACTIVE' }) });
    vi.mocked(getPaymentInfoV2).mockResolvedValueOnce({ id: 'pay_retry', status: 'CANCELLED', cancellations: [{ id: 'canc_rec_1', status: 'SUCCEEDED', cancelledAt: '2026-09-25T11:00:00.000Z' }] });

    const res = await POST(postReq({ paymentId: 'pay_retry' }));
    expect(res.status).toBe(200);
    expect(getPaymentInfoV2).toHaveBeenCalledWith('pay_retry');
    expect(cancelPaymentV2).not.toHaveBeenCalled();
    expect(mockBatchCommit).toHaveBeenCalledTimes(1);
  });

  it('13. user_id 누락 시 400 반환', async () => {
    vi.mocked(verifyAdmin).mockResolvedValue(adminSession);
    mockPaymentQueryGet.mockResolvedValue({ empty: false, docs: [{ id: 'p_none', data: () => ({ payment_id: 'pay_none', status: 'success' }) }] });
    const res = await POST(postReq({ paymentId: 'pay_none' }));
    expect(res.status).toBe(400);
    expect((await res.json()).error).toContain('missing from payment record');
    expect(cancelPaymentV2).not.toHaveBeenCalled();
  });
});
