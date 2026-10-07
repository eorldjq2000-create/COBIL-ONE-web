import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  checkWritePermission: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/utils/permissions', () => ({ checkWritePermission: mocks.checkWritePermission }));
vi.mock('firebase-admin/firestore', () => ({
  FieldValue: { serverTimestamp: vi.fn(() => 'server-timestamp') },
}));

let mockDbState: { itemData: any; idempExists: boolean; writes: { type: string; data: any }[] };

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
    runTransaction: vi.fn(async (cb: any) => {
      const tx = {
        get: vi.fn().mockImplementation(async (ref: any) => {
          if (ref.id?.startsWith('idemp-')) return { exists: mockDbState.idempExists, data: () => ({}) };
          return { exists: Boolean(mockDbState.itemData), data: () => mockDbState.itemData };
        }),
        update: vi.fn((ref: any, data: any) => { mockDbState.writes.push({ type: 'update', data }); }),
        set: vi.fn((ref: any, data: any) => { mockDbState.writes.push({ type: 'set', data }); }),
        create: vi.fn((ref: any, data: any) => { mockDbState.writes.push({ type: 'create', data }); }),
      };
      return await cb(tx);
    }),
  },
}));

import { POST } from './route';

describe('POST /api/inventory/transactions branch_uid guard', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockDbState = { itemData: { quantity: 10, safety_stock: 5 }, idempExists: false, writes: [] };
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

  it('(a) actor with branch_uid B1 sets branch_uid to B1', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'u1',
      userData: { company_code: 'COMP-A', user_name: '매니저', branch_uid: 'B1' },
    });

    const res = await POST(new NextRequest('http://localhost:3000/api/inventory/transactions', {
      method: 'POST',
      body: JSON.stringify(baseBody),
    }));

    expect(res.status).toBe(200);
    const txWrite = mockDbState.writes.find((w) => w.type === 'set');
    expect(txWrite).toBeDefined();
    expect(txWrite!.data).toEqual(
      expect.objectContaining({
        company_code: 'COMP-A',
        list_id: 'LIST-1',
        item_id: 'ITEM-1',
        item_name: '테스트',
        type: 'IN',
        quantity: 5,
        prev_quantity: 10,
        next_quantity: 15,
        created_by: 'u1',
        branch_uid: 'B1',
      })
    );
  });

  it('(b) actor without branch_uid sets branch_uid to HQ', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'u2',
      userData: { company_code: 'COMP-A', user_name: '직원' },
    });

    const res = await POST(new NextRequest('http://localhost:3000/api/inventory/transactions', {
      method: 'POST',
      body: JSON.stringify(baseBody),
    }));

    expect(res.status).toBe(200);
    const txWrite = mockDbState.writes.find((w) => w.type === 'set');
    expect(txWrite).toBeDefined();
    expect(txWrite!.data.branch_uid).toBe('HQ');
  });

  it('(c) client payload branch_uid X is ignored and uses actor branch_uid', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'u3',
      userData: { company_code: 'COMP-A', user_name: '직원', branch_uid: 'B2' },
    });

    const res = await POST(new NextRequest('http://localhost:3000/api/inventory/transactions', {
      method: 'POST',
      body: JSON.stringify({ ...baseBody, branch_uid: 'X' }),
    }));

    expect(res.status).toBe(200);
    const txWrite = mockDbState.writes.find((w) => w.type === 'set');
    expect(txWrite).toBeDefined();
    expect(txWrite!.data.branch_uid).toBe('B2');
  });

  it('(f) rejection path writes 0 docs', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'u4',
      userData: { company_code: 'COMP-A', user_name: '직원', branch_uid: 'B1' },
    });
    mocks.checkWritePermission.mockResolvedValue(false);

    const res = await POST(new NextRequest('http://localhost:3000/api/inventory/transactions', {
      method: 'POST',
      body: JSON.stringify(baseBody),
    }));

    expect(res.status).toBe(403);
    expect(mockDbState.writes.length).toBe(0);
  });
});
