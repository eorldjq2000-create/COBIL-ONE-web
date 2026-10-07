import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  getAdminDb: vi.fn(),
  checkWritePermission: vi.fn(),
  loadMrpInput: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: mocks.getAdminDb }));
vi.mock('@/utils/permissions', () => ({ checkWritePermission: mocks.checkWritePermission }));
vi.mock('@/lib/mrp/mrpDataLoader', () => ({ loadMrpInput: mocks.loadMrpInput }));

import { POST } from './route';

describe('POST /api/production/mps/plan-run', () => {
  let mpsPlansStore: Map<string, any>;
  let ordersStore: Map<string, any>;
  let poWrites: number;
  let orderCreateMock = vi.fn((_d?: any) => Promise.resolve());
  let planUpdateMock = vi.fn((_d?: any) => Promise.resolve());
  let mrpRunSetMock = vi.fn((_d?: any) => Promise.resolve());

  const req = (body: any) =>
    new NextRequest('http://localhost:3000/api/production/mps/plan-run', {
      method: 'POST',
      body: JSON.stringify(body),
    });

  beforeEach(() => {
    vi.clearAllMocks();
    mpsPlansStore = new Map();
    ordersStore = new Map();
    poWrites = 0;
    orderCreateMock = vi.fn().mockResolvedValue(undefined);
    planUpdateMock = vi.fn().mockResolvedValue(undefined);
    mrpRunSetMock = vi.fn().mockResolvedValue(undefined);

    mocks.verifyUser.mockResolvedValue({ status: 200, uid: 'user-1', userData: { company_code: 'COMP-A' } });
    mocks.checkWritePermission.mockResolvedValue(true);
    mocks.loadMrpInput.mockResolvedValue({
      root: {
        itemId: 'PROD-A', itemName: '완제품 A', qtyPerParent: 1, unitPrice: 10000, currentStock: 0,
        children: [{ itemId: 'RAW-1', itemName: '자재 1', qtyPerParent: 3, unitPrice: 100, currentStock: 0 }],
      },
      flags: { unresolvedVendorItems: ['RAW-1'] },
      readCount: 1,
    });

    const mockDb = {
      collection: (col: string) => ({
        doc: (company: string) => ({
          collection: (sub: string) => ({
            doc: (id: string) => ({
              get: () => {
                const data = sub === 'MpsPlans' ? mpsPlansStore.get(id) : sub === 'ProductionOrders' ? ordersStore.get(id) : null;
                return Promise.resolve({ exists: Boolean(data), id, data: () => data });
              },
              update: planUpdateMock,
              create: (d: any) => { if (sub === 'PurchaseOrders') poWrites++; return orderCreateMock(d); },
              set: (d: any) => { if (sub === 'PurchaseOrders') poWrites++; return mrpRunSetMock(d); },
            }),
            where: () => ({ limit: () => ({ get: () => Promise.resolve({ empty: true, docs: [] }) }) }),
          }),
        }),
      }),
    };
    mocks.getAdminDb.mockReturnValue(mockDb);
  });

  it('정상 실행: MrpRuns 1, ProductionOrders create 1(mpsplan-...), plan update 1, required_qty = 자재 qty × 계획수량', async () => {
    mpsPlansStore.set('P-1', { plan_id: 'P-1', item_code: 'PROD-A', scheduled_qty: 10, status: 'CONFIRMED' });
    const res = await POST(req({ planIds: ['P-1'] }));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.results[0]).toMatchObject({ status: 'CREATED', planId: 'P-1', productionOrderId: 'mpsplan-P-1', unresolvedVendorCount: 1 });
    expect(mrpRunSetMock).toHaveBeenCalledTimes(1);
    expect(orderCreateMock).toHaveBeenCalledTimes(1);
    expect(planUpdateMock).toHaveBeenCalledWith(expect.objectContaining({ status: 'ORDER_DRAFTED', production_order_id: 'mpsplan-P-1' }));
    expect(orderCreateMock.mock.calls[0][0].materials[0].required_qty).toBe(30);
    expect(poWrites).toBe(0);
  });

  it('재실행: ALREADY_RUN 판정 시 쓰기 0건 (plan 또는 order 존재)', async () => {
    mpsPlansStore.set('P-2', { plan_id: 'P-2', item_code: 'PROD-A', scheduled_qty: 5, status: 'CONFIRMED', production_order_id: 'mpsplan-P-2' });
    const res = await POST(req({ planIds: ['P-2'] }));
    expect((await res.json()).results[0].status).toBe('ALREADY_RUN');
    expect(mrpRunSetMock).toHaveBeenCalledTimes(0);
    expect(orderCreateMock).toHaveBeenCalledTimes(0);
    expect(planUpdateMock).toHaveBeenCalledTimes(0);
    expect(poWrites).toBe(0);
  });

  it('미확정 plan: NOT_CONFIRMED 판정 및 쓰기 0건', async () => {
    mpsPlansStore.set('P-DRAFT', { plan_id: 'P-DRAFT', status: 'DRAFT' });
    const res = await POST(req({ planIds: ['P-DRAFT'] }));
    expect((await res.json()).results[0].status).toBe('NOT_CONFIRMED');
    expect(orderCreateMock).toHaveBeenCalledTimes(0);
  });

  it('BOM 없음: NO_BOM 판정 및 쓰기 0건', async () => {
    mpsPlansStore.set('P-NOBOM', { plan_id: 'P-NOBOM', item_code: 'NO-BOM', status: 'CONFIRMED' });
    mocks.loadMrpInput.mockResolvedValueOnce({ root: null, flags: {}, readCount: 1 });
    const res = await POST(req({ planIds: ['P-NOBOM'] }));
    expect((await res.json()).results[0].status).toBe('NO_BOM');
    expect(orderCreateMock).toHaveBeenCalledTimes(0);
  });

  it('다른 회사 plan 경로 미접근 및 NOT_FOUND 처리', async () => {
    mpsPlansStore.set('P-OTHER', { plan_id: 'P-OTHER', company_code: 'OTHER', status: 'CONFIRMED' });
    const res = await POST(req({ planIds: ['P-OTHER'] }));
    expect((await res.json()).results[0].status).toBe('NOT_FOUND');
    expect(orderCreateMock).toHaveBeenCalledTimes(0);
  });

  it('planIds 0개·21개 요청 시 400 거절', async () => {
    expect((await POST(req({ planIds: [] }))).status).toBe(400);
    expect((await POST(req({ planIds: Array(21).fill('P') }))).status).toBe(400);
  });

  it('권한 없음 403 거절 및 쓰기 0건', async () => {
    mocks.checkWritePermission.mockResolvedValue(false);
    const res = await POST(req({ planIds: ['P-1'] }));
    expect(res.status).toBe(403);
    expect((await res.json()).error).toContain('canWriteProduction');
    expect(orderCreateMock).toHaveBeenCalledTimes(0);
    expect(poWrites).toBe(0);
  });
});
