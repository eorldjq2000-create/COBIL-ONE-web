import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => {
  const companyDocGet = vi.fn();
  const verifyTokenWithMfa = vi.fn();
  const checkCompanyModules = vi.fn();
  return { companyDocGet, verifyTokenWithMfa, checkCompanyModules };
});

vi.mock('@/lib/api-auth', () => ({
  verifyTokenWithMfa: mocks.verifyTokenWithMfa,
}));

vi.mock('@/lib/subscription/apiModuleGate', () => ({
  checkCompanyModules: mocks.checkCompanyModules,
}));

let equipFixtures: any[] = [];

const makeEquipQueryMock = (fixtures: any[]) => {
  const q: any = {
    where: vi.fn((field: string, op: string, val: any) => {
      let filtered = fixtures;
      if (field === 'branch_uid' && op === 'in' && Array.isArray(val)) {
        filtered = filtered.filter((f) => val.includes(f.branch_uid));
      }
      return makeEquipQueryMock(filtered);
    }),
    get: vi.fn(async () => ({
      docs: fixtures.map((f) => ({
        id: f.id,
        data: () => f,
      })),
    })),
  };
  return q;
};

vi.mock('@/lib/firebaseAdmin', () => ({
  adminDb: {
    collection: vi.fn((colName: string) => {
      if (colName === 'Companies') {
        return {
          doc: vi.fn(() => ({
            get: mocks.companyDocGet,
            collection: vi.fn((subCol: string) => {
              if (subCol === 'Equipments') {
                return makeEquipQueryMock(equipFixtures);
              }
              return {};
            }),
          })),
        };
      }
      return {};
    }),
  },
}));

import { GET } from './route';

describe('GET /api/production/pm branch isolation (BRF1)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.checkCompanyModules.mockResolvedValue(true);
    equipFixtures = [
      { id: 'eq-1', name: '설비B1', branch_uid: 'B1' },
      { id: 'eq-2', name: '설비B2', branch_uid: 'B2' },
      { id: 'eq-3', name: '설비공통', branch_uid: '공통' },
      { id: 'eq-4', name: '설비필드없음' },
    ];
  });

  const makeReq = () => new NextRequest('http://localhost/api/production/pm');

  it('(a) off·지점 직원 -> 변경 전과 동일 (모든 설비 포함)', async () => {
    mocks.companyDocGet.mockResolvedValue({
      exists: true,
      data: () => ({ branch_isolation: false }),
    });
    mocks.verifyTokenWithMfa.mockResolvedValue({
      uid: 'user-b1',
      userData: { company_code: 'COMP_1', branch_uid: 'B1', role: 'user', rank: '사원' },
    });

    const res = await GET(makeReq());
    expect(res.status).toBe(200);
    const json = await res.json();
    const names = json.equipments.map((e: any) => e.equipment_name);
    expect(names).toContain('설비B1');
    expect(names).toContain('설비B2');
    expect(names).toContain('설비공통');
    expect(names).toContain('설비필드없음');
    expect(mocks.companyDocGet).toHaveBeenCalledTimes(1);
  });

  it('(b) on·B1 -> B1+공통, 필드 없음 제외 (fail-closed)', async () => {
    mocks.companyDocGet.mockResolvedValue({
      exists: true,
      data: () => ({ branch_isolation: true }),
    });
    mocks.verifyTokenWithMfa.mockResolvedValue({
      uid: 'user-b1',
      userData: { company_code: 'COMP_1', branch_uid: 'B1', role: 'user', rank: '사원' },
    });

    const res = await GET(makeReq());
    expect(res.status).toBe(200);
    const json = await res.json();
    const names = json.equipments.map((e: any) => e.equipment_name);
    expect(names).toContain('설비B1');
    expect(names).toContain('설비공통');
    expect(names).not.toContain('설비B2');
    expect(names).not.toContain('설비필드없음');
    expect(mocks.companyDocGet).toHaveBeenCalledTimes(1);
  });

  it('(c) on·이사·master -> 전부 포함', async () => {
    mocks.companyDocGet.mockResolvedValue({
      exists: true,
      data: () => ({ branch_isolation: true }),
    });
    mocks.verifyTokenWithMfa.mockResolvedValue({
      uid: 'master-1',
      userData: { company_code: 'COMP_1', branch_uid: 'B1', role: 'master', rank: '사원' },
    });

    const res = await GET(makeReq());
    expect(res.status).toBe(200);
    const json = await res.json();
    const names = json.equipments.map((e: any) => e.equipment_name);
    expect(names).toContain('설비B1');
    expect(names).toContain('설비B2');
    expect(names).toContain('설비공통');
    expect(names).toContain('설비필드없음');
  });

  it('(d) Companies 읽기 1회 검증', async () => {
    mocks.companyDocGet.mockResolvedValue({
      exists: true,
      data: () => ({ branch_isolation: true }),
    });
    mocks.verifyTokenWithMfa.mockResolvedValue({
      uid: 'user-b1',
      userData: { company_code: 'COMP_1', branch_uid: 'B1', role: 'user', rank: '사원' },
    });

    await GET(makeReq());
    expect(mocks.companyDocGet).toHaveBeenCalledTimes(1);
  });
});
