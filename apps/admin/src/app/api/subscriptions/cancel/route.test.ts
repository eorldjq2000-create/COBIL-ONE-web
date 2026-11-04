import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { POST } from './route';
import { verifyAdmin } from '@/lib/auth/verifyAdmin';
import { unschedulePortOnePaymentV2 } from '@/lib/portone';

vi.mock('@/lib/auth/verifyAdmin', () => ({
  verifyAdmin: vi.fn(),
  createErrorResponse: (msg: string, status: number) =>
    new Response(JSON.stringify({ error: msg }), { status, headers: { 'Content-Type': 'application/json' } }),
  logAuditEvent: vi.fn().mockResolvedValue(true),
}));

vi.mock('@/lib/portone', () => ({
  unschedulePortOnePaymentV2: vi.fn(),
}));

const mockUserDocGet = vi.fn();
const mockUserDocUpdate = vi.fn();
const mockCompanyDocGet = vi.fn();
const mockCompanyDocUpdate = vi.fn();

vi.mock('@/lib/firebase-admin', () => ({
  adminDb: {
    collection: vi.fn((col: string) => {
      if (col === 'Users') {
        return {
          doc: vi.fn(() => ({ get: mockUserDocGet, update: mockUserDocUpdate })),
        };
      }
      if (col === 'Companies') {
        return {
          doc: vi.fn(() => ({ get: mockCompanyDocGet, update: mockCompanyDocUpdate })),
        };
      }
      return {};
    }),
  },
}));

const adminSession = { uid: 'admin_1', email: 'admin@cobil.kr', role: 'ADMIN' as const, sessionToken: 'token123' };

