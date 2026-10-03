import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => {
  const mockSet = vi.fn();
  const mockUpdate = vi.fn();
  const mockSubDoc = vi.fn(() => ({ id: 'client-1', set: mockSet, update: mockUpdate }));
  const mockDoc = vi.fn(() => ({ collection: vi.fn(() => ({ doc: mockSubDoc })) }));
  return {
    verifyUser: vi.fn(),
    checkWritePermission: vi.fn(),
    mockSet,
    mockUpdate,
    adminDb: { collection: vi.fn(() => ({ doc: mockDoc })) },
  };
});

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/firebaseAdmin', () => ({ adminDb: mocks.adminDb }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: vi.fn(), adminApp: {} }));
vi.mock('@/utils/permissions', () => ({ checkWritePermission: mocks.checkWritePermission }));

import { POST } from './route';
import { PUT } from './[id]/route';

describe('Clients Permission and Credit Limit Guard', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('권한 없는 직원 POST -> 403 CLIENT_WRITE_FORBIDDEN 및 쓰기 0건', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'user_staff',
      userData: { company_code: 'CO_1', uid: 'user_staff', role: 'staff', rank: '사원' },
    });
    mocks.checkWritePermission.mockResolvedValue(false);

    const req = new NextRequest('http://localhost:3000/api/scm/clients', {
      method: 'POST',
      body: JSON.stringify({ client_name: '무권한거래처' }),
    });

    const res = await POST(req);
    expect(res.status).toBe(403);
    const json = await res.json();
    expect(json.error).toBe('CLIENT_WRITE_FORBIDDEN');
    expect(mocks.mockSet).not.toHaveBeenCalled();
  });

  it('영업 쓰기 직원 POST(한도 없음) -> 201 성공', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'user_sales',
      userData: { company_code: 'CO_1', uid: 'user_sales', role: 'staff', rank: '사원' },
    });
    mocks.checkWritePermission.mockImplementation(
      async (_uid: string, _cc: string, moduleKey: string) => moduleKey === 'canWriteSales'
    );

    const req = new NextRequest('http://localhost:3000/api/scm/clients', {
      method: 'POST',
      body: JSON.stringify({ client_name: '영업생성거래처' }),
    });

    const res = await POST(req);
    expect(res.status).toBe(201);
    expect(mocks.mockSet).toHaveBeenCalledTimes(1);
    expect(mocks.mockSet).toHaveBeenCalledWith(
      expect.objectContaining({ client_name: '영업생성거래처', credit_limit: 0 })
    );
  });

  it('영업 쓰기 부장(70) PUT credit_limit -> 403 CREDIT_LIMIT_FORBIDDEN 및 update 0건', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'user_bujang',
      userData: { company_code: 'CO_1', uid: 'user_bujang', role: 'staff', rank: '부장' },
    });
    mocks.checkWritePermission.mockResolvedValue(true);

    const req = new NextRequest('http://localhost:3000/api/scm/clients/c_1', {
      method: 'PUT',
      body: JSON.stringify({
        client_name: '수정거래처',
        credit_limit: 50000000,
      }),
    });

    const res = await PUT(req, { params: Promise.resolve({ id: 'c_1' }) });
    expect(res.status).toBe(403);
    const json = await res.json();
    expect(json.error).toBe('CREDIT_LIMIT_FORBIDDEN');
    expect(mocks.mockUpdate).not.toHaveBeenCalled();
  });

  it('지점장(80) PUT credit_limit -> 200 성공', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'user_branch_mgr',
      userData: { company_code: 'CO_1', uid: 'user_branch_mgr', role: 'staff', rank: '지점장' },
    });
    mocks.checkWritePermission.mockResolvedValue(true);

    const req = new NextRequest('http://localhost:3000/api/scm/clients/c_1', {
      method: 'PUT',
      body: JSON.stringify({
        client_name: '수정거래처',
        credit_limit: 50000000,
      }),
    });

    const res = await PUT(req, { params: Promise.resolve({ id: 'c_1' }) });
    expect(res.status).toBe(200);
    expect(mocks.mockUpdate).toHaveBeenCalledTimes(1);
    expect(mocks.mockUpdate).toHaveBeenCalledWith(
      expect.objectContaining({ client_name: '수정거래처', credit_limit: 50000000 })
    );
  });

  it('본문 role: master 무시하고 서버 세션 기준으로 검증', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'user_staff',
      userData: { company_code: 'CO_1', uid: 'user_staff', role: 'staff', rank: '사원' },
    });
    mocks.checkWritePermission.mockResolvedValue(false);

    const postReq = new NextRequest('http://localhost:3000/api/scm/clients', {
      method: 'POST',
      body: JSON.stringify({
        client_name: '위조시도거래처',
        role: 'master',
        rank: '대표',
        credit_limit: 10000000,
      }),
    });

    const postRes = await POST(postReq);
    expect(postRes.status).toBe(403);
    const postJson = await postRes.json();
    expect(postJson.error).toBe('CLIENT_WRITE_FORBIDDEN');
    expect(mocks.mockSet).not.toHaveBeenCalled();

    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'user_bujang',
      userData: { company_code: 'CO_1', uid: 'user_bujang', role: 'staff', rank: '부장' },
    });
    mocks.checkWritePermission.mockResolvedValue(true);

    const putReq = new NextRequest('http://localhost:3000/api/scm/clients/c_1', {
      method: 'PUT',
      body: JSON.stringify({
        client_name: '수정시도거래처',
        role: 'master',
        credit_limit: 50000000,
      }),
    });

    const putRes = await PUT(putReq, { params: Promise.resolve({ id: 'c_1' }) });
    expect(putRes.status).toBe(403);
    const putJson = await putRes.json();
    expect(putJson.error).toBe('CREDIT_LIMIT_FORBIDDEN');
    expect(mocks.mockUpdate).not.toHaveBeenCalled();
  });

  it('userData 에 uid 필드가 없어도 영업 쓰기 직원 POST 201', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'auth_uid_sales',
      userData: { company_code: 'CO_1', role: 'staff', rank: '사원' },
    });
    mocks.checkWritePermission.mockImplementation(
      async (uid: string, _cc: string, moduleKey: string) =>
        uid === 'auth_uid_sales' && moduleKey === 'canWriteSales'
    );

    const req = new NextRequest('http://localhost:3000/api/scm/clients', {
      method: 'POST',
      body: JSON.stringify({ client_name: 'uid누락거래처' }),
    });

    const res = await POST(req);
    expect(res.status).toBe(201);
    expect(mocks.mockSet).toHaveBeenCalledTimes(1);
    expect(mocks.mockSet).toHaveBeenCalledWith(
      expect.objectContaining({ client_name: 'uid누락거래처', credit_limit: 0 })
    );
  });
});
