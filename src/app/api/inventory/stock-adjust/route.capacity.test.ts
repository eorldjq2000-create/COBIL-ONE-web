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
vi.mock('@/lib/webhooks/emitWebhook', () => ({
  emitWebhook: vi.fn(),
}));
vi.mock('@/lib/inventory/capacityGuard', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/inventory/capacityGuard')>();
  return {
    ...actual,
    checkInboundCapacity: mocks.checkInboundCapacity,
  };
});

import { POST } from './route';

describe('POST /api/inventory/stock-adjust - capacity guard', () => {
  let runTransactionMock: any;

  beforeEach(() => {
    vi.clearAllMocks();
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'user-1',
      userData: { company_code: 'company-a', role: 'manager', is_approved: true },
    });
    mocks.checkWritePermission.mockResolvedValue(true);

    runTransactionMock = vi.fn(async (cb: any) => {
      const mockTx = {
        get: vi.fn().mockResolvedValue({
          empty: false,
          docs: [
            {
              id: 'item-doc-1',
              ref: { id: 'item-doc-1' },
              data: () => ({ sku_code: 'MAT-01', quantity: 10, safety_stock: 5, item_name: '자재A' }),
            },
          ],
        }),
        update: vi.fn(),
        set: vi.fn(),
      };
      return cb(mockTx);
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

  it('IN: BLOCK 초과 시 409 반환 및 트랜잭션 0회 실행', async () => {
    mocks.checkInboundCapacity.mockResolvedValue({
      over: true,
      policy: 'BLOCK',
      capacity: 100,
      used: 90,
      incomingPallets: 20,
    });

    const req = new NextRequest('http://localhost:3000/api/inventory/stock-adjust', {
      method: 'POST',
      body: JSON.stringify({
        listId: 'wh-1',
        materialCode: 'MAT-01',
        qty: 10,
        type: 'IN',
      }),
    });

    const res = await POST(req);
    expect(res.status).toBe(409);
    const body = await res.json();
    expect(body.code).toBe('CAPACITY_EXCEEDED');
    expect(body.capacity).toBe(100);
    expect(body.used).toBe(90);
    expect(body.incomingPallets).toBe(20);
    expect(runTransactionMock).not.toHaveBeenCalled();
    expect(mocks.checkInboundCapacity).toHaveBeenCalledWith(
      expect.anything(),
      'company-a',
      'wh-1',
      [{ itemId: 'MAT-01', qty: 10 }]
    );
  });

  it('IN: WARN 초과 시 200 반환 및 capacity_warning 응답 병합', async () => {
    mocks.checkInboundCapacity.mockResolvedValue({
      over: true,
      policy: 'WARN',
      capacity: 100,
      used: 95,
      incomingPallets: 10,
    });

    const req = new NextRequest('http://localhost:3000/api/inventory/stock-adjust', {
      method: 'POST',
      body: JSON.stringify({
        listId: 'wh-1',
        materialCode: 'MAT-01',
        qty: 10,
        type: 'IN',
      }),
    });

    const res = await POST(req);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.capacity_warning).toEqual({
      capacity: 100,
      used: 95,
      incomingPallets: 10,
    });
    expect(runTransactionMock).toHaveBeenCalledTimes(1);
  });

  it('IN: 용량 없음(null) 시 200 기존 응답 유지 및 capacity_warning 미포함', async () => {
    mocks.checkInboundCapacity.mockResolvedValue(null);

    const req = new NextRequest('http://localhost:3000/api/inventory/stock-adjust', {
      method: 'POST',
      body: JSON.stringify({
        listId: 'wh-1',
        materialCode: 'MAT-01',
        qty: 10,
        type: 'IN',
      }),
    });

    const res = await POST(req);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.capacity_warning).toBeUndefined();
    expect(runTransactionMock).toHaveBeenCalledTimes(1);
  });

  it('OUT: 가드 호출 0회 및 정상 출고 처리', async () => {
    const req = new NextRequest('http://localhost:3000/api/inventory/stock-adjust', {
      method: 'POST',
      body: JSON.stringify({
        listId: 'wh-1',
        materialCode: 'MAT-01',
        qty: 5,
        type: 'OUT',
      }),
    });

    const res = await POST(req);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(mocks.checkInboundCapacity).not.toHaveBeenCalled();
    expect(runTransactionMock).toHaveBeenCalledTimes(1);
  });
});