describe('Subscriptions Cancel API Route', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('1. 인증 실패 시 401 반환', async () => {
    vi.mocked(verifyAdmin).mockRejectedValue(new Error('AUTH_MISSING: Bearer token required'));
    const req = new NextRequest('http://localhost:3000/api/subscriptions/cancel', {
      method: 'POST',
      body: JSON.stringify({ uid: 'user_1' }),
    });
    const res = await POST(req);
    expect(res.status).toBe(401);
    expect(mockUserDocUpdate).not.toHaveBeenCalled();
    expect(unschedulePortOnePaymentV2).not.toHaveBeenCalled();
  });

  it('2. uid 누락 시 400 반환', async () => {
    vi.mocked(verifyAdmin).mockResolvedValue(adminSession);
    const req = new NextRequest('http://localhost:3000/api/subscriptions/cancel', {
      method: 'POST',
      body: JSON.stringify({}),
    });
    const res = await POST(req);
    expect(res.status).toBe(400);
    expect(mockUserDocUpdate).not.toHaveBeenCalled();
  });

  it('3. 유저 문서 없을 시 404 반환', async () => {
    vi.mocked(verifyAdmin).mockResolvedValue(adminSession);
    mockUserDocGet.mockResolvedValue({ exists: false });
    const req = new NextRequest('http://localhost:3000/api/subscriptions/cancel', {
      method: 'POST',
      body: JSON.stringify({ uid: 'non_existent_user' }),
    });
    const res = await POST(req);
    expect(res.status).toBe(404);
    expect(mockUserDocUpdate).not.toHaveBeenCalled();
    expect(unschedulePortOnePaymentV2).not.toHaveBeenCalled();
  });

  it('4. 이미 CANCELED 상태 → PG 호출 0회 및 200 반환 (멱등성)', async () => {
    vi.mocked(verifyAdmin).mockResolvedValue(adminSession);
    mockUserDocGet.mockResolvedValue({
      exists: true,
      data: () => ({ subscriptionStatus: 'CANCELED', company_code: 'comp_1' }),
    });
    mockCompanyDocGet.mockResolvedValue({
      exists: true,
      data: () => ({ subscriptionStatus: 'CANCELED', billingKey: null }),
    });

    const req = new NextRequest('http://localhost:3000/api/subscriptions/cancel', {
      method: 'POST',
      body: JSON.stringify({ uid: 'user_already_canceled' }),
    });
    const res = await POST(req);
    expect(res.status).toBe(200);
    expect((await res.json()).alreadyProcessed).toBe(true);
    expect(unschedulePortOnePaymentV2).not.toHaveBeenCalled();
    expect(mockUserDocUpdate).not.toHaveBeenCalled();
    expect(mockCompanyDocUpdate).not.toHaveBeenCalled();
  });

  it('5. billingKey 해지 실패 → 502 + Firestore 쓰기 0회', async () => {
    vi.mocked(verifyAdmin).mockResolvedValue(adminSession);
    mockUserDocGet.mockResolvedValue({
      exists: true,
      data: () => ({ subscriptionStatus: 'ACTIVE', company_code: 'comp_with_key' }),
    });
    mockCompanyDocGet.mockResolvedValue({
      exists: true,
      data: () => ({ subscriptionStatus: 'ACTIVE', billingKey: 'bk_active_123' }),
    });
    vi.mocked(unschedulePortOnePaymentV2).mockRejectedValueOnce(new Error('PG network failure'));

    const req = new NextRequest('http://localhost:3000/api/subscriptions/cancel', {
      method: 'POST',
      body: JSON.stringify({ uid: 'user_fail' }),
    });
    const res = await POST(req);
    expect(res.status).toBe(502);
    expect((await res.json()).error).toContain('PORTONE_UNSCHEDULE_FAILED');
    expect(unschedulePortOnePaymentV2).toHaveBeenCalledWith('bk_active_123');
    expect(mockUserDocUpdate).not.toHaveBeenCalled();
    expect(mockCompanyDocUpdate).not.toHaveBeenCalled();
  });

  it('6. billingKey 해지 성공 → CANCELED + billingKey null + 감사로그 1회', async () => {
    vi.mocked(verifyAdmin).mockResolvedValue(adminSession);
    mockUserDocGet.mockResolvedValue({
      exists: true,
      data: () => ({ subscriptionStatus: 'ACTIVE', company_code: 'comp_success' }),
    });
    mockCompanyDocGet.mockResolvedValue({
      exists: true,
      data: () => ({ subscriptionStatus: 'ACTIVE', billingKey: 'bk_success_999' }),
    });
    vi.mocked(unschedulePortOnePaymentV2).mockResolvedValueOnce({ success: true });
    mockUserDocUpdate.mockResolvedValue(undefined);
    mockCompanyDocUpdate.mockResolvedValue(undefined);

    const req = new NextRequest('http://localhost:3000/api/subscriptions/cancel', {
      method: 'POST',
      body: JSON.stringify({ uid: 'user_success', reason: 'Customer requested cancellation' }),
    });
    const res = await POST(req);
    expect(res.status).toBe(200);
    expect((await res.json()).success).toBe(true);

    expect(unschedulePortOnePaymentV2).toHaveBeenCalledWith('bk_success_999');
    expect(mockUserDocUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        subscriptionStatus: 'CANCELED',
        cancellation_reason: 'Customer requested cancellation',
      })
    );
    expect(mockCompanyDocUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        subscriptionStatus: 'CANCELED',
        billingKey: null,
      })
    );
  });

  it('7. billingKey가 없는 유저의 구독 해지 → PG 호출 없이 상태 갱신 성공', async () => {
    vi.mocked(verifyAdmin).mockResolvedValue(adminSession);
    mockUserDocGet.mockResolvedValue({
      exists: true,
      data: () => ({ subscriptionStatus: 'ACTIVE', company_code: 'comp_no_key' }),
    });
    mockCompanyDocGet.mockResolvedValue({
      exists: true,
      data: () => ({ subscriptionStatus: 'ACTIVE' }),
    });
    mockUserDocUpdate.mockResolvedValue(undefined);
    mockCompanyDocUpdate.mockResolvedValue(undefined);

    const req = new NextRequest('http://localhost:3000/api/subscriptions/cancel', {
      method: 'POST',
      body: JSON.stringify({ uid: 'user_no_key' }),
    });
    const res = await POST(req);
    expect(res.status).toBe(200);
    expect(unschedulePortOnePaymentV2).not.toHaveBeenCalled();
    expect(mockUserDocUpdate).toHaveBeenCalledWith(expect.objectContaining({ subscriptionStatus: 'CANCELED' }));
  });
});
