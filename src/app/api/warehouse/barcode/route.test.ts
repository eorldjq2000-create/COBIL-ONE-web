import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  checkWritePermission: vi.fn(),
  getAdminDb: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({
  verifyUser: mocks.verifyUser,
}));

vi.mock('@/utils/permissions', () => ({
  checkWritePermission: mocks.checkWritePermission,
}));

vi.mock('@/lib/firebase-admin', () => ({
  getAdminDb: mocks.getAdminDb,
}));

vi.mock('firebase-admin/firestore', () => ({
  FieldValue: {
    serverTimestamp: vi.fn(() => 'server-timestamp'),
  },
}));

import { POST } from './route';

describe('POST /api/warehouse/barcode', () => {
  let mockDbState: {
    itemData: any;
    writes: { type: string; data: any }[];
  };

  beforeEach(() => {
    vi.clearAllMocks();

    mockDbState = {
      itemData: {
        quantity: 10,
        safety_stock: 5,
      },
      writes: [],
    };

    const mockAdminDb = {
      collection: vi.fn(() => ({
        doc: vi.fn(() => ({
          collection: vi.fn(() => ({
            doc: vi.fn(() => ({
              collection: vi.fn(() => ({
                doc: vi.fn(() => ({
                  id: 'item-1',
                  collection: vi.fn(() => ({
                    limit: vi.fn(() => ({ empty: true, size: 0, docs: [] })),
                    doc: vi.fn((id?: string) => ({ id: id || 'sub-doc' })),
                  })),
                })),
              })),
            })),
          })),
        })),
      })),
      runTransaction: vi.fn(async (cb: any) => {
        const tx = {
          get: vi.fn().mockImplementation(async (ref: any) => {
            if (ref?.empty !== undefined || ref?._isQuery) {
              return { empty: true, size: 0, docs: [] };
            }
            return {
              exists: Boolean(mockDbState.itemData),
              data: () => mockDbState.itemData,
            };
          }),
          update: vi.fn((ref: any, data: any) => {
            mockDbState.writes.push({ type: 'update', data });
          }),
          set: vi.fn((ref: any, data: any) => {
            mockDbState.writes.push({ type: 'set', data });
          }),
        };
        return await cb(tx);
      }),
    };

    mocks.getAdminDb.mockReturnValue(mockAdminDb);
  });

  const basePayload = {
    listId: 'LIST-1',
    scannedItem: { id: 'item-1', item_name: '바코드 품목' },
    actionType: 'add',
    qty: 5,
  };

  it('권한 없음 → 403 + 쓰기 0', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'user-no-perm',
      userData: { company_code: 'COMP-A' },
    });
    mocks.checkWritePermission.mockResolvedValue(false);

    const req = new NextRequest('http://localhost:3000/api/warehouse/barcode', {
      method: 'POST',
      body: JSON.stringify(basePayload),
    });
    const res = await POST(req);

    expect(res.status).toBe(403);
    const json = await res.json();
    expect(json.error).toContain('canManageWarehouse');
    expect(mockDbState.writes.length).toBe(0);
  });

  it.each([-1, 0, 1.5, 'abc'])('수량 %s → 400 + 쓰기 0', async (invalidQty) => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'user-manager',
      userData: { company_code: 'COMP-A' },
    });
    mocks.checkWritePermission.mockResolvedValue(true);

    const req = new NextRequest('http://localhost:3000/api/warehouse/barcode', {
      method: 'POST',
      body: JSON.stringify({ ...basePayload, qty: invalidQty }),
    });
    const res = await POST(req);

    expect(res.status).toBe(400);
    const json = await res.json();
    expect(json.error).toContain('수량은 1 이상의 정수여야 합니다.');
    expect(mockDbState.writes.length).toBe(0);
  });

  it('수량 "5"(문자열) → 숫자 5로 정상 변환되어 저장됨', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'user-manager',
      userData: { company_code: 'COMP-A' },
    });
    mocks.checkWritePermission.mockResolvedValue(true);

    const req = new NextRequest('http://localhost:3000/api/warehouse/barcode', {
      method: 'POST',
      body: JSON.stringify({ ...basePayload, qty: '5', actionType: 'add' }),
    });
    const res = await POST(req);

    expect(res.status).toBe(200);
    const updateWrite = mockDbState.writes.find((w) => w.type === 'update');
    expect(updateWrite?.data.quantity).toBe(15);
    expect(typeof updateWrite?.data.quantity).toBe('number');
  });

  it('재고 초과 차감 (subtract) → 400 + 쓰기 0', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'user-manager',
      userData: { company_code: 'COMP-A' },
    });
    mocks.checkWritePermission.mockResolvedValue(true);

    // currentQty is 10, requesting subtract 20
    const req = new NextRequest('http://localhost:3000/api/warehouse/barcode', {
      method: 'POST',
      body: JSON.stringify({ ...basePayload, qty: 20, actionType: 'subtract' }),
    });
    const res = await POST(req);

    expect(res.status).toBe(400);
    const json = await res.json();
    expect(json.error).toBe('INSUFFICIENT_STOCK');
    expect(mockDbState.writes.length).toBe(0);
  });

  it('출고 시 재고 상태값이 한국어("정상" | "부족" | "품절")로 반영됨', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'user-manager',
      userData: { company_code: 'COMP-A' },
    });
    mocks.checkWritePermission.mockResolvedValue(true);

    // currentQty 10, subtract 10 -> newQty 0 -> "품절"
    const req = new NextRequest('http://localhost:3000/api/warehouse/barcode', {
      method: 'POST',
      body: JSON.stringify({ ...basePayload, qty: 10, actionType: 'subtract' }),
    });
    const res = await POST(req);

    expect(res.status).toBe(200);
    const updateWrite = mockDbState.writes.find((w) => w.type === 'update');
    expect(updateWrite?.data.quantity).toBe(0);
    expect(updateWrite?.data.status).toBe('품절');
  });
});
