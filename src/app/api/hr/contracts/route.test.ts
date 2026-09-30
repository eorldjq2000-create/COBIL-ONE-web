import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(), getAdminDb: vi.fn(), checkWritePermission: vi.fn(), checkViewPermission: vi.fn(), logAuditAction: vi.fn(),
}));
vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: mocks.getAdminDb }));
vi.mock('@/utils/permissions/serverPermissions', async (importOriginal) => ({ ...(await importOriginal<any>()), checkWritePermission: mocks.checkWritePermission, checkViewPermission: mocks.checkViewPermission }));
vi.mock('@/utils/auditLogger', () => ({ logAuditAction: mocks.logAuditAction }));

import { GET, POST } from './route';

describe('Employment Contracts API (/api/hr/contracts)', () => {
  let mockSet: any, mockUpdate: any;
  let contractsStore: Map<string, any>, usersStore: Map<string, any>;

  beforeEach(() => {
    vi.clearAllMocks();
    mockSet = vi.fn(); mockUpdate = vi.fn();
    contractsStore = new Map(); usersStore = new Map();
    usersStore.set('emp-1', { user_name: '김철수', company_code: 'COMP-A', role: 'staff' });
    usersStore.set('emp-other-comp', { user_name: '박영희', company_code: 'COMP-B', role: 'staff' });
    mocks.checkWritePermission.mockResolvedValue(true);
    mocks.checkViewPermission.mockResolvedValue(false);

    const docMock = (coll: string, id = `id-${Date.now()}`) => ({
      id,
      get: vi.fn(async () => ({ exists: !!(coll === 'Users' ? usersStore.get(id) : contractsStore.get(id)), id, data: () => coll === 'Users' ? usersStore.get(id) : contractsStore.get(id) })),
      set: mockSet.mockImplementation(async (d: any) => contractsStore.set(id, d)),
      update: mockUpdate.mockImplementation(async (u: any) => contractsStore.set(id, { ...contractsStore.get(id), ...u })),
    });

    const collMock = (coll: string) => ({
      doc: vi.fn((id?: string) => docMock(coll, id)),
      get: vi.fn(async () => ({ docs: Array.from(contractsStore.entries()).map(([id, d]) => ({ id, data: () => d })) })),
      where: vi.fn((f: string, op: string, v: any) => ({
        get: vi.fn(async () => ({ docs: Array.from(contractsStore.entries()).filter(([_, d]) => d[f] === v).map(([id, d]) => ({ id, data: () => d })) })),
      })),
    });

    let txQueue = Promise.resolve();
    const runTransaction = vi.fn(async (cb: (tx: any) => Promise<any>) => {
      const execute = async () => cb({
        get: vi.fn(async (ref: any) => ref.get()),
        update: vi.fn((ref: any, u: any) => ref.update(u)),
        set: vi.fn((ref: any, d: any) => ref.set(d)),
      });
      const res = txQueue.then(execute, execute);
      txQueue = res.catch(() => {});
      return res;
    });

    mocks.getAdminDb.mockReturnValue({
      collection: vi.fn((n: string) => n === 'Companies' ? { doc: vi.fn(() => ({ collection: vi.fn(collMock) })) } : collMock(n)),
      runTransaction,
    });
  });

  describe('GET /api/hr/contracts', () => {
    it('인증 실패 시 401을 반환한다', async () => {
      mocks.verifyUser.mockResolvedValue({ status: 401, error: 'Unauthorized' });
      const res = await GET(new NextRequest('http://localhost/api/hr/contracts'));
      expect(res.status).toBe(401);
    });

    it('인사 권한자는 회사 전체 계약서를 조회한다', async () => {
      mocks.verifyUser.mockResolvedValue({ status: 200, uid: 'admin-1', userData: { company_code: 'COMP-A', role: 'admin' } });
      contractsStore.set('ctr-1', { employee_uid: 'emp-1', created_at: '2026-09-01T09:00:00+09:00' }); contractsStore.set('ctr-2', { employee_uid: 'emp-2', created_at: '2026-09-02T09:00:00+09:00' });
      const res = await GET(new NextRequest('http://localhost/api/hr/contracts'));
      expect(res.status).toBe(200);
      expect((await res.json()).contracts.length).toBe(2);
    });

    it('일반 직원은 본인 계약서만 조회한다', async () => {
      mocks.verifyUser.mockResolvedValue({ status: 200, uid: 'emp-1', userData: { company_code: 'COMP-A', role: 'staff' } });
      contractsStore.set('ctr-1', { employee_uid: 'emp-1', created_at: '2026-09-01T09:00:00+09:00' }); contractsStore.set('ctr-2', { employee_uid: 'emp-2', created_at: '2026-09-02T09:00:00+09:00' });
      const res = await GET(new NextRequest('http://localhost/api/hr/contracts'));
      const json = await res.json();
      expect(res.status).toBe(200);
      expect(json.contracts.length).toBe(1);
      expect(json.contracts[0].employee_uid).toBe('emp-1');
    });

    it('부장 + 권한표 canViewHR true -> 전체 목록 조회(where 없음)', async () => {
      mocks.verifyUser.mockResolvedValue({ status: 200, uid: 'bujang-1', userData: { company_code: 'COMP-A', role: 'staff', rank: '부장', rankPermissionMatrix: { 부장: { canViewHR: true } } } });
      mocks.checkViewPermission.mockResolvedValue(true);
      contractsStore.set('ctr-1', { employee_uid: 'emp-1', created_at: '2026-09-01T09:00:00+09:00' }); contractsStore.set('ctr-2', { employee_uid: 'bujang-1', created_at: '2026-09-02T09:00:00+09:00' });
      const res = await GET(new NextRequest('http://localhost/api/hr/contracts'));
      expect(res.status).toBe(200); expect((await res.json()).contracts.length).toBe(2);
      expect(mocks.checkViewPermission).toHaveBeenCalledWith('bujang-1', 'COMP-A', 'canViewHR', expect.anything(), expect.anything());
    });

    it('권한표 false·개인 없음 -> 본인 것만(where employee_uid)', async () => {
      mocks.verifyUser.mockResolvedValue({ status: 200, uid: 'bujang-1', userData: { company_code: 'COMP-A', role: 'staff', rank: '부장' } });
      mocks.checkViewPermission.mockResolvedValue(false);
      contractsStore.set('ctr-1', { employee_uid: 'emp-1', created_at: '2026-09-01T09:00:00+09:00' }); contractsStore.set('ctr-2', { employee_uid: 'bujang-1', created_at: '2026-09-02T09:00:00+09:00' });
      const res = await GET(new NextRequest('http://localhost/api/hr/contracts'));
      const json = await res.json();
      expect(res.status).toBe(200); expect(json.contracts.length).toBe(1); expect(json.contracts[0].employee_uid).toBe('bujang-1');
      expect(mocks.checkViewPermission).toHaveBeenCalledWith('bujang-1', 'COMP-A', 'canViewHR', expect.anything(), expect.anything());
    });

    it('permission_level: 80 만 있고 권한표 false -> 본인 것만(정책 변경 — 옛 우회 제거)', async () => {
      mocks.verifyUser.mockResolvedValue({ status: 200, uid: 'staff-80', userData: { company_code: 'COMP-A', role: 'staff', permission_level: 80 } });
      mocks.checkViewPermission.mockResolvedValue(false);
      contractsStore.set('ctr-1', { employee_uid: 'emp-1', created_at: '2026-09-01T09:00:00+09:00' }); contractsStore.set('ctr-2', { employee_uid: 'staff-80', created_at: '2026-09-02T09:00:00+09:00' });
      const res = await GET(new NextRequest('http://localhost/api/hr/contracts'));
      const json = await res.json();
      expect(res.status).toBe(200); expect(json.contracts.length).toBe(1); expect(json.contracts[0].employee_uid).toBe('staff-80');
      expect(mocks.checkViewPermission).toHaveBeenCalledWith('staff-80', 'COMP-A', 'canViewHR', expect.anything(), expect.anything());
    });
  });

  describe('POST /api/hr/contracts', () => {
    const validCreate = {
      action: 'CREATE', employee_uid: 'emp-1', contract_type: '정규직',
      start_date: '2026-09-01', wage_type: '월급', wage_amount: 3500000, work_hours_per_week: 40, duties: '개발',
    };

    it('인증 실패 시 401을 반환하며 쓰기 0회', async () => {
      mocks.verifyUser.mockResolvedValue({ status: 401, error: 'Unauthorized' });
      const res = await POST(new NextRequest('http://localhost/api/hr/contracts', { method: 'POST', body: JSON.stringify(validCreate) }));
      expect(res.status).toBe(401);
      expect(mockSet).not.toHaveBeenCalled(); expect(mockUpdate).not.toHaveBeenCalled();
    });

    it('사원이 CREATE 시도 시 403을 반환하며 쓰기 0회', async () => {
      mocks.verifyUser.mockResolvedValue({ status: 200, uid: 'staff-1', userData: { company_code: 'COMP-A', role: 'staff', permission_level: 10 } });
      mocks.checkWritePermission.mockResolvedValue(false);
      const res = await POST(new NextRequest('http://localhost/api/hr/contracts', { method: 'POST', body: JSON.stringify(validCreate) }));
      expect(res.status).toBe(403);
      expect(mockSet).not.toHaveBeenCalled(); expect(mockUpdate).not.toHaveBeenCalled();
    });

    it('타사 직원으로 CREATE 시도 시 403을 반환하며 쓰기 0회', async () => {
      mocks.verifyUser.mockResolvedValue({ status: 200, uid: 'admin-1', userData: { company_code: 'COMP-A', role: 'admin' } });
      const res = await POST(new NextRequest('http://localhost/api/hr/contracts', { method: 'POST', body: JSON.stringify({ ...validCreate, employee_uid: 'emp-other-comp' }) }));
      expect(res.status).toBe(403);
      expect(mockSet).not.toHaveBeenCalled(); expect(mockUpdate).not.toHaveBeenCalled();
    });

    it('정상 흐름: CREATE(DRAFT) -> SEND(SENT) -> SIGN(SIGNED, 시각·IP 기록)', async () => {
      mocks.verifyUser.mockResolvedValue({ status: 200, uid: 'admin-1', userData: { company_code: 'COMP-A', role: 'admin', user_name: '인사팀장' } });
      const createRes = await POST(new NextRequest('http://localhost/api/hr/contracts', { method: 'POST', body: JSON.stringify(validCreate) }));
      expect(createRes.status).toBe(201);
      const { contract } = await createRes.json();
      expect(contract.status).toBe('DRAFT');

      const sendRes = await POST(new NextRequest('http://localhost/api/hr/contracts', { method: 'POST', body: JSON.stringify({ action: 'SEND', contract_id: contract.id }) }));
      expect(sendRes.status).toBe(200);
      expect(contractsStore.get(contract.id).status).toBe('SENT');

      mocks.verifyUser.mockResolvedValue({ status: 200, uid: 'emp-1', userData: { company_code: 'COMP-A', role: 'staff', user_name: '김철수' } });
      const signRes = await POST(new NextRequest('http://localhost/api/hr/contracts', {
        method: 'POST', headers: { 'x-forwarded-for': '123.45.67.89', 'user-agent': 'Vitest-Agent' },
        body: JSON.stringify({ action: 'SIGN', contract_id: contract.id }),
      }));
      expect(signRes.status).toBe(200);
      const signed = contractsStore.get(contract.id);
      expect(signed.status).toBe('SIGNED');
      expect(signed.signer_uid).toBe('emp-1');
      expect(signed.sign_ip).toBe('123.45.67.89'); expect(signed.sign_user_agent).toBe('Vitest-Agent');
    });

    it('IP 헤더 없음 → unknown 기록', async () => {
      contractsStore.set('ctr-sent-noip', { employee_uid: 'emp-1', status: 'SENT' });
      mocks.verifyUser.mockResolvedValue({ status: 200, uid: 'emp-1', userData: { company_code: 'COMP-A', role: 'staff' } });
      const signRes = await POST(new NextRequest('http://localhost/api/hr/contracts', { method: 'POST', body: JSON.stringify({ action: 'SIGN', contract_id: 'ctr-sent-noip' }) }));
      expect(signRes.status).toBe(200); expect(contractsStore.get('ctr-sent-noip').sign_ip).toBe('unknown');
    });

    it('이미 SIGNED 동시 서명 → 409', async () => {
      contractsStore.set('ctr-sent-concurrent', { employee_uid: 'emp-1', status: 'SENT' });
      mocks.verifyUser.mockResolvedValue({ status: 200, uid: 'emp-1', userData: { company_code: 'COMP-A', role: 'staff' } });
      const req1 = new NextRequest('http://localhost/api/hr/contracts', { method: 'POST', headers: { 'x-forwarded-for': '1.1.1.1' }, body: JSON.stringify({ action: 'SIGN', contract_id: 'ctr-sent-concurrent' }) });
      const req2 = new NextRequest('http://localhost/api/hr/contracts', { method: 'POST', headers: { 'x-forwarded-for': '2.2.2.2' }, body: JSON.stringify({ action: 'SIGN', contract_id: 'ctr-sent-concurrent' }) });
      const [res1, res2] = await Promise.all([POST(req1), POST(req2)]);
      expect([res1.status, res2.status].sort()).toEqual([200, 409]);
      expect(contractsStore.get('ctr-sent-concurrent').status).toBe('SIGNED');
    });

    it('다른 사람이 SIGN 시도 시 403을 반환하며 쓰기 0회', async () => {
      contractsStore.set('ctr-sent', { employee_uid: 'emp-1', status: 'SENT' });
      mocks.verifyUser.mockResolvedValue({ status: 200, uid: 'other-user', userData: { company_code: 'COMP-A', role: 'staff' } });
      const res = await POST(new NextRequest('http://localhost/api/hr/contracts', { method: 'POST', body: JSON.stringify({ action: 'SIGN', contract_id: 'ctr-sent' }) }));
      expect(res.status).toBe(403); expect(mockUpdate).not.toHaveBeenCalled();
    });

    it('SIGNED 상태인 계약서 UPDATE 시도 시 409를 반환하며 쓰기 0회', async () => {
      contractsStore.set('ctr-signed', { employee_uid: 'emp-1', status: 'SIGNED' });
      mocks.verifyUser.mockResolvedValue({ status: 200, uid: 'admin-1', userData: { company_code: 'COMP-A', role: 'admin' } });
      const res = await POST(new NextRequest('http://localhost/api/hr/contracts', { method: 'POST', body: JSON.stringify({ action: 'UPDATE', contract_id: 'ctr-signed', wage_amount: 5000000 }) }));
      expect(res.status).toBe(409); expect(mockUpdate).not.toHaveBeenCalled();
    });
  });
});
