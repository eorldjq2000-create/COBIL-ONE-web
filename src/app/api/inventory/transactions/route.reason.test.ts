import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  checkWritePermission: vi.fn(),
  runTransaction: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/utils/permissions', () => ({ checkWritePermission: mocks.checkWritePermission }));
vi.mock('firebase-admin/firestore', () => ({
  FieldValue: { serverTimestamp: vi.fn(() => 'server-timestamp') },
}));

let mockDbState: {
  itemData: any;
  idempExists: boolean;
  writes: { type: string; data: any }[];
};

vi.mock('@/lib/firebaseAdmin', () => ({
  adminDb: {
    collection: vi.fn((colName: string) => ({
      doc: vi.fn((key: string) => ({
        id: key,
        collection: vi.fn(() => ({
          doc: vi.fn(() => ({
            id: 'id-1',
            collection: vi.fn(() => ({ doc: vi.fn((itId: string) => ({ id: itId })) })),
          })),
        })),
      })),
    })),
    runTransaction: vi.fn(async (cb: any) => mocks.runTransaction(cb)),
  },
}));

import { POST } from './route';

describe('POST /api/inventory/transactions (reason_code)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockDbState = {
      itemData: { quantity: 10, safety_stock: 5 },
      idempExists: false,
      writes: [],
    };

    mocks.runTransaction.mockImplementation(async (cb: any) => {
      const tx = {
        get: vi.fn().mockImplementation(async (ref: any) => {
          if (ref.id?.startsWith('idemp-')) return { exists: mockDbState.idempExists, data: () => ({}) };
          return { exists: Boolean(mockDbState.itemData), data: () => mockDbState.itemData };
        }),
        update: vi.fn((ref: any, data: any) => {
          mockDbState.writes.push({ type: 'update', data });
        }),
        set: vi.fn((ref: any, data: any) => {
          mockDbState.writes.push({ type: 'set', data });
        }),
        create: vi.fn((ref: any, data: any) => {
          mockDbState.writes.push({ type: 'create', data });
        }),
      };
      return await cb(tx);
    });

    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'u1',
      userData: { company_code: 'COMP-A' },
    });
    mocks.checkWritePermission.mockResolvedValue(true);
  });

  const baseBody = {
    company_code: 'COMP-A',
    listId: 'LIST-1',
    item: { item_id: 'ITEM-1', item_name: '테스트' },
    type: 'IN',
    qty: 5,
    idempotencyKey: 'idemp-1',
  };

  it('유효한 사유 코드가 전송되면 Inventory_Transactions에 저장된다', async () => {
    const res = await POST(
      new NextRequest('http://localhost:3000/api/inventory/transactions', {
        method: 'POST',
        body: JSON.stringify({ ...baseBody, reason_code: 'SHIPMENT' }),
      }),
    );

    expect(res.status).toBe(200);
    const txLogWrite = mockDbState.writes.find((w) => w.type === 'set');
    expect(txLogWrite).toBeDefined();
    expect(txLogWrite?.data.reason_code).toBe('SHIPMENT');
  });

  it('잘못된 사유 코드면 400 INVALID_REASON_CODE 및 트랜잭션 쓰기 0회', async () => {
    const res = await POST(
      new NextRequest('http://localhost:3000/api/inventory/transactions', {
        method: 'POST',
        body: JSON.stringify({ ...baseBody, reason_code: 'NOT_A_VALID_REASON' }),
      }),
    );

    expect(res.status).toBe(400);
    const json = await res.json();
    expect(json.error).toBe('INVALID_REASON_CODE');
    expect(mocks.runTransaction).not.toHaveBeenCalled();
    expect(mockDbState.writes.length).toBe(0);
  });

  it('사유 코드가 없으면 reason_code 키가 저장되지 않는다', async () => {
    const res = await POST(
      new NextRequest('http://localhost:3000/api/inventory/transactions', {
        method: 'POST',
        body: JSON.stringify(baseBody),
      }),
    );

    expect(res.status).toBe(200);
    const txLogWrite = mockDbState.writes.find((w) => w.type === 'set');
    expect(txLogWrite).toBeDefined();
    expect('reason_code' in txLogWrite!.data).toBe(false);
  });
});
