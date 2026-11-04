import { describe, it, expect, vi, beforeEach } from 'vitest';
import { POST } from './route';
import { verifyAdmin, logAuditEvent } from '@/lib/auth/verifyAdmin';

vi.mock('@/lib/auth/verifyAdmin', () => ({
  verifyAdmin: vi.fn(),
  createErrorResponse: (msg: string, status: number) => new Response(JSON.stringify({ error: msg }), { status, headers: { 'Content-Type': 'application/json' } }),
  logAuditEvent: vi.fn().mockResolvedValue(undefined),
}));

const mockUserDocGet = vi.fn(), mockUserDocUpdate = vi.fn();
const mockCompanyDocGet = vi.fn(), mockCompanyDocUpdate = vi.fn();

vi.mock('@/lib/firebase-admin', () => ({
  adminDb: {
    collection: vi.fn((col: string) => {
      if (col === 'Users') return { doc: vi.fn(() => ({ get: mockUserDocGet, update: mockUserDocUpdate })) };
      if (col === 'Companies') return { doc: vi.fn(() => ({ get: mockCompanyDocGet, update: mockCompanyDocUpdate })) };
      return { doc: vi.fn() };
    }),
  },
}));

describe('Subscriptions Extend API Route', () => {
  beforeEach(() => { vi.clearAllMocks(); });

  it('should return 401 when admin verification fails', async () => {
    vi.mocked(verifyAdmin).mockRejectedValue(new Error('AUTH_MISSING: Bearer token required.'));
    const res = await POST(new Request('http://localhost:3000/api/subscriptions/extend', {
      method: 'POST', body: JSON.stringify({ uid: 'user_123', daysToAdd: 30 }),
    }));
    expect(res.status).toBe(401);
    expect(mockUserDocUpdate).not.toHaveBeenCalled();
  });

  it('should return 400 when required fields are missing or invalid', async () => {
    vi.mocked(verifyAdmin).mockResolvedValue({ uid: 'admin_1', email: 'admin@cobil.kr', role: 'ADMIN', sessionToken: 't1' });
    const postBody = (body: any) =>
      POST(new Request('http://localhost:3000/api/subscriptions/extend', { method: 'POST', body: JSON.stringify(body) }));
    expect((await postBody({ daysToAdd: 30 })).status).toBe(400);
    expect((await postBody({ uid: 'user_123', daysToAdd: 0 })).status).toBe(400);
    expect((await postBody({ uid: 'user_123', daysToAdd: 400 })).status).toBe(400);
    expect(mockUserDocUpdate).not.toHaveBeenCalled();
  });

  it('should return 400 when daysToAdd is 366 or float', async () => {
    vi.mocked(verifyAdmin).mockResolvedValue({ uid: 'admin_1', email: 'admin@cobil.kr', role: 'ADMIN', sessionToken: 't1' });
    const postDays = (days: any) =>
      POST(new Request('http://localhost:3000/api/subscriptions/extend', {
        method: 'POST', body: JSON.stringify({ uid: 'user_123', daysToAdd: days }),
      }));
    expect((await postDays(366)).status).toBe(400);
    expect((await postDays(1.5)).status).toBe(400);
    expect(mockUserDocUpdate).not.toHaveBeenCalled();
  });

  it('should return 404 when user subscription record is not found', async () => {
    vi.mocked(verifyAdmin).mockResolvedValue({ uid: 'admin_1', email: 'admin@cobil.kr', role: 'ADMIN', sessionToken: 't1' });
    mockUserDocGet.mockResolvedValue({ exists: false });
    const res = await POST(new Request('http://localhost:3000/api/subscriptions/extend', {
      method: 'POST',
      body: JSON.stringify({ uid: 'non_existent', daysToAdd: 30 }),
    }));
    expect(res.status).toBe(404);
    expect(mockUserDocUpdate).not.toHaveBeenCalled();
  });

  it('should calculate new expiry date accurately and update user and company', async () => {
    vi.mocked(verifyAdmin).mockResolvedValue({ uid: 'admin_1', email: 'admin@cobil.kr', role: 'ADMIN', sessionToken: 't1' });
    const initialEndDate = new Date('2026-06-01T12:00:00Z');
    mockUserDocGet.mockResolvedValue({
      exists: true,
      data: () => ({ subscription_end_date: { toDate: () => new Date(initialEndDate) }, company_code: 'COMP_001', last_extended_days: 10 }),
    });
    mockUserDocUpdate.mockResolvedValue(undefined);
    mockCompanyDocGet.mockResolvedValue({ exists: true });
    mockCompanyDocUpdate.mockResolvedValue(undefined);

    const res = await POST(new Request('http://localhost:3000/api/subscriptions/extend', {
      method: 'POST', body: JSON.stringify({ uid: 'user_123', daysToAdd: 30 }),
    }));
    expect(res.status).toBe(200);
    expect((await res.json()).success).toBe(true);
    expect(mockUserDocUpdate).toHaveBeenCalledWith(expect.objectContaining({ subscriptionStatus: 'ACTIVE', last_extended_days: 40 }));
    expect(mockUserDocUpdate.mock.calls[0][0]).not.toHaveProperty('planType');
    expect(mockCompanyDocUpdate).toHaveBeenCalledWith(expect.objectContaining({ subscriptionStatus: 'ACTIVE' }));
    expect(logAuditEvent).toHaveBeenCalledWith('SUBSCRIPTION_EXTENDED', expect.anything(), expect.objectContaining({ targetUid: 'user_123' }));
  });

  it('should handle past expired subscription_end_date', async () => {
    const fakeNow = new Date('2026-08-25T12:00:00Z');
    vi.useFakeTimers();
    vi.setSystemTime(fakeNow);
    vi.mocked(verifyAdmin).mockResolvedValue({ uid: 'admin_1', email: 'admin@cobil.kr', role: 'ADMIN', sessionToken: 't1' });
    mockUserDocGet.mockResolvedValue({
      exists: true, data: () => ({ subscription_end_date: { toDate: () => new Date('2025-01-01T00:00:00Z') }, company_code: null }),
    });
    mockUserDocUpdate.mockResolvedValue(undefined);

    const res = await POST(new Request('http://localhost:3000/api/subscriptions/extend', {
      method: 'POST', body: JSON.stringify({ uid: 'expired_user', daysToAdd: 10 }),
    }));
    expect(res.status).toBe(200);
    expect((await res.json()).success).toBe(true);

    const newEndDate: Date = mockUserDocUpdate.mock.calls[0][0].subscription_end_date;
    expect(newEndDate.getTime()).toBeGreaterThan(fakeNow.getTime());
    const expectedBase = new Date(fakeNow);
    expectedBase.setDate(expectedBase.getDate() + 10);
    expect(Math.abs(newEndDate.getTime() - expectedBase.getTime())).toBeLessThan(24 * 60 * 60 * 1000);
    vi.useRealTimers();
  });

  it('should preserve future expiry date when extending active subscription', async () => {
    const fakeNow = new Date('2026-08-25T12:00:00Z');
    vi.useFakeTimers();
    vi.setSystemTime(fakeNow);
    vi.mocked(verifyAdmin).mockResolvedValue({ uid: 'admin_1', email: 'admin@cobil.kr', role: 'ADMIN', sessionToken: 't1' });
    const futureEnd = new Date(fakeNow);
    futureEnd.setDate(futureEnd.getDate() + 20);
    mockUserDocGet.mockResolvedValue({
      exists: true,
      data: () => ({ subscription_end_date: { toDate: () => new Date(futureEnd) }, company_code: null, last_extended_days: 0 }),
    });
    mockUserDocUpdate.mockResolvedValue(undefined);

    const res = await POST(new Request('http://localhost:3000/api/subscriptions/extend', {
      method: 'POST', body: JSON.stringify({ uid: 'active_user', daysToAdd: 10 }),
    }));
    expect(res.status).toBe(200);

    const newEndDate: Date = mockUserDocUpdate.mock.calls[0][0].subscription_end_date;
    const expectedEnd = new Date(futureEnd);
    expectedEnd.setDate(expectedEnd.getDate() + 10);
    expect(Math.abs(newEndDate.getTime() - expectedEnd.getTime())).toBeLessThan(24 * 60 * 60 * 1000);
    vi.useRealTimers();
  });

  it('should ensure planType is not present in write payload', async () => {
    vi.mocked(verifyAdmin).mockResolvedValue({ uid: 'admin_1', email: 'admin@cobil.kr', role: 'ADMIN', sessionToken: 't1' });
    mockUserDocGet.mockResolvedValue({ exists: true, data: () => ({ subscription_end_date: { toDate: () => new Date() }, company_code: null }) });
    mockUserDocUpdate.mockResolvedValue(undefined);

    const res = await POST(new Request('http://localhost:3000/api/subscriptions/extend', {
      method: 'POST', body: JSON.stringify({ uid: 'user_123', daysToAdd: 30 }),
    }));
    expect(res.status).toBe(200);
    expect(mockUserDocUpdate.mock.calls[0][0]).not.toHaveProperty('planType');
  });

  it('should extend from existing expiry date when subscription_end_date is in { seconds } format', async () => {
    const fakeNow = new Date('2026-08-25T12:00:00Z');
    vi.useFakeTimers();
    vi.setSystemTime(fakeNow);
    vi.mocked(verifyAdmin).mockResolvedValue({ uid: 'admin_1', email: 'admin@cobil.kr', role: 'ADMIN', sessionToken: 't1' });
    const futureEnd = new Date(fakeNow);
    futureEnd.setDate(futureEnd.getDate() + 20);
    mockUserDocGet.mockResolvedValue({
      exists: true,
      data: () => ({ subscription_end_date: { seconds: Math.floor(futureEnd.getTime() / 1000) }, company_code: null }),
    });
    mockUserDocUpdate.mockResolvedValue(undefined);

    const res = await POST(new Request('http://localhost:3000/api/subscriptions/extend', {
      method: 'POST', body: JSON.stringify({ uid: 'user_seconds_format', daysToAdd: 10 }),
    }));
    expect(res.status).toBe(200);
    const newEndDate: Date = mockUserDocUpdate.mock.calls[0][0].subscription_end_date;
    const expectedEnd = new Date(futureEnd);
    expectedEnd.setDate(expectedEnd.getDate() + 10);
    expect(Math.abs(newEndDate.getTime() - expectedEnd.getTime())).toBeLessThan(24 * 60 * 60 * 1000);
    vi.useRealTimers();
  });

  it('should accurately store subscription_end_date as KST 23:59:59.999 (UTC 14:59:59.999Z)', async () => {
    const fakeNow = new Date('2026-09-01T00:00:00Z');
    vi.useFakeTimers();
    vi.setSystemTime(fakeNow);
    vi.mocked(verifyAdmin).mockResolvedValue({ uid: 'admin_1', email: 'admin@cobil.kr', role: 'ADMIN', sessionToken: 't1' });
    const existingEnd = new Date('2026-09-11T00:30:00.000Z');
    mockUserDocGet.mockResolvedValue({
      exists: true,
      data: () => ({ subscription_end_date: { toDate: () => new Date(existingEnd) }, company_code: null, last_extended_days: 0 }),
    });
    mockUserDocUpdate.mockResolvedValue(undefined);

    const res = await POST(new Request('http://localhost:3000/api/subscriptions/extend', {
      method: 'POST', body: JSON.stringify({ uid: 'user_kst_verify', daysToAdd: 5 }),
    }));
    expect(res.status).toBe(200);
    const updatePayload = mockUserDocUpdate.mock.calls[0][0];
    const newEndDate: Date = updatePayload.subscription_end_date;
    // 2026-09-11 + 5일 -> KST 2026-09-16 23:59:59.999 -> UTC 2026-09-16T14:59:59.999Z
    expect(newEndDate.toISOString()).toBe('2026-09-16T14:59:59.999Z');
    expect(updatePayload.subscriptionStatus).toBe('ACTIVE');
    vi.useRealTimers();
  });
});
