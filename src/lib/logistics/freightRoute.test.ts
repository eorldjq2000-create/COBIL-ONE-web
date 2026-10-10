import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest, NextResponse } from 'next/server';
import { runFreightRoute } from './freightRoute';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  checkViewPermission: vi.fn(),
  requireWarehouseWrite: vi.fn(),
  apiError: vi.fn((err: any, msg: string, status: number) =>
    NextResponse.json({ error: msg }, { status })
  ),
}));

vi.mock('@/lib/firebaseAdmin', () => ({ db: {} }));
vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/utils/permissions/serverPermissions', () => ({
  checkViewPermission: mocks.checkViewPermission,
}));
vi.mock('@/lib/dispatch/requireWarehouseWrite', () => ({
  requireWarehouseWrite: mocks.requireWarehouseWrite,
}));
vi.mock('@/lib/apiErrorResponse', () => ({ apiError: mocks.apiError }));

describe('freightRoute', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.checkViewPermission.mockResolvedValue(true);
    mocks.requireWarehouseWrite.mockResolvedValue(null);
  });

  const makeReq = () => new NextRequest('http://localhost/api/logistics/freight');

  it('rejects unauthenticated requests for V, W, and M without calling work', async () => {
    mocks.verifyUser.mockResolvedValue({ error: '인증 필요', status: 401 });
    const work = vi.fn();

    for (const perm of ['V', 'W', 'M'] as const) {
      const res = await runFreightRoute(makeReq(), perm, work, '실패');
      expect(res.status).toBe(401);
      expect(await res.json()).toEqual({ error: '인증 필요' });
      expect(res.headers.get('Cache-Control')).toBe('no-store');
      expect(work).not.toHaveBeenCalled();
    }
  });

  it('enforces V permission (canViewWarehouse)', async () => {
    mocks.verifyUser.mockResolvedValue({
      uid: 'u1',
      userData: { company_code: 'c1', role: 'user' },
    });
    mocks.checkViewPermission.mockResolvedValue(false);
    const work = vi.fn();

    const res = await runFreightRoute(makeReq(), 'V', work, '실패');
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({ error: '창고 조회 권한(canViewWarehouse)이 없습니다.' });
    expect(res.headers.get('Cache-Control')).toBe('no-store');
    expect(work).not.toHaveBeenCalled();
  });

  it('enforces W permission (requireWarehouseWrite)', async () => {
    mocks.verifyUser.mockResolvedValue({
      uid: 'u1',
      userData: { company_code: 'c1', role: 'user' },
    });
    mocks.requireWarehouseWrite.mockResolvedValue(
      NextResponse.json({ error: '창고 쓰기 권한이 없습니다.' }, { status: 403 })
    );
    const work = vi.fn();

    const res = await runFreightRoute(makeReq(), 'W', work, '실패');
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({ error: '창고 쓰기 권한이 없습니다.' });
    expect(res.headers.get('Cache-Control')).toBe('no-store');
    expect(work).not.toHaveBeenCalled();
  });

  it('enforces M permission: rejects user/manager, allows master/admin', async () => {
    const work = vi.fn().mockResolvedValue({ body: { ok: true } });

    // user -> 403
    mocks.verifyUser.mockResolvedValue({
      uid: 'u1',
      userData: { company_code: 'c1', role: 'user' },
    });
    let res = await runFreightRoute(makeReq(), 'M', work, '실패');
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({ error: '대표·관리자만 할 수 있습니다.' });

    // manager -> 403
    mocks.verifyUser.mockResolvedValue({
      uid: 'u1',
      userData: { company_code: 'c1', role: 'manager' },
    });
    res = await runFreightRoute(makeReq(), 'M', work, '실패');
    expect(res.status).toBe(403);

    // admin -> 200
    mocks.verifyUser.mockResolvedValue({
      uid: 'u1',
      userData: { company_code: 'c1', role: 'admin' },
    });
    res = await runFreightRoute(makeReq(), 'M', work, '실패');
    expect(res.status).toBe(200);

    // master -> 200
    mocks.verifyUser.mockResolvedValue({
      uid: 'u1',
      userData: { company_code: 'c1', role: 'master' },
    });
    res = await runFreightRoute(makeReq(), 'M', work, '실패');
    expect(res.status).toBe(200);
  });

  it('handles 4xx thrown error with code and details', async () => {
    mocks.verifyUser.mockResolvedValue({
      uid: 'u1',
      userData: { company_code: 'c1', role: 'admin' },
    });
    const customErr: any = new Error('달 형식이 올바르지 않습니다.');
    customErr.status = 400;
    customErr.code = 'INVALID_MONTH';
    customErr.details = { field: 'month' };

    const work = vi.fn().mockRejectedValue(customErr);

    const res = await runFreightRoute(makeReq(), 'V', work, '조회 실패');
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({
      error: '달 형식이 올바르지 않습니다.',
      code: 'INVALID_MONTH',
      details: { field: 'month' },
    });
    expect(res.headers.get('Cache-Control')).toBe('no-store');
  });

  it('masks unexpected 500 error via apiError and adds no-store to raw response', async () => {
    mocks.verifyUser.mockResolvedValue({
      uid: 'u1',
      userData: { company_code: 'c1', role: 'admin' },
    });
    const work = vi.fn().mockRejectedValue(new Error('Sensitive DB Connection String'));

    const res = await runFreightRoute(makeReq(), 'V', work, '서버 오류');
    expect(res.status).toBe(500);
    const body = await res.json();
    expect(body.error).toBe('서버 오류');
    expect(JSON.stringify(body)).not.toContain('Sensitive DB');
    expect(res.headers.get('Cache-Control')).toBe('no-store');

    // Also test raw response passing with no-store
    const rawRes = new NextResponse('binary data', {
      headers: { 'Content-Type': 'application/octet-stream' },
    });
    const workRaw = vi.fn().mockResolvedValue({ raw: rawRes });
    const passedRaw = await runFreightRoute(makeReq(), 'V', workRaw, '성공');
    expect(passedRaw.headers.get('Cache-Control')).toBe('no-store');
    expect(await passedRaw.text()).toBe('binary data');
  });
});
