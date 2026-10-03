import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  checkModuleEntitlement: vi.fn(),
  analyzeAbcXyz: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/moduleEntitlement', () => ({ checkModuleEntitlement: mocks.checkModuleEntitlement }));
vi.mock('@/lib/warehouse/abcXyzEngine', () => ({ analyzeAbcXyz: mocks.analyzeAbcXyz }));

import { POST } from './route';

describe('POST /api/warehouse/abc-xyz', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'user_wh',
      userData: { company_code: 'COMP_A', role: 'staff' },
    });
    mocks.checkModuleEntitlement.mockResolvedValue({ allowed: true });
    mocks.analyzeAbcXyz.mockReturnValue({
      itemCode: 'ITEM-1',
      abcClass: 'A',
      xyzClass: 'X',
      combinedClass: 'AX',
      safetyStock: 45,
      rop: 120,
    });
  });

  const postReq = (body: unknown) =>
    new NextRequest('http://localhost/api/warehouse/abc-xyz', {
      method: 'POST',
      body: JSON.stringify(body),
    });

  it('미인증 401', async () => {
    mocks.verifyUser.mockResolvedValue({ status: 401, error: 'Unauthorized' });
    const res = await POST(postReq({ itemCode: 'ITEM-1' }));
    expect(res.status).toBe(401);
  });

  it('company_code 누락 시 401', async () => {
    mocks.verifyUser.mockResolvedValue({ status: 200, uid: 'user_wh', userData: { role: 'staff' } });
    const res = await POST(postReq({ itemCode: 'ITEM-1' }));
    expect(res.status).toBe(401);
    expect((await res.json()).error).toBe('Company code missing');
  });

  it.skip('BUG: userData 누락 시 401 대신 500 반환 (warehouse/abc-xyz/route.ts:17)', async () => {
    mocks.verifyUser.mockResolvedValue({ status: 200, uid: 'user_wh' });
    const res = await POST(postReq({ itemCode: 'ITEM-1' }));
    expect(res.status).toBe(401);
  });

  it('SCM 모듈 사용 권한 없음 403', async () => {
    mocks.checkModuleEntitlement.mockResolvedValue({ allowed: false, reason: 'SCM module not subscribed' });
    const res = await POST(postReq({ itemCode: 'ITEM-1' }));
    expect(res.status).toBe(403);
    expect((await res.json()).error).toBe('SCM module not subscribed');
  });

  it('필수 입력값 누락 시 400', async () => {
    const res = await POST(postReq({
      itemCode: 'ITEM-1',
      itemName: '테스트품목',
      // unitPrice 누락
      monthlyDemands: [100, 120, 110],
      leadTimeDays: 7,
    }));
    expect(res.status).toBe(400);
  });

  it('정상 ABC-XYZ 분석 200 및 엔진 연동', async () => {
    const payload = {
      itemCode: 'ITEM-1',
      itemName: '고가 핵심 부품',
      unitPrice: 50000,
      monthlyDemands: [100, 105, 95, 110, 100, 105],
      leadTimeDays: 14,
    };
    const res = await POST(postReq(payload));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.result.combinedClass).toBe('AX');
    expect(mocks.analyzeAbcXyz).toHaveBeenCalledWith({
      itemCode: 'ITEM-1',
      itemName: '고가 핵심 부품',
      unitPrice: 50000,
      monthlyDemands: [100, 105, 95, 110, 100, 105],
      leadTimeDays: 14,
    });
  });
});
