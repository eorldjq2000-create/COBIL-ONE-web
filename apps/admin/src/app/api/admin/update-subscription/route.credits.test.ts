import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { POST } from './route';
import { verifyAdmin } from '@/lib/api-auth';
import { _resetRateLimitStore } from '@/lib/rateLimit';

vi.mock('@/lib/api-auth', () => ({ verifyAdmin: vi.fn() }));

const mockCompanyDocGet = vi.fn();
const mockUserDocGet = vi.fn();
const mockBatchUpdate = vi.fn();
const mockBatchCommit = vi.fn();
const mockUsersWhereGet = vi.fn();

vi.mock('@/lib/firebase-admin', () => ({
  adminDb: {
    collection: vi.fn((colName: string) => {
      if (colName === 'Companies') {
        return { doc: vi.fn((id: string) => ({ get: mockCompanyDocGet, ref: { id } })) };
      }
      if (colName === 'Users') {
        return {
          doc: vi.fn((id: string) => ({ get: mockUserDocGet, ref: { id } })),
          where: vi.fn().mockReturnThis(),
          get: mockUsersWhereGet,
        };
      }
      return { doc: vi.fn() };
    }),
    batch: vi.fn(() => ({ update: mockBatchUpdate, commit: mockBatchCommit })),
  },
}));

vi.mock('firebase-admin/firestore', () => ({
  FieldValue: { serverTimestamp: vi.fn(() => 'SERVER_TIMESTAMP') },
}));

describe('Admin Update Subscription - serviceCredits & Error Masking', () => {
  beforeEach(() => {
    _resetRateLimitStore();
    vi.clearAllMocks();
    vi.mocked(verifyAdmin).mockResolvedValue({
      uid: 'admin_1',
      userData: { role: 'admin' },
      superAdmin: true,
      status: 200,
    } as any);
    mockCompanyDocGet.mockResolvedValue({ exists: true });
    mockUsersWhereGet.mockResolvedValue([]);
    mockBatchCommit.mockResolvedValue(undefined);
  });

  it('1. serviceCredits 미전달 → batch.update 인자에 serviceCredits 키 없음 (0으로 덮어쓰지 않음)', async () => {
    const req = new NextRequest('http://localhost:3000/api/admin/update-subscription', {
      method: 'POST',
      body: JSON.stringify({
        targetType: 'company',
        targetId: 'comp_100',
        activeModules: { inventory: true },
        subscriptionStatus: 'ACTIVE',
      }),
    });

    const res = await POST(req);
    expect(res.status).toBe(200);
    expect(mockBatchUpdate).toHaveBeenCalled();

    for (const call of mockBatchUpdate.mock.calls) {
      const payload = call[1];
      expect(payload).toBeDefined();
      expect('serviceCredits' in payload).toBe(false);
    }
  });

  it('2. serviceCredits 전달 → batch.update 인자에 전달된 값 그대로 포함', async () => {
    const req = new NextRequest('http://localhost:3000/api/admin/update-subscription', {
      method: 'POST',
      body: JSON.stringify({
        targetType: 'company',
        targetId: 'comp_100',
        activeModules: { inventory: true },
        subscriptionStatus: 'ACTIVE',
        serviceCredits: 75000,
      }),
    });

    const res = await POST(req);
    expect(res.status).toBe(200);
    expect(mockBatchUpdate).toHaveBeenCalled();

    const companyUpdateCall = mockBatchUpdate.mock.calls[0];
    const payload = companyUpdateCall[1];
    expect(payload.serviceCredits).toBe(75000);
  });

  it('3. 예외 발생 시 500 에러 응답에 error.message 원문(details) 미노출', async () => {
    mockBatchCommit.mockRejectedValueOnce(new Error('Internal sensitive database crash details'));

    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const req = new NextRequest('http://localhost:3000/api/admin/update-subscription', {
      method: 'POST',
      body: JSON.stringify({
        targetType: 'company',
        targetId: 'comp_100',
      }),
    });

    const res = await POST(req);
    expect(res.status).toBe(500);
    const body = await res.json();
    expect(body.error).toBe('Server error');
    expect(body.details).toBeUndefined();
    consoleSpy.mockRestore();
  });
});
