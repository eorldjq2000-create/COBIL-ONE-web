import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  getAdminDb: vi.fn(),
  checkWritePermission: vi.fn(),
  executeForecastRun: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: mocks.getAdminDb }));
vi.mock('@/utils/permissions', () => ({ checkWritePermission: mocks.checkWritePermission }));
vi.mock('@/services/production/forecast/forecastRunService', () => ({
  executeForecastRun: mocks.executeForecastRun,
}));

import { POST, GET } from './route';

describe('POST & GET /api/production/forecast/run', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('인증 실패 시 401 반환', async () => {
    mocks.verifyUser.mockResolvedValue({ error: 'Unauthorized', status: 401 });
    const req = new NextRequest('http://localhost:3000/api/production/forecast/run', { method: 'POST' });
    const res = await POST(req);
    expect(res.status).toBe(401);
  });

  it('쓰기 권한 부재 시 403 반환', async () => {
    mocks.verifyUser.mockResolvedValue({
      uid: 'user-1',
      userData: { company_code: 'COMP-1' },
    });
    mocks.checkWritePermission.mockResolvedValue(false);
    const req = new NextRequest('http://localhost:3000/api/production/forecast/run', {
      method: 'POST',
      body: JSON.stringify({ targetMonth: '2026-05' }),
    });
    const res = await POST(req);
    expect(res.status).toBe(403);
  });

  it('정상 예측 실행 시 snapshot 반환', async () => {
    mocks.verifyUser.mockResolvedValue({
      uid: 'user-1',
      userData: { company_code: 'COMP-1' },
    });
    mocks.checkWritePermission.mockResolvedValue(true);
    mocks.executeForecastRun.mockResolvedValue({
      targetMonth: '2026-05',
      items: [],
      generatedAt: '2026-05-01T00:00:00Z',
    });

    const req = new NextRequest('http://localhost:3000/api/production/forecast/run', {
      method: 'POST',
      body: JSON.stringify({ targetMonth: '2026-05' }),
    });
    const res = await POST(req);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.data.targetMonth).toBe('2026-05');
  });

  it('GET: 저장된 예측 스냅샷 조회', async () => {
    mocks.verifyUser.mockResolvedValue({
      uid: 'user-1',
      userData: { company_code: 'COMP-1' },
    });
    const mockDocGet = vi.fn().mockResolvedValue({
      exists: true,
      data: () => ({ targetMonth: '2026-05', items: [] }),
    });
    mocks.getAdminDb.mockReturnValue({
      collection: vi.fn(() => ({
        doc: vi.fn(() => ({
          collection: vi.fn(() => ({
            doc: vi.fn(() => ({ get: mockDocGet })),
          })),
        })),
      })),
    });

    const req = new NextRequest('http://localhost:3000/api/production/forecast/run?month=2026-05');
    const res = await GET(req);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.data.targetMonth).toBe('2026-05');
  });
});
