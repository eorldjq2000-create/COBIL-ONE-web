import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  getAdminDb: vi.fn(),
  checkWritePermission: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: mocks.getAdminDb }));
vi.mock('@/utils/permissions', () => ({ checkWritePermission: mocks.checkWritePermission }));
vi.mock('firebase-admin/firestore', () => ({
  FieldValue: { serverTimestamp: vi.fn(() => 'server-timestamp') },
}));

import { POST } from './route';

describe('POST /api/production/return branch isolation (BR-D6)', () => {
  let writtenSets: Array<{ ref: any; data: any }>;
  let writtenUpdates: Array<{ ref: any; data: any }>;

  beforeEach(() => {
    vi.clearAllMocks();
    mocks.checkWritePermission.mockResolvedValue(true);
    writtenSets = [];
    writtenUpdates = [];
  });

  const setupMockDb = ({
    orderBranch,
  }: {
    orderBranch?: string;
  }) => {
    const orderData = {
      status: 'IN_PROGRESS',
      warehouse_id: 'wh-main',
      warehouse_name: '제1창고',
      required_materials: [{ name: '자재A', required_qty: 10, sku_code: 'MAT-A' }],
      returned_materials: [],
      ...(orderBranch ? { branch_uid: orderBranch } : {}),
    };

    const invItems = [
      { id: 'item-1', item_name: '자재A', quantity: 50, sku_code: 'MAT-A' },
    ];

    const createDocRef = (path: string): any => ({
      id: path.split('/').pop() || 'mock-id',
      path,
      collection: vi.fn((sub: string) => ({
        doc: vi.fn((docId?: string) => createDocRef(`${path}/${sub}/${docId || 'auto-id'}`)),
      })),
      data: () => ({}),
    });

    const runTransaction = vi.fn(async (cb: any) => {
      const transaction = {
        get: vi.fn(async (ref: any) => {
          if (ref.path?.includes('ProductionOrders/ORD-01')) {
            return { exists: true, data: () => orderData };
          }
          return {
            docs: invItems.map((it) => ({
              id: it.id,
              ref: createDocRef(`Items/${it.id}`),
              data: () => it,
            })),
          };
        }),
        set: vi.fn((ref: any, data: any) => {
          writtenSets.push({ ref, data });
        }),
        update: vi.fn((ref: any, data: any) => {
          writtenUpdates.push({ ref, data });
        }),
      };
      return await cb(transaction);
    });

    mocks.getAdminDb.mockReturnValue({
      collection: vi.fn((col: string) => ({
        doc: vi.fn((docId?: string) => ({
          ...createDocRef(`${col}/${docId || 'id'}`),
          collection: vi.fn((subCol: string) => ({
            doc: vi.fn((subId?: string) => createDocRef(`${col}/${docId || 'id'}/${subCol}/${subId || 'sub-id'}`)),
          })),
        })),
      })),
      runTransaction,
    });
  };

  const createReq = (body: any) =>
    new NextRequest('http://localhost:3000/api/production/return', {
      method: 'POST',
      body: JSON.stringify(body),
    });

  const validPayload = {
    orderId: 'ORD-01',
    items: [{ name: '자재A', qty: 3 }],
  };

  it('(a) 작성자 branch_uid B1, 원천 지점 없음 → Inventory_Transactions에 B1 기록', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'user-b1',
      userData: { company_code: 'COMP-A', branch_uid: 'B1' },
    });
    setupMockDb({});

    const res = await POST(createReq(validPayload));
    expect(res.status).toBe(200);

    const txSets = writtenSets.filter((s) => s.ref.path?.includes('Inventory_Transactions'));
    expect(txSets.length).toBe(1);
    expect(txSets[0].data.branch_uid).toBe('B1');
    const keys = Object.keys(txSets[0].data);
    expect(keys[keys.length - 1]).toBe('branch_uid');
  });

  it('(b) 작성자 지점 없음 → Inventory_Transactions에 HQ 기록', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'user-hq',
      userData: { company_code: 'COMP-A' },
    });
    setupMockDb({});

    const res = await POST(createReq(validPayload));
    expect(res.status).toBe(200);

    const txSets = writtenSets.filter((s) => s.ref.path?.includes('Inventory_Transactions'));
    expect(txSets.length).toBe(1);
    expect(txSets[0].data.branch_uid).toBe('HQ');
  });

  it('(c) payload branch_uid X 무시 & (d) 원천 있는 파생 → 원천 값 SRC_BRANCH', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'user-b1',
      userData: { company_code: 'COMP-A', branch_uid: 'B1' },
    });
    setupMockDb({ orderBranch: 'SRC_BRANCH' });

    const res = await POST(createReq({ ...validPayload, branch_uid: 'PAYLOAD_X' }));
    expect(res.status).toBe(200);

    const txSets = writtenSets.filter((s) => s.ref.path?.includes('Inventory_Transactions'));
    expect(txSets.length).toBe(1);
    expect(txSets[0].data.branch_uid).toBe('SRC_BRANCH');
  });

  it('(f) 기존 거절 (권한 없음) → 쓰기 0', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'user-b1',
      userData: { company_code: 'COMP-A', branch_uid: 'B1' },
    });
    mocks.checkWritePermission.mockResolvedValue(false);
    setupMockDb({});

    const res = await POST(createReq(validPayload));
    expect(res.status).toBe(403);
    expect(writtenSets.length).toBe(0);
  });
});
