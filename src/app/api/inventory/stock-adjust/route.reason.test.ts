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

describe('POST /api/inventory/stock-adjust (reason_code)', () => {
  let mockTx: {
    get: ReturnType<typeof vi.fn>;
    update: ReturnType<typeof vi.fn>;
    set: ReturnType<typeof vi.fn>;
  };
  let runTransactionMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    vi.clearAllMocks();
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'user-1',
      userData: { company_code: 'company-a', role: 'manager', is_approved: true },
    });
    mocks.checkWritePermission.mockResolvedValue(true);

    mockTx = {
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

    runTransactionMock = vi.fn(async (cb: any) => cb(mockTx));

    const itemsCollection = {
      where: vi.fn().mockReturnThis(),
      limit: vi.fn().mockReturnThis(),
    };
    const listDoc = {
      collection: vi.fn().mockReturnValue(itemsCollection),
    };
    const listsCollection = {
      doc: vi.fn().mockReturnValue(listDoc),
    };
    const txDoc = { id: 'tx-doc-1' };
    const txCollection = {
      doc: vi.fn().mockReturnValue(txDoc),
    };
    const companyDoc = {
      collection: vi.fn((name: string) => {
        if (name === 'Lists') return listsCollection;
        if (name === 'Inventory_Transactions') return txCollection;
        return { doc: vi.fn().mockReturnValue({}) };
      }),
    };
    const companiesCollection = {
      doc: vi.fn().mockReturnValue(companyDoc),
    };

    const adminDb = {
      collection: vi.fn().mockReturnValue(companiesCollection),
      runTransaction: runTransactionMock,
    };
    mocks.getAdminDb.mockReturnValue(adminDb);
  });

  it('유효한 사유 코드가 전송되면 Inventory_Transactions에 저장된다', async () => {
    const res = await POST(
      new NextRequest('http://localhost:3000/api/inventory/stock-adjust', {
        method: 'POST',
        body: JSON.stringify({
          listId: 'list-1',
          materialCode: 'MAT-01',
          qty: 2,
          type: 'IN',
          reason_code: 'RECEIPT',
        }),
      }),
    );

    expect(res.status).toBe(200);
    expect(mockTx.set).toHaveBeenCalledTimes(1);
    const txPayload = mockTx.set.mock.calls[0][1];
    expect(txPayload.reason_code).toBe('RECEIPT');
  });

  it('잘못된 사유 코드면 400 INVALID_REASON_CODE 및 트랜잭션 쓰기 0회', async () => {
    const res = await POST(
      new NextRequest('http://localhost:3000/api/inventory/stock-adjust', {
        method: 'POST',
        body: JSON.stringify({
          listId: 'list-1',
          materialCode: 'MAT-01',
          qty: 2,
          type: 'IN',
          reason_code: 'INVALID_CODE_XYZ',
        }),
      }),
    );

    expect(res.status).toBe(400);
    const json = await res.json();
    expect(json.error).toBe('INVALID_REASON_CODE');
    expect(runTransactionMock).not.toHaveBeenCalled();
    expect(mockTx.update).not.toHaveBeenCalled();
    expect(mockTx.set).not.toHaveBeenCalled();
  });

  it('사유 코드가 지정되지 않으면 reason_code 키가 저장되지 않는다', async () => {
    const res = await POST(
      new NextRequest('http://localhost:3000/api/inventory/stock-adjust', {
        method: 'POST',
        body: JSON.stringify({
          listId: 'list-1',
          materialCode: 'MAT-01',
          qty: 2,
          type: 'IN',
        }),
      }),
    );

    expect(res.status).toBe(200);
    expect(mockTx.set).toHaveBeenCalledTimes(1);
    const txPayload = mockTx.set.mock.calls[0][1];
    expect('reason_code' in txPayload).toBe(false);
  });
});
