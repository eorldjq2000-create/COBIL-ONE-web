import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  logWORMEvent: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/audit/wormLogger', () => ({ logWORMEvent: mocks.logWORMEvent }));

import * as routeModule from './route';
const { POST } = routeModule;

describe('POST /api/audit/worm', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'user-audit-1',
      userData: { role: 'master', company_code: 'COMP-A' },
    });
    mocks.logWORMEvent.mockResolvedValue({ logId: 'worm-1', wormHash: 'hash-999' });
  });

  it('미인증 요청 시 401 반환 및 WORM 기록 0건', async () => {
    mocks.verifyUser.mockResolvedValue({ status: 401, error: 'Unauthorized' });
    const req = new NextRequest('http://localhost:3000/api/audit/worm', {
      method: 'POST',
      body: JSON.stringify({ actionType: 'CREATE', targetModule: 'FINANCE', targetId: 'doc-1' }),
    });
    const res = await POST(req);
    expect(res.status).toBe(401);
    expect(mocks.logWORMEvent).not.toHaveBeenCalled();
  });

  it('BUG: company_code 누락 시 401 대신 403 반환 (route.ts:26)', async () => {
    // 기대: 회사 정보가 없는 미인증 세션은 401이어야 함
    // 실제: route.ts:26에서 403 반환
    mocks.verifyUser.mockResolvedValue({ status: 200, uid: 'user-1', userData: { role: 'admin' } });
    const req = new NextRequest('http://localhost:3000/api/audit/worm', {
      method: 'POST',
      body: JSON.stringify({ actionType: 'CREATE', targetModule: 'FINANCE', targetId: 'doc-1' }),
    });
    const res = await POST(req);
    expect(res.status).toBe(401);
  });

  it('본문에 다른 operator_uid·company_code 를 넣어도 기록 인자는 세션 uid·세션 회사', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'session-user-1',
      userData: { role: 'staff', company_code: 'COMP-A' },
    });
    const req = new NextRequest('http://localhost:3000/api/audit/worm', {
      method: 'POST',
      body: JSON.stringify({
        actionType: 'CREATE',
        targetModule: 'FINANCE',
        targetId: 'doc-1',
        operator_uid: 'hacker-uid',
        company_code: 'OTHER-CORP',
      }),
    });
    const res = await POST(req);
    expect(res.status).toBe(200);
    expect(mocks.logWORMEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        operator_uid: 'session-user-1',
        company_code: 'COMP-A',
        targetId: 'doc-1',
      })
    );
  });

  it('입력 검증: actionType, targetModule, targetId 누락 시 400 반환', async () => {
    const req = new NextRequest('http://localhost:3000/api/audit/worm', {
      method: 'POST',
      body: JSON.stringify({ actionType: '', targetModule: 'FINANCE', targetId: '' }),
    });
    const res = await POST(req);
    expect(res.status).toBe(400);
    expect(mocks.logWORMEvent).not.toHaveBeenCalled();
  });

  it('BUG: body에 타사 company_code 주입 시 세션 company_code를 덮어씀 (route.ts:38 스프레드 오염)', async () => {
    // 기대: body에 company_code가 있어도 세션의 company_code('COMP-A')가 강제되어야 함
    // 실제: route.ts:35~38에서 { company_code: userCompanyCode, ...payload } 순서로 인해 body의 company_code로 덮어씌워짐
    const req = new NextRequest('http://localhost:3000/api/audit/worm', {
      method: 'POST',
      body: JSON.stringify({
        company_code: 'EVIL_CORP',
        actionType: 'UPDATE',
        targetModule: 'HR',
        targetId: 'emp-10',
      }),
    });
    const res = await POST(req);
    expect(res.status).toBe(200);
    expect(mocks.logWORMEvent).toHaveBeenCalledWith(
      expect.objectContaining({ company_code: 'COMP-A', targetId: 'emp-10' })
    );
  });

  it('정상 권한 및 입력 시 200 반환 및 WORM 기록 성공', async () => {
    const req = new NextRequest('http://localhost:3000/api/audit/worm', {
      method: 'POST',
      body: JSON.stringify({
        actionType: 'APPROVAL',
        targetModule: 'PURCHASE',
        targetId: 'po-100',
        changesBefore: { status: 'PENDING' },
        changesAfter: { status: 'APPROVED' },
      }),
    });
    const res = await POST(req);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.logId).toBe('worm-1');
  });
});
