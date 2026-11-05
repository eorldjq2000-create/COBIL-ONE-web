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

describe('POST /api/warehouse/barcode (reason_code)', () => {
  let mockDbState: {
    itemData: any;
    writes: { type: string; data: any }[];
  };
  let runTransactionMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    vi.clearAllMocks();

    mockDbState = {
      itemData: {
        quantity: 10,
        safety_stock: 5,
      },
      writes: [],
    };

    runTransactionMock = vi.fn(async (cb: any) => {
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
    });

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
      runTransaction: runTransactionMock,
    };

    mocks.getAdminDb.mockReturnValue(mockAdminDb);
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'user-manager',
      userData: { company_code: 'COMP-A' },
    });
    mocks.checkWritePermission.mockResolvedValue(true);
  });

  const basePayload = {
    listId: 'LIST-1',
    scannedItem: { id: 'item-1', item_name: '바코드 품목' },
    actionType: 'add',
    qty: 5,
  };

  it('유효한 사유 코드가 전송되면 Inventory_Transactions에 저장된다', async () => {
    const req = new NextRequest('http://localhost:3000/api/warehouse/barcode', {
      method: 'POST',
      body: JSON.stringify({ ...basePayload, reason_code: 'RETURN' }),
    });
    const res = await POST(req);

    expect(res.status).toBe(200);
    const txSet = mockDbState.writes.find(
      (w) => w.type === 'set' && w.data.item_name === '바코드 품목',
    );
    expect(txSet).toBeDefined();
    expect(txSet?.data.reason_code).toBe('RETURN');
  });

  it('잘못된 사유 코드면 400 INVALID_REASON_CODE 및 트랜잭션 쓰기 0회', async () => {
    const req = new NextRequest('http://localhost:3000/api/warehouse/barcode', {
      method: 'POST',
      body: JSON.stringify({ ...basePayload, reason_code: 'INVALID_BARCODE_REASON' }),
    });
    const res = await POST(req);

    expect(res.status).toBe(400);
    const json = await res.json();
    expect(json.error).toBe('INVALID_REASON_CODE');
    expect(runTransactionMock).not.toHaveBeenCalled();
    expect(mockDbState.writes.length).toBe(0);
  });

  it('사유 코드가 지정되지 않으면 reason_code 키가 저장되지 않는다', async () => {
    const req = new NextRequest('http://localhost:3000/api/warehouse/barcode', {
      method: 'POST',
      body: JSON.stringify(basePayload),
    });
    const res = await POST(req);

    expect(res.status).toBe(200);
    const txSet = mockDbState.writes.find(
      (w) => w.type === 'set' && w.data.item_name === '바코드 품목',
    );
    expect(txSet).toBeDefined();
    expect('reason_code' in txSet!.data).toBe(false);
  });
});
