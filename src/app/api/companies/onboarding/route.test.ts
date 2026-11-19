import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  runAllDetectors: vi.fn(),
  update: vi.fn(),
  set: vi.fn(),
  delete: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/onboarding/detect', () => ({ runAllDetectors: mocks.runAllDetectors }));

let mockCompanyData: Record<string, unknown> | null = null;
const mockCompanyDoc = {
  get exists() { return mockCompanyData !== null; },
  data: () => mockCompanyData,
};
const mockCompanyRef = {
  get: vi.fn(async () => mockCompanyDoc),
  update: mocks.update, set: mocks.set, delete: mocks.delete,
};
const mockDb = {
  collection: vi.fn((name: string) => (name === 'Companies' ? { doc: vi.fn(() => mockCompanyRef) } : {})),
  runTransaction: vi.fn(async (cb: (tx: unknown) => Promise<unknown>) => cb({
    get: vi.fn(async () => mockCompanyDoc),
    update: mocks.update, set: mocks.set, delete: mocks.delete,
  })),
};
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: () => mockDb }));

import { GET, POST } from './route';

describe('/api/companies/onboarding', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockCompanyData = {
      subscriptionStatus: 'ACTIVE',
      created_at: new Date('2026-09-20').toISOString(),
      activeModules: { approval: { status: 'ACTIVE' }, core: { status: 'ACTIVE' } },
      onboarding: {},
    };
    mocks.runAllDetectors.mockResolvedValue({});
    // 시계 고정: 생성일(2026-09-20) 11일 뒤 — 60일 표시 창 안. 실제 날짜가 창을 지나며 깨지던 결함(11-20 push 3차 coverage)
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-10-01T00:00:00Z'));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  describe('GET', () => {
    it('returns 401 when unauthenticated and asserts 0 writes', async () => {
      mocks.verifyUser.mockResolvedValue({ error: 'UNAUTHORIZED', status: 401 });
      const res = await GET(new NextRequest('http://localhost/api/companies/onboarding'));
      expect(res.status).toBe(401);
      expect(mocks.update).toHaveBeenCalledTimes(0);
      expect(mocks.set).toHaveBeenCalledTimes(0);
    });

    it('returns 403 for staff role and asserts 0 writes', async () => {
      mocks.verifyUser.mockResolvedValue({ userData: { company_code: 'COMP-1', role: 'staff' } });
      const res = await GET(new NextRequest('http://localhost/api/companies/onboarding'));
      expect(res.status).toBe(403);
      expect(mocks.update).toHaveBeenCalledTimes(0);
      expect(mocks.set).toHaveBeenCalledTimes(0);
    });

    it('returns 200 for master and asserts 0 writes', async () => {
      mocks.verifyUser.mockResolvedValue({ userData: { company_code: 'COMP-1', role: 'master' } });
      const res = await GET(new NextRequest('http://localhost/api/companies/onboarding'));
      expect(res.status).toBe(200);
      const json = await res.json();
      expect(json.success).toBe(true);
      expect(json.visible).toBe(true);
      expect(mocks.update).toHaveBeenCalledTimes(0);
      expect(mocks.set).toHaveBeenCalledTimes(0);
    });

    it('생성 60일이 지나면 OUT_OF_WINDOW 로 숨기고 쓰기 0건', async () => {
      vi.setSystemTime(new Date('2026-11-20T00:00:00Z'));
      mocks.verifyUser.mockResolvedValue({ userData: { company_code: 'COMP-1', role: 'master' } });
      const res = await GET(new NextRequest('http://localhost/api/companies/onboarding'));
      expect(res.status).toBe(200);
      const json = await res.json();
      expect(json.visible).toBe(false);
      expect(json.reason).toBe('OUT_OF_WINDOW');
      expect(mocks.update).toHaveBeenCalledTimes(0);
      expect(mocks.set).toHaveBeenCalledTimes(0);
    });
  });

  describe('POST', () => {
    it('returns 403 for staff role and asserts 0 writes', async () => {
      mocks.verifyUser.mockResolvedValue({ userData: { company_code: 'COMP-1', role: 'staff' }, uid: 'user-staff' });
      const res = await POST(new NextRequest('http://localhost/api/companies/onboarding', {
        method: 'POST', body: JSON.stringify({ action: 'SKIP', step: 'warehouse' }),
      }));
      expect(res.status).toBe(403);
      expect(mocks.update).toHaveBeenCalledTimes(0);
      expect(mocks.set).toHaveBeenCalledTimes(0);
    });

    it('returns 400 for invalid action or proto attack and asserts 0 writes', async () => {
      mocks.verifyUser.mockResolvedValue({ userData: { company_code: 'COMP-1', role: 'master' }, uid: 'user-master' });
      const res1 = await POST(new NextRequest('http://localhost/api/companies/onboarding', {
        method: 'POST', body: JSON.stringify({ action: 'INVALID_ACT', step: 'warehouse' }),
      }));
      expect(res1.status).toBe(400);

      const res2 = await POST(new NextRequest('http://localhost/api/companies/onboarding', {
        method: 'POST', body: JSON.stringify({ action: 'SKIP', step: '__proto__' }),
      }));
      expect(res2.status).toBe(400);
      expect(mocks.update).toHaveBeenCalledTimes(0);
      expect(mocks.set).toHaveBeenCalledTimes(0);
    });

    it('rejects DONE on auto-detected step with 400 STEP_AUTO_DETECTED', async () => {
      mocks.verifyUser.mockResolvedValue({ userData: { company_code: 'COMP-1', role: 'master' }, uid: 'user-master' });
      const res = await POST(new NextRequest('http://localhost/api/companies/onboarding', {
        method: 'POST', body: JSON.stringify({ action: 'DONE', step: 'warehouse' }),
      }));
      expect(res.status).toBe(400);
      const json = await res.json();
      expect(json.error).toBe('STEP_AUTO_DETECTED');
      expect(mocks.update).toHaveBeenCalledTimes(0);
    });

    it('allows DONE on approval and atomically clears step_skipped (REVIEW #18)', async () => {
      mocks.verifyUser.mockResolvedValue({ userData: { company_code: 'COMP-1', role: 'master' }, uid: 'user-master' });
      mockCompanyData = {
        subscriptionStatus: 'ACTIVE',
        created_at: new Date('2026-09-20').toISOString(),
        activeModules: { approval: { status: 'ACTIVE' } },
        onboarding: { step_skipped: { approval: '2026-09-25T00:00:00Z' } },
      };

      const res = await POST(new NextRequest('http://localhost/api/companies/onboarding', {
        method: 'POST', body: JSON.stringify({ action: 'DONE', step: 'approval' }),
      }));
      expect(res.status).toBe(200);
      expect(mocks.update).toHaveBeenCalledTimes(1);

      const updateArg = mocks.update.mock.calls[0][1];
      expect(updateArg.onboarding.step_done.approval).toBeDefined();
      expect(updateArg.onboarding.step_skipped.approval).toBeUndefined();
    });

    it('allows SKIP and atomically clears step_done (REVIEW #18)', async () => {
      mocks.verifyUser.mockResolvedValue({ userData: { company_code: 'COMP-1', role: 'master' }, uid: 'user-master' });
      mockCompanyData = {
        subscriptionStatus: 'ACTIVE',
        created_at: new Date('2026-09-20').toISOString(),
        activeModules: { approval: { status: 'ACTIVE' } },
        onboarding: { step_done: { approval: '2026-09-25T00:00:00Z' } },
      };

      const res = await POST(new NextRequest('http://localhost/api/companies/onboarding', {
        method: 'POST', body: JSON.stringify({ action: 'SKIP', step: 'approval' }),
      }));
      expect(res.status).toBe(200);

      const updateArg = mocks.update.mock.calls[0][1];
      expect(updateArg.onboarding.step_skipped.approval).toBeDefined();
      expect(updateArg.onboarding.step_done.approval).toBeUndefined();
    });

    it('handles DISMISS and REOPEN properly', async () => {
      mocks.verifyUser.mockResolvedValue({ userData: { company_code: 'COMP-1', role: 'master' }, uid: 'user-master' });
      const res1 = await POST(new NextRequest('http://localhost/api/companies/onboarding', {
        method: 'POST', body: JSON.stringify({ action: 'DISMISS' }),
      }));
      expect(res1.status).toBe(200);
      expect(mocks.update.mock.calls[0][1].onboarding.dismissed_at).toBeDefined();

      const res2 = await POST(new NextRequest('http://localhost/api/companies/onboarding', {
        method: 'POST', body: JSON.stringify({ action: 'REOPEN' }),
      }));
      expect(res2.status).toBe(200);
      expect(mocks.update.mock.calls[1][1].onboarding.dismissed_at).toBeNull();
      expect(mocks.update.mock.calls[1][1].onboarding.reopened_at).toBeDefined();
    });
  });
});
