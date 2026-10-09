import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';

const mockVerifyUser = vi.fn();
vi.mock('@/lib/api-auth', () => ({
  verifyUser: (...args: any[]) => mockVerifyUser(...args),
}));

const mockCheckWritePermission = vi.fn();
vi.mock('@/utils/permissions/serverPermissions', () => ({
  checkWritePermission: (...args: any[]) => mockCheckWritePermission(...args),
}));

vi.mock('@/lib/firebase-admin', () => ({
  getAdminDb: vi.fn(() => ({})),
}));

const mockEnableLotSettings = vi.fn();
vi.mock('@/services/inventory/lotSettings', () => ({
  enableLotSettings: (...args: any[]) => mockEnableLotSettings(...args),
}));

import { PATCH } from './route';

describe('PATCH /api/inventory/lots/settings route', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('비인증 사용자 401', async () => {
    mockVerifyUser.mockResolvedValue({ status: 401, error: 'UNAUTHORIZED' });
    const req = new NextRequest('http://localhost/api/inventory/lots/settings', {
      method: 'PATCH',
      body: JSON.stringify({ list_id: 'W1', item_id: 'I1' }),
    });
    const res = await PATCH(req);
    expect(res.status).toBe(401);
  });

  it('W 권한 없는 사용자 403 FORBIDDEN', async () => {
    mockVerifyUser.mockResolvedValue({
      uid: 'u-viewer',
      userData: { role: 'viewer', company_code: 'COMP-A' },
    });
    mockCheckWritePermission.mockResolvedValue(false);

    const req = new NextRequest('http://localhost/api/inventory/lots/settings', {
      method: 'PATCH',
      body: JSON.stringify({ list_id: 'W1', item_id: 'I1' }),
    });
    const res = await PATCH(req);
    expect(res.status).toBe(403);
    const data = await res.json();
    expect(data.error).toBe('FORBIDDEN');
  });

  it('서비스 에러를 적절한 HTTP 상태코드와 에러코드로 반환', async () => {
    mockVerifyUser.mockResolvedValue({
      uid: 'u-admin',
      userData: { role: 'admin', company_code: 'COMP-A' },
    });

    const errorCases = [
      { code: 'IS_FOOD_REQUIRED', status: 400 },
      { code: 'FOOD_REQUIRES_LOT', status: 400 },
      { code: 'FOOD_NOT_READY', status: 400 },
      { code: 'CANNOT_TURN_OFF_VIA_PATCH', status: 400 },
      { code: 'ITEM_NOT_FOUND', status: 404 },
      { code: 'LOT_RECONCILE_REQUIRED', status: 409 },
    ];

    for (const ec of errorCases) {
      const err: any = new Error(ec.code);
      err.status = ec.status; err.code = ec.code;
      mockEnableLotSettings.mockRejectedValueOnce(err);

      const req = new NextRequest('http://localhost/api/inventory/lots/settings', {
        method: 'PATCH',
        body: JSON.stringify({ list_id: 'W1', item_id: 'I1', lot_tracked: true, is_food: false }),
      });
      const res = await PATCH(req);
      expect(res.status).toBe(ec.status);
      const data = await res.json();
      expect(data.error).toBe(ec.code);
    }
  });

  it('성공 시 200 { success: true, updated: n, legacy_open: n }', async () => {
    mockVerifyUser.mockResolvedValue({
      uid: 'u-admin',
      userData: { role: 'admin', company_code: 'COMP-A' },
    });
    mockEnableLotSettings.mockResolvedValueOnce({ updated: 2, legacy_open: 1 });

    const req = new NextRequest('http://localhost/api/inventory/lots/settings', {
      method: 'PATCH',
      body: JSON.stringify({ list_id: 'W1', item_id: 'I1', lot_tracked: true, is_food: false }),
    });
    const res = await PATCH(req);
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.success).toBe(true);
    expect(data.updated).toBe(2);
    expect(data.legacy_open).toBe(1);
  });
});
