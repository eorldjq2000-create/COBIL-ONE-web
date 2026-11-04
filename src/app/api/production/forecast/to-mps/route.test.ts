import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  getAdminDb: vi.fn(),
  checkWritePermission: vi.fn(),
  createMpsDraftsFromForecast: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: mocks.getAdminDb }));
vi.mock('@/utils/permissions', () => ({ checkWritePermission: mocks.checkWritePermission }));
vi.mock('@/services/production/forecast/forecastMpsService', () => ({
  createMpsDraftsFromForecast: mocks.createMpsDraftsFromForecast,
}));

import { POST } from './route';

describe('POST /api/production/forecast/to-mps', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('비어있는 항목 목록 전달 시 400 반환', async () => {
    mocks.verifyUser.mockResolvedValue({
      uid: 'user-1',
      userData: { company_code: 'COMP-1' },
    });
    mocks.checkWritePermission.mockResolvedValue(true);

    const req = new NextRequest('http://localhost:3000/api/production/forecast/to-mps', {
      method: 'POST',
      body: JSON.stringify({ items: [] }),
    });
    const res = await POST(req);
    expect(res.status).toBe(400);
  });

  it('정상 요청 시 초안 생성 서비스 호출 및 건수 반환', async () => {
    mocks.verifyUser.mockResolvedValue({
      uid: 'user-1',
      userData: { company_code: 'COMP-1' },
    });
    mocks.checkWritePermission.mockResolvedValue(true);
    mocks.createMpsDraftsFromForecast.mockResolvedValue({
      success: true,
      count: 2,
      createdPlanIds: ['plan-1', 'plan-2'],
    });

    const items = [
      { itemId: 'BRACKET-A', itemName: '브래킷A', month: '2026-05', qty: 300 },
      { itemId: 'PROD-B', itemName: '제품B', month: '2026-05', qty: 150 },
    ];
    const req = new NextRequest('http://localhost:3000/api/production/forecast/to-mps', {
      method: 'POST',
      body: JSON.stringify({ items }),
    });
    const res = await POST(req);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.count).toBe(2);
  });
});
