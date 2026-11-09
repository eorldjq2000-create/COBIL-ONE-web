import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { COMPANY_X, COMPANY_Y, dbMocks, membership, resetShellDb } from './shellDbMocks';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(), verifyAccessToken: vi.fn(), write: vi.fn(), read: vi.fn(), loadSeatState: vi.fn(),
  userData: { company_code: 'COMP_X', role: 'staff', permission_level: 10 } as Record<string, unknown>,
}));
vi.mock('@/server/auth/verifyAccessToken', () => ({
  verifyAccessToken: mocks.verifyAccessToken,
}));
vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/firebase-admin', () => {
  const collection = () => ({
    doc: () => ({ get: mocks.read, set: mocks.write, update: mocks.write, delete: mocks.write, collection }),
    where: collection, get: async () => ({ docs: [] }),
  });
  return { getAdminDb: () => ({ collection, runTransaction: mocks.write, batch: mocks.write }) };
});
vi.mock('@/lib/billing/seatPolicy.server', () => ({ loadSeatState: mocks.loadSeatState }));

import { GET as getSeats } from '@/app/api/company/seat-status/route';
import { GET as getBranches, POST as postBranches } from '@/app/api/companies/branches/route';
import { GET as getCodes, POST as postCodes } from '@/app/api/companies/branches/codes/route';
import { resolveAuth } from '@/app/api/company/seat-status/resolveAuth';
import { MODULE_IDS } from '@/lib/billing/seatPolicy';

const endpoints = [
  { name: 'seat-status GET', path: '/api/company/seat-status', handler: getSeats, method: 'GET' },
  { name: 'branches GET', path: '/api/companies/branches', handler: getBranches, method: 'GET' },
  { name: 'branches POST', path: '/api/companies/branches', handler: postBranches, method: 'POST' },
  { name: 'branch codes GET', path: '/api/companies/branches/codes', handler: getCodes, method: 'GET' },
  { name: 'branch codes POST', path: '/api/companies/branches/codes', handler: postCodes, method: 'POST' },
];
function request(endpoint = endpoints[0], headers: Record<string, string> = {}) {
  return new NextRequest(`http://localhost${endpoint.path}`, {
    method: endpoint.method, headers: { authorization: 'Bearer shell-test-placeholder', ...headers },
    ...(endpoint.method === 'POST' ? { body: JSON.stringify({ action: 'set_payday', payday: 25 }) } : {}),
  });
}
function expectNoWrites() {
  expect(mocks.write).not.toHaveBeenCalled();
  expect(mocks.read).not.toHaveBeenCalled();
  expect(dbMocks.query.mock.calls.filter(([sql]) => /\b(INSERT|UPDATE|DELETE|MERGE)\b/i.test(String(sql)))).toEqual([]);
}

