import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  checkWritePermission: vi.fn(),
  getCostSettings: vi.fn(),
  saveCostSettings: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/utils/permissions/serverPermissions', () => ({
  checkWritePermission: mocks.checkWritePermission,
}));
vi.mock('@/services/costing/costSettingsService', () => ({
  getCostSettings: mocks.getCostSettings,
  saveCostSettings: mocks.saveCostSettings,
}));
vi.mock('@/lib/firebase-admin', () => ({
  getAdminDb: vi.fn(() => ({})),
}));

import { GET, PUT } from './route';

describe('/api/costing/settings', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('GET: 인증된 사용자에게 원가 설정을 반환한다', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      userData: { company_code: 'COMP_A', role: 'admin' },
      uid: 'user1',
    });
    mocks.getCostSettings.mockResolvedValue({
      labor_rate_per_hour: 25000,
      overhead_accounts: ['511'],
      allocation_base: 'LABOR_HOURS',
    });

    const req = new NextRequest('http://localhost/api/costing/settings');
    const res = await GET(req);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.success).toBe(true);
    expect(body.settings.labor_rate_per_hour).toBe(25000);
  });

  it('PUT: 쓰기 권한이 없는 경우 403을 반환한다', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      userData: { company_code: 'COMP_A', role: 'viewer' },
      uid: 'viewer1',
    });
    mocks.checkWritePermission.mockResolvedValue(false);

    const req = new NextRequest('http://localhost/api/costing/settings', {
      method: 'PUT',
      body: JSON.stringify({
        labor_rate_per_hour: 30000,
        overhead_accounts: ['511'],
        allocation_base: 'LABOR_HOURS',
      }),
    });
    const res = await PUT(req);
    expect(res.status).toBe(403);
  });

  it('PUT: 권한이 있는 경우 설정을 저장하고 200을 반환한다', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      userData: { company_code: 'COMP_A', role: 'master' },
      uid: 'admin1',
    });
    mocks.saveCostSettings.mockResolvedValue({
      labor_rate_per_hour: 30000,
      overhead_accounts: ['511', '512'],
      allocation_base: 'LABOR_HOURS',
    });

    const req = new NextRequest('http://localhost/api/costing/settings', {
      method: 'PUT',
      body: JSON.stringify({
        labor_rate_per_hour: 30000,
        overhead_accounts: ['511', '512'],
        allocation_base: 'LABOR_HOURS',
      }),
    });
    const res = await PUT(req);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.success).toBe(true);
    expect(body.settings.labor_rate_per_hour).toBe(30000);
  });
});
