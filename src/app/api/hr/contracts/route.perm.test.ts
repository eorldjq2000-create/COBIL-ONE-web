import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  getAdminDb: vi.fn(),
  checkViewPermission: vi.fn(),
  logAuditAction: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: mocks.getAdminDb }));
vi.mock('@/utils/permissions/serverPermissions', async (importOriginal) => {
  const actual = await importOriginal<any>();
  return {
    ...actual,
    checkViewPermission: mocks.checkViewPermission,
  };
});
vi.mock('@/utils/auditLogger', () => ({ logAuditAction: mocks.logAuditAction }));

import { GET, POST } from './route';

describe('/api/hr/contracts route permission tests (attempt 4)', () => {
  const company_code = 'COMP-A';
  let mockSet: any;
  let contractsStore: Map<string, any>;
  let usersStore: Map<string, any>;

  const validCreate = {
    action: 'CREATE',
    employee_uid: 'emp-1',
    contract_type: '정규직',
    start_date: '2026-10-01',
    wage_type: '월급',
    wage_amount: 3500000,
    work_hours_per_week: 40,
    duties: '개발',
  };

  beforeEach(() => {
    vi.clearAllMocks();
    mockSet = vi.fn().mockImplementation(async (d: any) => contractsStore.set('new-id', d));
    contractsStore = new Map([
      ['ctr-1', { employee_uid: 'emp-1', created_at: '2026-09-01T09:00:00+09:00' }],
      ['ctr-2', { employee_uid: 'emp-2', created_at: '2026-09-02T09:00:00+09:00' }],
    ]);
    usersStore = new Map([
      ['emp-1', { user_name: '김철수', company_code, role: 'staff' }],
    ]);

    const docMock = (coll: string, id = 'doc-id') => ({
      id,
      get: vi.fn(async () => {
        const d = coll === 'Users' ? usersStore.get(id) : contractsStore.get(id);
        return { exists: !!d, id, data: () => d };
      }),
      set: mockSet,
    });

    const collMock = (coll: string) => ({
      doc: vi.fn((id?: string) => docMock(coll, id)),
      get: vi.fn(async () => ({ docs: Array.from(contractsStore.entries()).map(([id, d]) => ({ id, data: () => d })) })),
      where: vi.fn((f: string, op: string, v: any) => ({
        get: vi.fn(async () => ({ docs: Array.from(contractsStore.entries()).filter(([_, d]) => d[f] === v).map(([id, d]) => ({ id, data: () => d })) })),
      })),
    });

    mocks.getAdminDb.mockReturnValue({
      collection: vi.fn((n: string) => n === 'Companies' ? { doc: vi.fn(() => ({ collection: vi.fn(collMock) })) } : collMock(n)),
    });
  });

  it('1. 권한표만 canViewHR true (개인 없음) → GET 전체 목록 200 / POST 작성 403 + 쓰기 0회', async () => {
    const callerUser = {
      uid: 'staff-caller',
      company_code,
      role: 'staff',
      rank: '부장',
      rankPermissionMatrix: { 부장: { canViewHR: true } },
    };
    mocks.verifyUser.mockResolvedValue({ status: 200, uid: 'staff-caller', userData: callerUser });
    mocks.checkViewPermission.mockResolvedValue(true);

    // GET: 전체 목록 조회 허용
    const getRes = await GET(new NextRequest('http://localhost/api/hr/contracts'));
    expect(getRes.status).toBe(200);
    const getJson = await getRes.json();
    expect(getJson.contracts.length).toBe(2);

    // POST: 작성은 403 차단 및 쓰기 0회
    const postRes = await POST(new NextRequest('http://localhost/api/hr/contracts', {
      method: 'POST',
      body: JSON.stringify(validCreate),
    }));
    expect(postRes.status).toBe(403);
    const postJson = await postRes.json();
    expect(postJson.error).toBe('인사 계약서 작성 권한이 없습니다');
    expect(mockSet).not.toHaveBeenCalled();
  });

  it('2. 개인 canViewHR true → POST 200 (201)', async () => {
    const callerUser = {
      uid: 'hr-personal',
      company_code,
      role: 'staff',
      rank: '사원',
      custom_permissions: { canViewHR: true, canWriteHR: true },
    };
    mocks.verifyUser.mockResolvedValue({ status: 200, uid: 'hr-personal', userData: callerUser });

    const postRes = await POST(new NextRequest('http://localhost/api/hr/contracts', {
      method: 'POST',
      body: JSON.stringify(validCreate),
    }));
    expect([200, 201]).toContain(postRes.status);
    expect(mockSet).toHaveBeenCalledTimes(1);
  });
});
