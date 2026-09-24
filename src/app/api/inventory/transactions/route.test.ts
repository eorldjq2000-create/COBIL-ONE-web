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

describe('POST /api/inventory/transactions', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockDbState = { itemData: { quantity: 10, safety_stock: 5 }, idempExists: false, writes: [] };
  });

  const baseBody = { company_code: 'COMP-A', listId: 'LIST-1', item: { item_id: 'ITEM-1', item_name: '테스트' }, type: 'IN', qty: 5, idempotencyKey: 'idemp-1' };

  it('권한 없음 → 403 + 쓰기 0', async () => {
    mocks.verifyUser.mockResolvedValue({ status: 200, uid: 'u1', userData: { company_code: 'COMP-A' } });
    mocks.checkWritePermission.mockResolvedValue(false);
    const res = await POST(new NextRequest('http://localhost:3000/api/inventory/transactions', { method: 'POST', body: JSON.stringify(baseBody) }));
    expect(res.status).toBe(403);
    expect(mockDbState.writes.length).toBe(0);
  });

  it.each([-1, 0, 1.5, 'abc'])('수량 %s → 400 + 쓰기 0', async (invalidQty) => {
    mocks.verifyUser.mockResolvedValue({ status: 200, uid: 'u1', userData: { company_code: 'COMP-A' } });
    mocks.checkWritePermission.mockResolvedValue(true);
    const res = await POST(new NextRequest('http://localhost:3000/api/inventory/transactions', { method: 'POST', body: JSON.stringify({ ...baseBody, qty: invalidQty }) }));
    expect(res.status).toBe(400);
    expect(mockDbState.writes.length).toBe(0);
  });

  it('수량 "5"(문자열) → 숫자 5로 안전하게 변환되어 저장됨', async () => {
    mocks.verifyUser.mockResolvedValue({ status: 200, uid: 'u1', userData: { company_code: 'COMP-A' } });
    mocks.checkWritePermission.mockResolvedValue(true);
    const res = await POST(new NextRequest('http://localhost:3000/api/inventory/transactions', { method: 'POST', body: JSON.stringify({ ...baseBody, qty: '5', type: 'IN' }) }));
    expect(res.status).toBe(200);
    const updateWrite = mockDbState.writes.find((w) => w.type === 'update');
    expect(updateWrite?.data.quantity).toBe(15);
    expect(typeof updateWrite?.data.quantity).toBe('number');
  });

  it('재고 초과 차감 (OUT) → 400 + 쓰기 0', async () => {
    mocks.verifyUser.mockResolvedValue({ status: 200, uid: 'u1', userData: { company_code: 'COMP-A' } });
    mocks.checkWritePermission.mockResolvedValue(true);
    const res = await POST(new NextRequest('http://localhost:3000/api/inventory/transactions', { method: 'POST', body: JSON.stringify({ ...baseBody, qty: 20, type: 'OUT' }) }));
    expect(res.status).toBe(400);
    expect((await res.json()).error).toContain('재고가 부족합니다');
    expect(mockDbState.writes.length).toBe(0);
  });

  it('정상 출고 시 재고 차감 및 상태 반영', async () => {
    mocks.verifyUser.mockResolvedValue({ status: 200, uid: 'u1', userData: { company_code: 'COMP-A' } });
    mocks.checkWritePermission.mockResolvedValue(true);
    const res = await POST(new NextRequest('http://localhost:3000/api/inventory/transactions', { method: 'POST', body: JSON.stringify({ ...baseBody, qty: 8, type: 'OUT' }) }));
    expect(res.status).toBe(200);
    const updateWrite = mockDbState.writes.find((w) => w.type === 'update');
    expect(updateWrite?.data.quantity).toBe(2);
    expect(updateWrite?.data.status).toBe('부족');
  });
});
