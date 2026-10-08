import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  checkViewPermission: vi.fn(),
  mockCompanyDoc: { collection: vi.fn(), get: vi.fn() },
  mockDb: { collection: vi.fn() },
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: () => mocks.mockDb }));
vi.mock('@/utils/permissions/serverPermissions', () => ({ checkViewPermission: mocks.checkViewPermission }));

import { GET } from './route';

describe('GET /api/finance/ledger branch isolation (BRF2)', () => {
  const cc = 'COMP_TEST';
  let companyGetCount = 0;
  let companyData: any = {};
  let clientReceivablesList: any[] = [];

  const setupDb = () => {
    companyGetCount = 0;
    mocks.mockDb.collection.mockImplementation((name: string) => {
      if (name === 'Companies') {
        return {
          doc: vi.fn((docCc: string) => ({
            ...mocks.mockCompanyDoc,
            get: vi.fn(async () => {
              companyGetCount++;
              return { exists: true, data: () => companyData };
            }),
            collection: vi.fn((subCol: string) => {
              if (subCol === 'clientReceivables') {
                return {
                  get: vi.fn(async () => ({
                    docs: clientReceivablesList.map((d) => ({
                      id: d.id,
                      data: () => d,
                    })),
                  })),
                  where: vi.fn(() => ({
                    get: vi.fn(async () => ({
                      docs: clientReceivablesList.map((d) => ({
                        id: d.id,
                        data: () => d,
                      })),
                    })),
                  })),
                };
              }
              return { get: vi.fn(async () => ({ docs: [] })) };
            }),
          })),
        };
      }
      return {};
    });
  };

  beforeEach(() => {
    vi.clearAllMocks();
    mocks.checkViewPermission.mockResolvedValue(true);
    clientReceivablesList = [
      { id: 'cr1', client_id: 'c1', client_name: '고객1', type: 'SALE', amount: 100000, branch_uid: 'B1' },
      { id: 'cr2', client_id: 'c2', client_name: '고객2', type: 'SALE', amount: 200000, branch_uid: 'B2' },
      { id: 'cr3', client_id: 'c3', client_name: '고객3', type: 'SALE', amount: 300000, branch_uid: '공통' },
      { id: 'cr4', client_id: 'c4', client_name: '고객4', type: 'SALE', amount: 400000 }, // 필드 없음
    ];
    setupDb();
  });

  it('(a) off·지점 직원 → 응답 = 변경 전과 동일 (픽스처 B1, B2, 필드 없음 문서 포함)', async () => {
    companyData = { branch_isolation: false };
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'u_b1',
      userData: { company_code: cc, role: 'staff', branch_uid: 'B1' },
    });

    const res = await GET(new NextRequest('http://localhost/api/finance/ledger?side=AR'));
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.summary.length).toBe(4);
  });

  it('(b) on·B1 → B1+공통, 필드 없음 제외', async () => {
    companyData = { branch_isolation: true };
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'u_b1',
      userData: { company_code: cc, role: 'staff', branch_uid: 'B1' },
    });

    const res = await GET(new NextRequest('http://localhost/api/finance/ledger?side=AR'));
    expect(res.status).toBe(200);
    const json = await res.json();
    const clientIds = json.summary.map((s: any) => s.client_id);
    expect(clientIds).toContain('c1');
    expect(clientIds).toContain('c3');
    expect(clientIds).not.toContain('c2');
    expect(clientIds).not.toContain('c4');
    expect(json.summary.length).toBe(2);
  });

  it('(c) on·이사·master → 전부 조회', async () => {
    companyData = { branch_isolation: true };
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'u_master',
      userData: { company_code: cc, role: 'master', branch_uid: 'B1' },
    });

    const res = await GET(new NextRequest('http://localhost/api/finance/ledger?side=AR'));
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.summary.length).toBe(4);
  });

  it('(d) Companies 읽기 1회', async () => {
    companyData = { branch_isolation: true };
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'u_b1',
      userData: { company_code: cc, role: 'staff', branch_uid: 'B1' },
    });

    const res = await GET(new NextRequest('http://localhost/api/finance/ledger?side=AR'));
    expect(res.status).toBe(200);
    expect(companyGetCount).toBe(1);
  });
});