describe('attempt 3: 서버 소속과 실제 권한으로 셸 API 인증', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetShellDb();
    mocks.userData = { company_code: 'COMP_X', role: 'staff', permission_level: 10 };
    mocks.verifyAccessToken.mockResolvedValue({ id: '55555555-5555-4555-8555-555555555555',
      role: 'authenticated', payload: {} });
    mocks.verifyUser.mockResolvedValue({ error: 'Unauthorized', status: 401 });
    mocks.read.mockImplementation(async () => ({ exists: true, data: () => mocks.userData }));
    mocks.write.mockResolvedValue(undefined);
    const modules = Object.fromEntries(MODULE_IDS.map(id => [id,
      { included: 0, extra: 0, bonus: 0, capacity: 0, unitPrice: 0, canBuy: false }]));
    mocks.loadSeatState.mockResolvedValue({ companyData: {}, seatModules: [], headcount: 0,
      table: { state: 'ACTIVE', joinCap: 10, modules }, tally: {} });
  });

  describe.each(endpoints)('$name', endpoint => {
    it.each([
      { 'x-company-code': 'COMP_Y' }, { 'x-company-id': COMPANY_Y },
      { 'x-company-id': COMPANY_X, 'x-company-code': 'COMP_Y' },
      { 'x-company-code': 'COMP_X,COMP_Y' }, { 'x-company-code': 'COMP_X%2CCOMP_Y' },
      { 'x-company-id': `${COMPANY_X},${COMPANY_Y}` },
      { 'x-company-id': '' }, { 'x-company-code': '   ' },
    ])('타 회사/충돌 헤더 %j는 403이고 쓰기 0', async headers => {
      const response = await endpoint.handler(request(endpoint, headers));
      expect(response.status).toBe(403);
      expectNoWrites();
      expect(mocks.loadSeatState).not.toHaveBeenCalled();
      expect(mocks.verifyUser).not.toHaveBeenCalled();
    });

    it('소속 없는 사용자는 403이고 쓰기 0', async () => {
      dbMocks.memberships = [];
      const response = await endpoint.handler(request(endpoint, { 'x-company-code': 'COMP_X' }));
      expect(response.status).toBe(403);
      expectNoWrites();
    });

    it.each(['connect', 'query'] as const)('PG %s 실패는 503이고 레거시 인증으로 통과하지 않는다', async method => {
      dbMocks[method].mockRejectedValue(new Error('storage unavailable'));
      mocks.verifyUser.mockResolvedValue({ uid: 'legacy', userData: { company_code: 'COMP_Y', role: 'master' }, status: 200 });
      const response = await endpoint.handler(request(endpoint, { 'x-company-code': 'COMP_X' }));
      expect(response.status).toBe(503);
      expectNoWrites();
      expect(mocks.verifyUser).not.toHaveBeenCalled();
    });
  });

  it('JWT master/회사 Y와 Firestore master가 PG 직원의 회사/권한을 덮지 못한다', async () => {
    mocks.verifyAccessToken.mockResolvedValue({ id: '55555555-5555-4555-8555-555555555555', role: 'master',
      payload: { company_code: 'COMP_Y', user_metadata: { company_code: 'COMP_Y', role: 'master' } } });
    mocks.userData = { company_code: 'COMP_Y', role: 'master', permission_level: 100 };
    const auth = await resolveAuth(request(endpoints[0], { 'x-company-id': COMPANY_X }));
    expect(auth.status).toBe(200);
    expect(auth.userData).toMatchObject({ company_code: 'COMP_X', role: 'staff' });
    expect(auth.userData?.permission_level ?? 0).toBeLessThan(90);
    expect((await postBranches(request(endpoints[2], { 'x-company-id': COMPANY_X }))).status).toBe(403);
    expectNoWrites();
  });

  it('역할/권한이 없는 DB 프로필에 master를 부여하지 않는다', async () => {
    mocks.userData = { company_code: 'COMP_X' };
    const auth = await resolveAuth(request());
    expect(auth.status).toBe(200);
    expect(auth.userData?.role).toBe('staff');
    expect(auth.userData?.permission_level ?? 0).toBe(0);
    expectNoWrites();
  });

  it.each(['active', 'companyActive'] as const)('비활성 %s는 403', async field => {
    dbMocks[field] = false;
    expect((await getSeats(request())).status).toBe(403);
    expectNoWrites();
  });

  it('소속 조회 직후 DB가 소속 해제를 확인하면 403과 롤백을 유지한다', async () => {
    const query = dbMocks.query.getMockImplementation()!;
    dbMocks.query.mockImplementation(async (sql: string, values?: unknown[]) => {
      if (sql.includes('app.begin_request')) throw Object.assign(new Error('forbidden'), { code: '42501' });
      return query(sql, values);
    });
    expect((await getSeats(request())).status).toBe(403);
    expect(dbMocks.query).toHaveBeenCalledWith('ROLLBACK');
    expect(dbMocks.release).toHaveBeenCalledOnce();
    expectNoWrites();
  });

  it.each([{ 'x-company-id': COMPANY_Y }, { 'x-company-code': 'COMP_Y' }])('실제 두 번째 소속 %j의 aal2 대표는 기존 지점 설정에 성공한다', async headers => {
    dbMocks.memberships.push(membership(COMPANY_Y));
    dbMocks.master = true;
    mocks.verifyAccessToken.mockResolvedValue({ id: '55555555-5555-4555-8555-555555555555',
      role: 'authenticated', payload: { aal: 'aal2' } });
    const auth = await resolveAuth(request(endpoints[0], headers));
    expect(auth.userData).toMatchObject({ company_code: 'COMP_Y', role: 'master' });
    const response = await postBranches(request(endpoints[2], headers));
    expect(response.status).toBe(200);
    expect(mocks.write).toHaveBeenCalledExactlyOnceWith({ payday: '25' }, { merge: true });
  });

  it('같은 대표 aal1 로 POST·PATCH·DELETE(지점)와 codes POST → 403 MFA_REQUIRED + DB 쓰기 0 + verifyUser 미호출, aal1 GET → 200', async () => {
    dbMocks.memberships.push(membership(COMPANY_Y));
    dbMocks.master = true;
    mocks.verifyAccessToken.mockResolvedValue({
      id: '55555555-5555-4555-8555-555555555555',
      role: 'authenticated',
      payload: { aal: 'aal1' },
    });

    // POST (지점)
    const postRes = await postBranches(request(endpoints[2], { 'x-company-id': COMPANY_Y }));
    expect(postRes.status).toBe(403);
    expect(await postRes.json()).toMatchObject({ error: 'MFA_REQUIRED' });
    expectNoWrites();
    expect(mocks.verifyUser).not.toHaveBeenCalled();

    // PATCH (지점)
    const patchReq = new NextRequest('http://localhost/api/companies/branches', {
      method: 'PATCH',
      headers: { authorization: 'Bearer shell-test-placeholder', 'x-company-id': COMPANY_Y },
      body: JSON.stringify({ action: 'rename', oldBranchName: '본점', newBranchName: '강남점' }),
    });
    const patchRes = await postBranches(patchReq);
    expect(patchRes.status).toBe(403);
    expect(await patchRes.json()).toMatchObject({ error: 'MFA_REQUIRED' });
    expectNoWrites();
    expect(mocks.verifyUser).not.toHaveBeenCalled();

    // DELETE (지점)
    const deleteReq = new NextRequest('http://localhost/api/companies/branches', {
      method: 'DELETE',
      headers: { authorization: 'Bearer shell-test-placeholder', 'x-company-id': COMPANY_Y },
      body: JSON.stringify({ action: 'delete', branchName: '지점1' }),
    });
    const deleteRes = await postBranches(deleteReq);
    expect(deleteRes.status).toBe(403);
    expect(await deleteRes.json()).toMatchObject({ error: 'MFA_REQUIRED' });
    expectNoWrites();
    expect(mocks.verifyUser).not.toHaveBeenCalled();

    // codes POST
    const codesPostRes = await postCodes(request(endpoints[4], { 'x-company-id': COMPANY_Y }));
    expect(codesPostRes.status).toBe(403);
    expect(await codesPostRes.json()).toMatchObject({ error: 'MFA_REQUIRED' });
    expectNoWrites();
    expect(mocks.verifyUser).not.toHaveBeenCalled();

    // aal1 GET -> 200 (막히지 않음)
    const seatGetRes = await getSeats(request(endpoints[0], { 'x-company-id': COMPANY_Y }));
    expect(seatGetRes.status).toBe(200);

    const branchesGetRes = await getBranches(request(endpoints[1], { 'x-company-id': COMPANY_Y }));
    expect(branchesGetRes.status).toBe(200);

    const codesGetRes = await getCodes(request(endpoints[3], { 'x-company-id': COMPANY_Y }));
    expect(codesGetRes.status).toBe(200);

    expect(mocks.write).not.toHaveBeenCalled();
    expect(dbMocks.query.mock.calls.filter(([sql]) => /\b(INSERT|UPDATE|DELETE|MERGE)\b/i.test(String(sql)))).toEqual([]);
  });

  it('위조 헤더: master=true 사용자라도 타 회사 헤더 위조 시 역할 검사가 아닌 소속 검사로 403이 난다', async () => {
    dbMocks.master = true;
    const response = await postBranches(request(endpoints[2], { 'x-company-id': COMPANY_Y }));
    expect(response.status).toBe(403);
    const body = await response.json();
    expect(body.error).toBe('선택한 회사의 활성 소속이 없습니다.');
    expectNoWrites();
    expect(mocks.verifyUser).not.toHaveBeenCalled();
  });
});
