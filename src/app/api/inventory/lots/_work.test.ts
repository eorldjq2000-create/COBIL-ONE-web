import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest, NextResponse } from 'next/server';
import { authorizeLotWork, readJsonBody, lotWorkError } from './_work';
import { LotGuardError } from '@/lib/inventory/lots/lotGuard';

vi.mock('@/lib/api-auth', () => ({
  verifyUser: vi.fn(),
}));

vi.mock('@/lib/firebase-admin', () => ({
  getAdminDb: vi.fn(() => ({})),
}));

vi.mock('@/utils/permissions/serverPermissions', () => ({
  checkWritePermission: vi.fn(),
}));

import { verifyUser } from '@/lib/api-auth';
import { checkWritePermission } from '@/utils/permissions/serverPermissions';

describe('authorizeLotWork & readJsonBody (_work.ts)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('1. 인증 실패 시 401 반환', async () => {
    vi.mocked(verifyUser).mockResolvedValueOnce({
      error: 'UNAUTHORIZED',
      status: 401,
    } as any);

    const req = new NextRequest('http://localhost/api/test');
    const res = await authorizeLotWork(req, 'W');
    expect(res instanceof NextResponse).toBe(true);
    if (res instanceof NextResponse) {
      expect(res.status).toBe(401);
      const json = await res.json();
      expect(json.error).toBe('UNAUTHORIZED');
    }
  });

  it('2. company_code 누락 시 400 반환', async () => {
    vi.mocked(verifyUser).mockResolvedValueOnce({
      uid: 'u1',
      userData: { role: 'admin' },
      status: 200,
    } as any);

    const req = new NextRequest('http://localhost/api/test');
    const res = await authorizeLotWork(req, 'W');
    expect(res instanceof NextResponse).toBe(true);
    if (res instanceof NextResponse) {
      expect(res.status).toBe(400);
      const json = await res.json();
      expect(json.error).toBe('COMPANY_CODE_REQUIRED');
    }
  });

  it('3. role === viewer 일 때 403 반환', async () => {
    vi.mocked(verifyUser).mockResolvedValueOnce({
      uid: 'u1',
      userData: { role: 'viewer', company_code: 'CC' },
      status: 200,
    } as any);

    const req = new NextRequest('http://localhost/api/test');
    const res = await authorizeLotWork(req, 'W');
    expect(res instanceof NextResponse).toBe(true);
    if (res instanceof NextResponse) {
      expect(res.status).toBe(403);
      const json = await res.json();
      expect(json.error).toBe('FORBIDDEN');
    }
  });

  it('4. 일반 직원 + canManageWarehouse 없음: W 모드 403 반환', async () => {
    vi.mocked(verifyUser).mockResolvedValueOnce({
      uid: 'u1',
      userData: { role: 'staff', company_code: 'CC' },
      status: 200,
    } as any);
    vi.mocked(checkWritePermission).mockResolvedValueOnce(false);

    const req = new NextRequest('http://localhost/api/test');
    const res = await authorizeLotWork(req, 'W');
    expect(res instanceof NextResponse).toBe(true);
    if (res instanceof NextResponse) {
      expect(res.status).toBe(403);
    }
  });

  it('5. 일반 직원 + canManageWarehouse 있음: W 통과, M 403 반환', async () => {
    vi.mocked(verifyUser).mockResolvedValue({
      uid: 'u1',
      userData: { role: 'staff', company_code: 'CC', name: '홍길동', rank: '대리' },
      status: 200,
    } as any);
    vi.mocked(checkWritePermission).mockResolvedValue(true);

    const req1 = new NextRequest('http://localhost/api/test');
    const resW = await authorizeLotWork(req1, 'W');
    expect(resW instanceof NextResponse).toBe(false);
    if (!(resW instanceof NextResponse)) {
      expect(resW.cc).toBe('CC');
      expect(resW.actor.uid).toBe('u1');
      expect(resW.actor.name).toBe('홍길동');
    }

    const req2 = new NextRequest('http://localhost/api/test');
    const resM = await authorizeLotWork(req2, 'M');
    expect(resM instanceof NextResponse).toBe(true);
    if (resM instanceof NextResponse) {
      expect(resM.status).toBe(403);
    }
  });

  it('6. master 및 admin: W, M 모드 모두 통과', async () => {
    vi.mocked(verifyUser).mockResolvedValue({
      uid: 'admin_1',
      userData: { role: 'admin', company_code: 'CC' },
      status: 200,
    } as any);

    const reqW = new NextRequest('http://localhost/api/test');
    const resW = await authorizeLotWork(reqW, 'W');
    expect(resW instanceof NextResponse).toBe(false);

    const reqM = new NextRequest('http://localhost/api/test');
    const resM = await authorizeLotWork(reqM, 'M');
    expect(resM instanceof NextResponse).toBe(false);
  });

  it('7. readJsonBody: 8KB 초과 413, 깨진 JSON 400, 정상 JSON 파싱', async () => {
    const bigString = 'x'.repeat(8193);
    const bigReq = new NextRequest('http://localhost/api/test', {
      method: 'POST',
      body: JSON.stringify({ data: bigString }),
    });
    await expect(readJsonBody(bigReq, 8192)).rejects.toThrow('PAYLOAD_TOO_LARGE');

    const invalidReq = new NextRequest('http://localhost/api/test', {
      method: 'POST',
      body: '{ not a json',
    });
    await expect(readJsonBody(invalidReq, 8192)).rejects.toThrow('INVALID_JSON');

    const okReq = new NextRequest('http://localhost/api/test', {
      method: 'POST',
      body: JSON.stringify({ hello: 'world' }),
    });
    const parsed = await readJsonBody(okReq, 8192);
    expect(parsed).toEqual({ hello: 'world' });
  });

  it('8. lotWorkError: LotGuardError 상태/코드 전달', async () => {
    const err = new LotGuardError('CUSTOM_LOT_ERR', 409, { foo: 'bar' });
    const res = lotWorkError(err);
    expect(res.status).toBe(409);
    const json = await res.json();
    expect(json.code).toBe('CUSTOM_LOT_ERR');
    expect(json.detail).toEqual({ foo: 'bar' });
  });
});
