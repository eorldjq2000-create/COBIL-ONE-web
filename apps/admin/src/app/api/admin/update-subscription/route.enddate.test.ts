import { describe, it, expect, vi, beforeEach } from 'vitest';
import { POST } from './route';
import { verifyAdmin } from '@/lib/api-auth';

const { mockAdminDb, mockBatchUpdate, mockBatchCommit } = vi.hoisted(() => {
  const mockBatchUpdate = vi.fn();
  const mockBatchCommit = vi.fn().mockResolvedValue(undefined);
  const mockBatch = {
    update: mockBatchUpdate,
    commit: mockBatchCommit,
  };

  const mockCompanyDoc = {
    exists: true,
    data: () => ({ id: 'company_1', company_name: '테스트회사' }),
  };

  const mockUsersSnapshot = {
    forEach: vi.fn(),
  };

  const mockAdminDb = {
    batch: vi.fn(() => mockBatch),
    collection: vi.fn((_colName: string) => ({
      doc: vi.fn((id: string) => ({
        id,
        get: vi.fn().mockResolvedValue(mockCompanyDoc),
      })),
      where: vi.fn(() => ({
        get: vi.fn().mockResolvedValue(mockUsersSnapshot),
      })),
    })),
  };

  return { mockAdminDb, mockBatchUpdate, mockBatchCommit };
});

vi.mock('@/lib/firebase-admin', () => ({
  adminDb: mockAdminDb,
}));

vi.mock('firebase-admin/firestore', () => ({
  FieldValue: {
    serverTimestamp: vi.fn(() => 'SERVER_TIMESTAMP'),
  },
}));

vi.mock('@/lib/api-auth', () => ({
  verifyAdmin: vi.fn(),
}));

vi.mock('@/lib/rateLimit', () => ({
  checkRateLimit: vi.fn().mockResolvedValue({ success: true }),
}));

vi.mock('@/lib/seats/moduleSeats', () => ({
  planSeatUpdate: vi.fn().mockResolvedValue({ updates: {} }),
}));

describe('ADMIN-ENDDATE: POST /api/admin/update-subscription', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(verifyAdmin).mockResolvedValue({
      uid: 'admin_test_uid',
      userData: { role: 'admin' },
      superAdmin: true,
      status: 200,
    } as any);
  });

  it('1. YYYY-MM-DD 날짜 문자열("2026-10-31") -> KST 23:59:59.999(2026-10-31T14:59:59.999Z)로 저장', async () => {
    const req = new Request('http://localhost:3000/api/admin/update-subscription', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        targetType: 'company',
        targetId: 'company_1',
        subscription_end_date: '2026-10-31',
        subscriptionStatus: 'ACTIVE',
      }),
    });

    const res = await POST(req as any);
    expect(res.status).toBe(200);
    expect(mockBatchUpdate).toHaveBeenCalled();
    const updatePayload = mockBatchUpdate.mock.calls[0][1];
    expect(updatePayload.subscription_end_date).toBeInstanceOf(Date);
    expect((updatePayload.subscription_end_date as Date).toISOString()).toBe('2026-10-31T14:59:59.999Z');
    expect(mockBatchCommit).toHaveBeenCalled();
  });

  it('2. ISO 날짜 문자열("2026-10-31T10:00:00.000Z") -> 그대로 유지되어 저장', async () => {
    const isoString = '2026-10-31T10:00:00.000Z';
    const req = new Request('http://localhost:3000/api/admin/update-subscription', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        targetType: 'company',
        targetId: 'company_1',
        subscription_end_date: isoString,
        subscriptionStatus: 'ACTIVE',
      }),
    });

    const res = await POST(req as any);
    expect(res.status).toBe(200);
    expect(mockBatchUpdate).toHaveBeenCalled();
    const updatePayload = mockBatchUpdate.mock.calls[0][1];
    expect(updatePayload.subscription_end_date).toBeInstanceOf(Date);
    expect((updatePayload.subscription_end_date as Date).toISOString()).toBe(isoString);
    expect(mockBatchCommit).toHaveBeenCalled();
  });

  it('3. 유효하지 않은 날짜 문자열("abc") -> 400 반환 및 Firestore 쓰기 0회', async () => {
    const req = new Request('http://localhost:3000/api/admin/update-subscription', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        targetType: 'company',
        targetId: 'company_1',
        subscription_end_date: 'abc',
        subscriptionStatus: 'ACTIVE',
      }),
    });

    const res = await POST(req as any);
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error).toBe('Invalid subscription_end_date');
    expect(mockBatchUpdate).not.toHaveBeenCalled();
    expect(mockBatchCommit).not.toHaveBeenCalled();
  });

  it('4. null -> null로 저장(기존 동작 유지)', async () => {
    const req = new Request('http://localhost:3000/api/admin/update-subscription', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        targetType: 'company',
        targetId: 'company_1',
        subscription_end_date: null,
        subscriptionStatus: 'ACTIVE',
      }),
    });

    const res = await POST(req as any);
    expect(res.status).toBe(200);
    expect(mockBatchUpdate).toHaveBeenCalled();
    const updatePayload = mockBatchUpdate.mock.calls[0][1];
    expect(updatePayload.subscription_end_date).toBeNull();
    expect(mockBatchCommit).toHaveBeenCalled();
  });
});
