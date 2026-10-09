import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  getAdminDb: vi.fn(),
  checkWritePermission: vi.fn(),
  checkInboundCapacity: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: mocks.getAdminDb }));
vi.mock('@/utils/permissions', () => ({ checkWritePermission: mocks.checkWritePermission }));
vi.mock('firebase-admin/firestore', () => ({
  FieldValue: { serverTimestamp: vi.fn(() => 'server-timestamp') },
}));
vi.mock('@/lib/inventory/capacityGuard', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/inventory/capacityGuard')>();
  return {
    ...actual,
    checkInboundCapacity: mocks.checkInboundCapacity,
  };
});

import { POST } from './route';

describe('POST /api/warehouse/branch-transfer - capacity guard', () => {
  let runTransactionMock: any;

  beforeEach(() => {
    vi.clearAllMocks();
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'user-1',
      userData: { company_code: 'COMP-1', user_name: '테스터' },
    });
    mocks.checkWritePermission.mockResolvedValue(true);

    runTransactionMock = vi.fn(async (cb) => {
      return cb({
        get: vi.fn(async (ref: any) =>
          ref?.isQuery
            ? { empty: false, docs: [{ ref: { id: 'dest-1' }, data: () => ({ quantity: 5, sku_code: 'SKU-01' }), id: 'dest-1' }] }
            : { exists: true, data: () => ({ quantity: 20, image_url: '' }) }
        ),
        update: vi.fn(),
        set: vi.fn(),
      });
    });

    const docMock: any = vi.fn(() => ({
      collection: vi.fn(() => ({
        doc: docMock,
        where: vi.fn(() => ({ limit: vi.fn(() => ({ isQuery: true })) })),
      })),
    }));

    mocks.getAdminDb.mockReturnValue({
      collection: vi.fn(() => ({ doc: docMock })),
      runTransaction: runTransactionMock,
    });
  });

  it('BLOCK 초과: 409 반환 및 트랜잭션 0회 호출', async () => {
    mocks.checkInboundCapacity.mockResolvedValue({
      over: true,
      policy: 'BLOCK',
      capacity: 50,
      used: 40,
      incomingPallets: 15,
    });

    const req = new NextRequest('http://localhost:3000/api/warehouse/branch-transfer', {
      method: 'POST',
      body: JSON.stringify({
        fromListId: 'WH-FROM',
        toListId: 'WH-TO',
        itemId: 'ITEM-1',
        sku_code: 'SKU-01',
        amount: 10,
      }),
    });

    const res = await POST(req);
    expect(res.status).toBe(409);
    const body = await res.json();
    expect(body.code).toBe('CAPACITY_EXCEEDED');
    expect(body.capacity).toBe(50);
    expect(body.used).toBe(40);
    expect(body.incomingPallets).toBe(15);
    expect(runTransactionMock).not.toHaveBeenCalled();
  });

  it('WARN 초과: 200 반환 및 capacity_warning 응답 병합', async () => {
    mocks.checkInboundCapacity.mockResolvedValue({
      over: true,
      policy: 'WARN',
      capacity: 50,
      used: 45,
      incomingPallets: 10,
    });

    const req = new NextRequest('http://localhost:3000/api/warehouse/branch-transfer', {
      method: 'POST',
      body: JSON.stringify({
        fromListId: 'WH-FROM',
        toListId: 'WH-TO',
        itemId: 'ITEM-1',
        sku_code: 'SKU-01',
        amount: 10,
      }),
    });

    const res = await POST(req);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.capacity_warning).toEqual({
      capacity: 50,
      used: 45,
      incomingPallets: 10,
    });
    expect(runTransactionMock).toHaveBeenCalledTimes(1);
  });

  it('용량 없음(null): 200 기존 응답 유지 및 capacity_warning 미포함', async () => {
    mocks.checkInboundCapacity.mockResolvedValue(null);

    const req = new NextRequest('http://localhost:3000/api/warehouse/branch-transfer', {
      method: 'POST',
      body: JSON.stringify({
        fromListId: 'WH-FROM',
        toListId: 'WH-TO',
        itemId: 'ITEM-1',
        sku_code: 'SKU-01',
        amount: 10,
      }),
    });

    const res = await POST(req);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.capacity_warning).toBeUndefined();
    expect(runTransactionMock).toHaveBeenCalledTimes(1);
  });
});
