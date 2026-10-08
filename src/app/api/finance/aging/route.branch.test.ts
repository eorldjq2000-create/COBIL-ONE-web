import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  getAdminDb: vi.fn(),
  checkViewPermission: vi.fn(),
  mockCompanyDoc: { collection: vi.fn(), get: vi.fn() },
  mockDb: { collection: vi.fn() },
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: mocks.getAdminDb }));
vi.mock('@/utils/permissions/serverPermissions', () => ({ checkViewPermission: mocks.checkViewPermission }));

import { GET } from './route';

describe('GET /api/finance/aging branch isolation (BRF2)', () => {
  const cc = 'COMP_TEST';
  let companyGetCount = 0;
  let companyData: any = {};
  let salesOrdersList: any[] = [];
  let collectionsList: any[] = [];
  let journalEntriesList: any[] = [];

  const setupDb = () => {
    companyGetCount = 0;
    mocks.getAdminDb.mockReturnValue(mocks.mockDb);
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
              if (subCol === 'SalesOrders') {
                return {
                  get: vi.fn(async () => ({
                    docs: salesOrdersList.map((d) => ({ id: d.id, data: () => d })),
                  })),
                };
              }
              if (subCol === 'Collections') {
                return {
                  get: vi.fn(async () => ({
                    docs: collectionsList.map((d) => ({ id: d.id, data: () => d })),
                  })),
                };
              }
              if (subCol === 'JournalEntries') {
                return {
                  where: vi.fn(() => ({
                    get: vi.fn(async () => ({
                      docs: journalEntriesList.map((d) => ({ id: d.id, data: () => d })),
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
    salesOrdersList = [
      { id: 'o1', client_name: '고객1', total_amount: 100000, branch_uid: 'B1', status: 'CONFIRMED' },
      { id: 'o2', client_name: '고객2', total_amount: 200000, branch_uid: 'B2', status: 'CONFIRMED' },
      { id: 'o3', client_name: '고객3', total_amount: 300000, branch_uid: '공통', status: 'CONFIRMED' },
      { id: 'o4', client_name: '고객4', total_amount: 400000, status: 'CONFIRMED' }, // 필드 없음
    ];
    collectionsList = [];
    journalEntriesList = [];
    setupDb();
  });

  it('(a) off·지점 직원 → 응답 = 변경 전과 동일 (픽스처 B1, B2, 필드 없음 문서 포함)', async () => {
    companyData = { branch_isolation: false };
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'u_b1',
      userData: { company_code: cc, role: 'staff', branch_uid: 'B1' },
    });

    const res = await GET(new NextRequest('http://localhost/api/finance/aging'));
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.badDebtCalculation.orders.length).toBe(4);
    expect(json.aging.totalAr).toBe(1000000);
  });

  it('(b) on·B1 → B1+공통, 필드 없음 제외', async () => {
    companyData = { branch_isolation: true };
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'u_b1',
      userData: { company_code: cc, role: 'staff', branch_uid: 'B1' },
    });

    const res = await GET(new NextRequest('http://localhost/api/finance/aging'));
    expect(res.status).toBe(200);
    const json = await res.json();
    const orderIds = json.badDebtCalculation.orders.map((o: any) => o.orderId);
    expect(orderIds).toContain('o1');
    expect(orderIds).toContain('o3');
    expect(orderIds).not.toContain('o2');
    expect(orderIds).not.toContain('o4');
    expect(json.aging.totalAr).toBe(400000);
  });

  it('(c) on·이사·master → 전부 조회', async () => {
    companyData = { branch_isolation: true };
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'u_master',
      userData: { company_code: cc, role: 'master', branch_uid: 'B1' },
    });

    const res = await GET(new NextRequest('http://localhost/api/finance/aging'));
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.badDebtCalculation.orders.length).toBe(4);
    expect(json.aging.totalAr).toBe(1000000);
  });

  it('(d) Companies 읽기 1회', async () => {
    companyData = { branch_isolation: true };
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'u_b1',
      userData: { company_code: cc, role: 'staff', branch_uid: 'B1' },
    });

    const res = await GET(new NextRequest('http://localhost/api/finance/aging'));
    expect(res.status).toBe(200);
    expect(companyGetCount).toBe(1);
  });
});
