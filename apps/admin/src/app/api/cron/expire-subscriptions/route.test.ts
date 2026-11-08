import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const mockBatchUpdate = vi.fn();
const mockBatchCommit = vi.fn();
const mockUsersGet = vi.fn();
const mockCompaniesGet = vi.fn();
const mockLogAuditEvent = vi.fn().mockResolvedValue(true);
const mockAutoApprove = vi.fn().mockResolvedValue({ success: true, count: 0, errors: [] });

vi.mock('@/lib/auth/verifyAdmin', () => ({
  constantTimeCompare: vi.fn((a: string, b: string) => a === b),
  createErrorResponse: (msg: string, status: number) =>
    new Response(JSON.stringify({ error: msg }), {
      status,
      headers: { 'Content-Type': 'application/json' },
    }),
  logAuditEvent: (...args: any[]) => mockLogAuditEvent(...args),
  SYSTEM_ACTOR: Object.freeze({ uid: 'system', email: null }),
}));

vi.mock('@/lib/firebase-admin', () => ({
  adminDb: {
    collection: vi.fn((colName: string) => {
      if (colName === 'Users') return { where: vi.fn().mockReturnThis(), get: mockUsersGet };
      if (colName === 'Companies') return { where: vi.fn().mockReturnThis(), get: mockCompaniesGet };
      return {};
    }),
    batch: vi.fn(() => ({ update: mockBatchUpdate, commit: mockBatchCommit })),
  },
}));

vi.mock('@/lib/billing/subscriptionRefund', () => ({
  autoApproveOverdueConsumer: (...args: any[]) => mockAutoApprove(...args),
}));

import { GET } from './route';

