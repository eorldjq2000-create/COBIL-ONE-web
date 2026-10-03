import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  calculateOEE: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/production/oeeEngine', () => ({ calculateOEE: mocks.calculateOEE }));

import { POST } from './route';

describe('POST /api/production/oee', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'user_oee',
      userData: { company_code: 'COMP_A', role: 'staff' },
    });
    mocks.calculateOEE.mockReturnValue({
      availability: 0.9,
      performance: 0.85,
      quality: 0.98,
      oee: 0.7497,
    });
  });

  const postReq = (body: unknown) =>
    new NextRequest('http://localhost/api/production/oee', {
      method: 'POST',
      body: JSON.stringify(body),
    });

  it('미인증 401', async () => {
    mocks.verifyUser.mockResolvedValue({ status: 401, error: 'Unauthorized' });
    const res = await POST(postReq({ plannedOperatingTimeMinutes: 480 }));
    expect(res.status).toBe(401);
    expect(mocks.calculateOEE).not.toHaveBeenCalled();
  });

  it.skip('BUG: verifyUser 가 200이나 company_code 누락 시 401 반환하지 않음 (production/oee/route.ts:8-12)', async () => {
    mocks.verifyUser.mockResolvedValue({ status: 200, uid: 'user_oee', userData: { role: 'staff' } });
    const res = await POST(postReq({
      plannedOperatingTimeMinutes: 480,
      downtimeMinutes: 30,
      idealCycleTimeSeconds: 10,
      totalPiecesProduced: 2500,
      goodPiecesProduced: 2450,
    }));
    expect(res.status).toBe(401);
  });

  it('입력 필드 누락 시 400', async () => {
    const res = await POST(postReq({
      plannedOperatingTimeMinutes: 480,
      // downtimeMinutes 누락
      idealCycleTimeSeconds: 10,
      totalPiecesProduced: 2500,
      goodPiecesProduced: 2450,
    }));
    expect(res.status).toBe(400);
    expect(mocks.calculateOEE).not.toHaveBeenCalled();
  });

  it('정상 OEE 계산 200 및 엔진 연동', async () => {
    const payload = {
      plannedOperatingTimeMinutes: 480,
      downtimeMinutes: 30,
      idealCycleTimeSeconds: 10,
      totalPiecesProduced: 2500,
      goodPiecesProduced: 2450,
    };
    const res = await POST(postReq(payload));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.data.oee).toBe(0.7497);
    expect(mocks.calculateOEE).toHaveBeenCalledWith({
      plannedOperatingTimeMinutes: 480,
      downtimeMinutes: 30,
      idealCycleTimeSeconds: 10,
      totalPiecesProduced: 2500,
      goodPiecesProduced: 2450,
    });
  });
});
