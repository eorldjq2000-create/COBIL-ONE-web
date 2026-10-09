import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';

const mockVerifyUser = vi.fn();
vi.mock('@/lib/api-auth', () => ({
  verifyUser: (...args: any[]) => mockVerifyUser(...args),
}));

const mockCheckViewPermission = vi.fn();
vi.mock('@/utils/permissions/serverPermissions', () => ({
  checkViewPermission: (...args: any[]) => mockCheckViewPermission(...args),
}));

vi.mock('@/lib/firebase-admin', () => ({
  getAdminDb: vi.fn(() => ({})),
}));

const mockPreviewReconcile = vi.fn();
const mockCommitReconcile = vi.fn();
vi.mock('@/services/inventory/lotReconcile', () => ({
  previewReconcile: (...args: any[]) => mockPreviewReconcile(...args),
  commitReconcile: (...args: any[]) => mockCommitReconcile(...args),
}));

import { GET, POST } from './route';

describe('inventory lots reconcile route', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('V 로 미리보기 200 & 복구 403', async () => {
    mockVerifyUser.mockResolvedValue({
      uid: 'u_viewer',
      userData: { role: 'viewer', company_code: 'CC', canViewWarehouse: true },
    });
    mockCheckViewPermission.mockResolvedValue(true);
    mockPreviewReconcile.mockResolvedValue({
      A: 10, sigma: 10, quantity: 10, lots: [], legacy_open_actual: 0, needs_corrections: false,
    });

    const getReq = new NextRequest('http://localhost/api/inventory/lots/reconcile?list_id=W1&item_id=I1');
    const getRes = await GET(getReq);
    expect(getRes.status).toBe(200);
    const getData = await getRes.json();
    expect(getData.success).toBe(true);

    const postReq = new NextRequest('http://localhost/api/inventory/lots/reconcile', {
      method: 'POST',
      body: JSON.stringify({
        list_id: 'W1',
        item_id: 'I1',
        reason: '대사 복구',
        idem_key: 'k1',
      }),
    });
    const postRes = await POST(postReq);
    expect(postRes.status).toBe(403);
    const postData = await postRes.json();
    expect(postData.error).toBe('FORBIDDEN');
  });

  it('직원 W 권한만 → 복구 403', async () => {
    mockVerifyUser.mockResolvedValue({
      uid: 'u_staff',
      userData: { role: 'staff', company_code: 'CC', canWriteWarehouse: true },
    });

    const postReq = new NextRequest('http://localhost/api/inventory/lots/reconcile', {
      method: 'POST',
      body: JSON.stringify({
        list_id: 'W1',
        item_id: 'I1',
        reason: '대사 시도',
        idem_key: 'k2',
      }),
    });
    const res = await POST(postReq);
    expect(res.status).toBe(403);
    const data = await res.json();
    expect(data.error).toBe('FORBIDDEN');
  });

  it('다른 회사 품목 또는 없는 품목 404', async () => {
    mockVerifyUser.mockResolvedValue({
      uid: 'u_admin',
      userData: { role: 'admin', company_code: 'CC' },
    });
    mockCheckViewPermission.mockResolvedValue(true);
    const notFoundErr = new Error('ITEM_NOT_FOUND');
    (notFoundErr as any).status = 404;
    mockPreviewReconcile.mockRejectedValue(notFoundErr);
    mockCommitReconcile.mockRejectedValue(notFoundErr);

    const getReq = new NextRequest('http://localhost/api/inventory/lots/reconcile?list_id=W1&item_id=OTHER_ITEM');
    const getRes = await GET(getReq);
    expect(getRes.status).toBe(404);
    const getData = await getRes.json();
    expect(getData.error).toBe('ITEM_NOT_FOUND');

    const postReq = new NextRequest('http://localhost/api/inventory/lots/reconcile', {
      method: 'POST',
      body: JSON.stringify({
        list_id: 'W1',
        item_id: 'OTHER_ITEM',
        reason: '다른 회사 품목 복구',
        idem_key: 'k3',
      }),
    });
    const postRes = await POST(postReq);
    expect(postRes.status).toBe(404);
    const postData = await postRes.json();
    expect(postData.error).toBe('ITEM_NOT_FOUND');
  });

  it('모르는 키(unknown field) 전달 시 400', async () => {
    mockVerifyUser.mockResolvedValue({
      uid: 'u_admin',
      userData: { role: 'admin', company_code: 'CC' },
    });

    const postReq = new NextRequest('http://localhost/api/inventory/lots/reconcile', {
      method: 'POST',
      body: JSON.stringify({
        list_id: 'W1',
        item_id: 'I1',
        reason: '정상 사유',
        idem_key: 'k4',
        unknown_key: 'banned',
      }),
    });
    const res = await POST(postReq);
    expect(res.status).toBe(400);
    const data = await res.json();
    expect(data.error).toBe('INVALID_REQUEST');
  });
});