describe('Cron Expire Subscriptions API Route', () => {
  const originalEnv = process.env;

  beforeEach(() => {
    vi.clearAllMocks();
    process.env = { ...originalEnv };
    mockUsersGet.mockResolvedValue({ docs: [] });
    mockCompaniesGet.mockResolvedValue({ docs: [] });
    mockLogAuditEvent.mockResolvedValue(true);
    mockAutoApprove.mockResolvedValue({ success: true, count: 0, errors: [] });
  });

  afterEach(() => {
    process.env = originalEnv;
  });

  it('should return 500 fail-closed when CRON_SECRET environment variable is missing', async () => {
    delete process.env.CRON_SECRET;
    const request = new Request('http://localhost:3000/api/cron/expire-subscriptions', { method: 'GET' });
    const res = await GET(request);
    expect(res.status).toBe(500);
    expect((await res.json()).error).toContain('CONFIG_ERROR');
    expect(mockUsersGet).not.toHaveBeenCalled();
  });

  it('should return 401 when Authorization header is missing', async () => {
    process.env.CRON_SECRET = 'valid_cron_secret_123';
    const request = new Request('http://localhost:3000/api/cron/expire-subscriptions', { method: 'GET' });
    const res = await GET(request);
    expect(res.status).toBe(401);
    expect((await res.json()).error).toContain('AUTH_MISSING');
  });

  it('should return 401 when Bearer token is invalid or wrong length', async () => {
    process.env.CRON_SECRET = 'super_secret_cron_key_999';
    const request = new Request('http://localhost:3000/api/cron/expire-subscriptions', {
      method: 'GET',
      headers: { authorization: 'Bearer wrong_secret_token' },
    });
    const res = await GET(request);
    expect(res.status).toBe(401);
    expect((await res.json()).error).toContain('AUTH_FAILED');
  });

  it('should process expired active subscriptions for Users when valid secret token is provided', async () => {
    process.env.CRON_SECRET = 'super_secret_cron_key_999';
    const mockDoc1 = { ref: { id: 'user_expired_1' } };
    const mockDoc2 = { ref: { id: 'user_expired_2' } };

    mockUsersGet.mockResolvedValue({ docs: [mockDoc1, mockDoc2] });
    mockCompaniesGet.mockResolvedValue({ docs: [] });
    mockBatchCommit.mockResolvedValue(undefined);

    const request = new Request('http://localhost:3000/api/cron/expire-subscriptions', {
      method: 'GET',
      headers: { authorization: 'Bearer super_secret_cron_key_999' },
    });

    const res = await GET(request);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.processedCount).toBe(2);
    expect(mockBatchUpdate).toHaveBeenCalledTimes(2);
    expect(mockBatchCommit).toHaveBeenCalledTimes(1);
    expect(mockLogAuditEvent).toHaveBeenCalledTimes(1);
    expect(mockAutoApprove).toHaveBeenCalled();
  });

  it('Companies 만료 반영: 만료된 Companies 문서도 EXPIRED 로 업데이트된다', async () => {
    process.env.CRON_SECRET = 'super_secret_cron_key_999';
    const mockUserDoc = { ref: { id: 'user_exp_1' } };
    const mockCompDoc1 = { ref: { id: 'comp_exp_1' } };
    const mockCompDoc2 = { ref: { id: 'comp_exp_2' } };

    mockUsersGet.mockResolvedValue({ docs: [mockUserDoc] });
    mockCompaniesGet.mockResolvedValue({ docs: [mockCompDoc1, mockCompDoc2] });
    mockBatchCommit.mockResolvedValue(undefined);

    const request = new Request('http://localhost:3000/api/cron/expire-subscriptions', {
      method: 'GET',
      headers: { authorization: 'Bearer super_secret_cron_key_999' },
    });

    const res = await GET(request);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.processedCount).toBe(3);
    expect(body.usersCount).toBe(1);
    expect(body.companiesCount).toBe(2);

    expect(mockBatchUpdate).toHaveBeenCalledTimes(3);
    expect(mockBatchUpdate).toHaveBeenCalledWith(mockCompDoc1.ref, expect.objectContaining({ subscriptionStatus: 'EXPIRED' }));
    expect(mockBatchUpdate).toHaveBeenCalledWith(mockCompDoc2.ref, expect.objectContaining({ subscriptionStatus: 'EXPIRED' }));
    expect(mockBatchCommit).toHaveBeenCalledTimes(1);
    expect(mockLogAuditEvent).toHaveBeenCalledTimes(1);
    expect(mockAutoApprove).toHaveBeenCalled();
  });

  it('should not invoke batch commit if no active subscriptions are expired in both Users and Companies', async () => {
    process.env.CRON_SECRET = 'super_secret_cron_key_999';
    mockUsersGet.mockResolvedValue({ docs: [] });
    mockCompaniesGet.mockResolvedValue({ docs: [] });

    const request = new Request('http://localhost:3000/api/cron/expire-subscriptions', {
      method: 'GET',
      headers: { authorization: 'Bearer super_secret_cron_key_999' },
    });

    const res = await GET(request);
    expect(res.status).toBe(200);
    expect((await res.json()).processedCount).toBe(0);
    expect(mockBatchCommit).not.toHaveBeenCalled();
    expect(mockLogAuditEvent).toHaveBeenCalledTimes(1);
    expect(mockAutoApprove).toHaveBeenCalled();
  });

  it('감사 기록 실패 시에도 500을 내지 않고 200 반환 및 자동승인이 계속 실행된다', async () => {
    process.env.CRON_SECRET = 'super_secret_cron_key_999';
    const mockDoc1 = { ref: { id: 'user_expired_1' } };
    mockUsersGet.mockResolvedValue({ docs: [mockDoc1] });
    mockCompaniesGet.mockResolvedValue({ docs: [] });
    mockBatchCommit.mockResolvedValue(undefined);
    mockLogAuditEvent.mockResolvedValueOnce(false); // 감사 기록 실패

    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const request = new Request('http://localhost:3000/api/cron/expire-subscriptions', {
      method: 'GET',
      headers: { authorization: 'Bearer super_secret_cron_key_999' },
    });

    const res = await GET(request);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(mockBatchCommit).toHaveBeenCalledTimes(1);
    expect(warnSpy).toHaveBeenCalledWith(expect.stringContaining('[CRON_AUDIT_WARN]'));
    expect(mockAutoApprove).toHaveBeenCalled();
    warnSpy.mockRestore();
  });
});
