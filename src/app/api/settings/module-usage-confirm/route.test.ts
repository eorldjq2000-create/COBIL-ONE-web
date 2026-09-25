import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  getAdminDb: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: mocks.getAdminDb }));

import { POST } from './route';

describe('POST /api/settings/module-usage-confirm', () => {
  let mockCompanyUpdate: any;

  beforeEach(() => {
    vi.clearAllMocks();
    mockCompanyUpdate = vi.fn().mockResolvedValue(true);
    mocks.getAdminDb.mockReturnValue({
      collection: vi.fn(() => ({
        doc: vi.fn(() => ({
          update: mockCompanyUpdate,
        })),
      })),
    });
  });

  function makeReq(body: any) {
    return new NextRequest('http://localhost/api/settings/module-usage-confirm', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
  }

  it('인증 없음 401 반환', async () => {
    mocks.verifyUser.mockResolvedValue({ error: 'Unauthorized', status: 401 });
    const res = await POST(makeReq({ moduleId: 'finance' }));
    expect(res.status).toBe(401);
    expect(mockCompanyUpdate).not.toHaveBeenCalled();
  });

  it('사원(권한 없음) 403 반환', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'staff-1',
      userData: { company_code: 'COMP_A', role: 'staff', rank: '사원' },
    });
    const res = await POST(makeReq({ moduleId: 'finance' }));
    expect(res.status).toBe(403);
    expect(mockCompanyUpdate).not.toHaveBeenCalled();
  });

  it('잘못된 moduleId 400 반환', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'master-1',
      userData: { company_code: 'COMP_A', role: 'master' },
    });
    const res = await POST(makeReq({ moduleId: 'invalid_module' }));
    expect(res.status).toBe(400);
    expect(mockCompanyUpdate).not.toHaveBeenCalled();
  });

  it('정상 요청: master/대표이사 승인 시 회사 문서 1회 갱신', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'ceo-1',
      userData: { company_code: 'COMP_A', role: 'user', rank: '대표이사' },
    });
    const res = await POST(makeReq({ moduleId: 'finance' }));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.moduleId).toBe('finance');
    expect(mockCompanyUpdate).toHaveBeenCalledTimes(1);
    const updateArg = mockCompanyUpdate.mock.calls[0][0];
    expect(updateArg['activeModules.finance.hasConfirmedUsage']).toBe(true);
    expect(updateArg['activeModules.finance.usageConfirmedAt']).toBeDefined();
  });
});
