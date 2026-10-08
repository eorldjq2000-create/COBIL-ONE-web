import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  getAdminDb: vi.fn(),
  checkWritePermission: vi.fn(),
  emitWebhook: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: mocks.getAdminDb }));
vi.mock('@/utils/permissions', () => ({ checkWritePermission: mocks.checkWritePermission }));
vi.mock('firebase-admin/firestore', () => ({
  FieldValue: { serverTimestamp: vi.fn(() => 'server-timestamp') },
}));
vi.mock('@/lib/webhooks/emitWebhook', () => ({ emitWebhook: mocks.emitWebhook }));

import { POST } from './route';

describe('POST /api/inventory/stock-adjust - Webhook Emission', () => {
  let mockTransaction: any;

  beforeEach(() => {
    vi.clearAllMocks();
    process.env.NEXT_PUBLIC_SITE_URL = 'http://localhost:3000';

    mockTransaction = {
      get: vi.fn(),
      update: vi.fn(),
      set: vi.fn(),
    };

    const txDocRef = { id: 'TX-MOBILE-1' };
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
    const txCollection = {
      doc: vi.fn().mockReturnValue(txDocRef),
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
      runTransaction: vi.fn(async (cb: any) => cb(mockTransaction)),
    };

    mocks.getAdminDb.mockReturnValue(adminDb);
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'user-1',
      userData: { company_code: 'company-a', role: 'manager', is_approved: true, user_name: '현장관리자' },
    });
    mocks.checkWritePermission.mockResolvedValue(true);
  });

  it('성공 → emitWebhook 1회 (source: mobile)', async () => {
    mockTransaction.get.mockResolvedValue({
      empty: false,
      docs: [
        {
          id: 'item-doc-1',
          ref: { id: 'item-doc-1' },
          data: () => ({ sku_code: 'MAT-01', quantity: 20, safety_stock: 5, item_name: '자재A' }),
        },
      ],
    });

    const response = await POST(
      new NextRequest('http://localhost:3000/api/inventory/stock-adjust', {
        method: 'POST',
        body: JSON.stringify({ listId: 'list-1', materialCode: 'MAT-01', qty: 5, type: 'IN', reason_code: 'RECEIPT' }),
      }),
    );

    expect(response.status).toBe(200);
    expect(mocks.emitWebhook).toHaveBeenCalledTimes(1);
    expect(mocks.emitWebhook).toHaveBeenCalledWith(
      'company-a',
      'inventory.adjusted',
      'TX-MOBILE-1',
      expect.objectContaining({
        id: 'TX-MOBILE-1',
        list_id: 'list-1',
        item_id: 'item-doc-1',
        sku_code: 'MAT-01',
        item_name: '자재A',
        type: 'IN',
        quantity: 5,
        previous_quantity: 20,
        new_quantity: 25,
        reason_code: 'RECEIPT',
        source: 'mobile',
      })
    );
  });

  it('NOT_FOUND 오류 시 → emitWebhook 0회 (Firestore 쓰기 0회)', async () => {
    mockTransaction.get.mockResolvedValue({
      empty: true,
      docs: [],
    });

    const response = await POST(
      new NextRequest('http://localhost:3000/api/inventory/stock-adjust', {
        method: 'POST',
        body: JSON.stringify({ listId: 'list-1', materialCode: 'MAT-NOT-EXIST', qty: 5, type: 'IN' }),
      }),
    );

    expect(response.status).toBe(404);
    expect(mocks.emitWebhook).not.toHaveBeenCalled();
    expect(mockTransaction.set).toHaveBeenCalledTimes(0);
    expect(mockTransaction.update).toHaveBeenCalledTimes(0);
  });

  it('음수 재고 방지 차단 시 → emitWebhook 0회 (Firestore 쓰기 0회)', async () => {
    mockTransaction.get.mockResolvedValue({
      empty: false,
      docs: [
        {
          id: 'item-doc-1',
          ref: { id: 'item-doc-1' },
          data: () => ({ sku_code: 'MAT-01', quantity: 3, safety_stock: 5, item_name: '자재A' }),
        },
      ],
    });

    const response = await POST(
      new NextRequest('http://localhost:3000/api/inventory/stock-adjust', {
        method: 'POST',
        body: JSON.stringify({ listId: 'list-1', materialCode: 'MAT-01', qty: 10, type: 'OUT' }),
      }),
    );

    expect(response.status).toBe(400);
    expect(mocks.emitWebhook).not.toHaveBeenCalled();
    expect(mockTransaction.set).toHaveBeenCalledTimes(0);
    expect(mockTransaction.update).toHaveBeenCalledTimes(0);
  });
});
