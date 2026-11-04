import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  getAdminDb: vi.fn(),
  checkWritePermission: vi.fn(),
  executeCrpCalculation: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: mocks.getAdminDb }));
vi.mock('@/utils/permissions', () => ({ checkWritePermission: mocks.checkWritePermission }));
vi.mock('@/services/production/crp/crpService', () => ({
  executeCrpCalculation: mocks.executeCrpCalculation,
}));

import { POST, GET } from './route';

describe('POST & GET /api/production/crp/run', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('인증 실패 시 401 반환', async () => {
    mocks.verifyUser.mockResolvedValue({ error: 'Unauthorized', status: 401 });
    const req = new NextRequest('http://localhost:3000/api/production/crp/run', { method: 'POST' });
    const res = await POST(req);
    expect(res.status).toBe(401);
  });

  it('생산 쓰기 권한 없을 시 403 반환', async () => {
    mocks.verifyUser.mockResolvedValue({
      uid: 'user-1',
      userData: { company_code: 'COMP-1' },
    });
    mocks.checkWritePermission.mockResolvedValue(false);

    const req = new NextRequest('http://localhost:3000/api/production/crp/run', {
      method: 'POST',
      body: JSON.stringify({ startDate: '2026-11-01', endDate: '2026-12-31' }),
    });
    const res = await POST(req);
    expect(res.status).toBe(403);
  });

  it('정상 CRP 계산 실행 시 200 및 스냅샷 반환', async () => {
    mocks.verifyUser.mockResolvedValue({
      uid: 'user-1',
      userData: { company_code: 'COMP-1' },
    });
    mocks.checkWritePermission.mockResolvedValue(true);
    mocks.executeCrpCalculation.mockResolvedValue({
      id: 'crp-run-123',
      bucket_type: 'WEEK',
      heatmap: [],
    });

    const req = new NextRequest('http://localhost:3000/api/production/crp/run', {
      method: 'POST',
      body: JSON.stringify({ startDate: '2026-11-01', endDate: '2026-12-31', bucketType: 'WEEK' }),
    });
    const res = await POST(req);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.data.id).toBe('crp-run-123');
  });

  it('GET: 최근 CRP 실행 결과 조회', async () => {
    mocks.verifyUser.mockResolvedValue({
      uid: 'user-1',
      userData: { company_code: 'COMP-1' },
    });
    const mockSnap = {
      empty: false,
      docs: [{ data: () => ({ id: 'crp-run-recent', heatmap: [] }) }],
    };
    mocks.getAdminDb.mockReturnValue({
      collection: vi.fn(() => ({
        doc: vi.fn(() => ({
          collection: vi.fn(() => ({
            orderBy: vi.fn(() => ({
              limit: vi.fn(() => ({
                get: vi.fn().mockResolvedValue(mockSnap),
              })),
            })),
          })),
        })),
      })),
    });

    const req = new NextRequest('http://localhost:3000/api/production/crp/run');
    const res = await GET(req);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.data.id).toBe('crp-run-recent');
  });
});
