import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => {
  const batchMock = { set: vi.fn(), commit: vi.fn().mockResolvedValue(undefined) };
  const clientStore: Record<string, any> = { 'VEND-A': { name: '공급사A' }, 'VEND-B': { name: '공급사B' } };
  const mockDb = {
    batch: vi.fn(() => batchMock),
    collection: vi.fn(() => ({
      doc: vi.fn((docId: string) => ({
        id: docId || 'mock-id',
        get: vi.fn().mockResolvedValue({ exists: false, data: () => ({}) }),
        collection: vi.fn((col: string) => ({
          doc: vi.fn((subId: string) => ({
            id: subId || 'mock-sub-id',
            get: vi.fn().mockResolvedValue({
              exists: col === 'Clients' && Boolean(clientStore[subId]),
              id: subId,
              data: () => clientStore[subId] || ({}),
            }),
            set: vi.fn().mockResolvedValue(undefined),
          })),
          where: vi.fn((_f: string, _op: string, val: string) => ({
            limit: vi.fn(() => ({
              get: vi.fn().mockResolvedValue({
                docs: val === 'Vendor A' ? [{ id: 'VEND-A', data: () => ({ name: 'Vendor A' }) }] : [],
              }),
            })),
          })),
        })),
      })),
    })),
  };
  return { verifyUser: vi.fn(), checkWritePermission: vi.fn(), createOrder: vi.fn(), batchMock, mockDb };
});

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/firebaseAdmin', () => ({ db: mocks.mockDb }));
vi.mock('@/utils/permissions', () => ({ checkWritePermission: mocks.checkWritePermission }));
vi.mock('@/services/purchase.service', () => ({
  PurchaseService: { createOrder: mocks.createOrder },
}));
vi.mock('@/lib/inventory/companyItems', () => ({
  listCompanyItems: vi.fn(async () => [
    { id: 'ITEM-FRAME-01', listId: 'wh1', data: { purchase_price: 3500 } },
    { id: 'ITEM-BOLT-01', listId: 'wh1', data: { purchase_price: 150 } },
  ]),
}));

import { POST } from './route';

describe('POST /api/mrp/generate-po (Canonical PurchaseService)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.checkWritePermission.mockResolvedValue(true);
    mocks.createOrder.mockResolvedValue('PO-DOC-1001');
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'user-planner-1',
      userData: { uid: 'user-planner-1', company_code: 'COMP-A', branch: '본사', role: 'staff' },
    });
  });

  it('rejects without permission with 403 and zero createOrder calls', async () => {
    mocks.checkWritePermission.mockResolvedValue(false);

    const res = await POST(
      new NextRequest('http://localhost:3000/api/mrp/generate-po', {
        method: 'POST',
        headers: { 'Idempotency-Key': 'idemp-noperm-1' },
        body: JSON.stringify({
          materials: [
            { itemId: 'ITEM-FRAME-01', moqRoundedQty: 10, preferredVendorName: 'Vendor A' },
          ],
        }),
      })
    );

    expect(res.status).toBe(403);
    const body = await res.json();
    expect(body.error).toContain('canWriteProduction');
    expect(mocks.createOrder).toHaveBeenCalledTimes(0);
  });

  it('allows access if user has canWriteProduction permission', async () => {
    mocks.checkWritePermission.mockImplementation(async (_uid, _comp, perm) => perm === 'canWriteProduction');
    const res = await POST(
      new NextRequest('http://localhost:3000/api/mrp/generate-po', {
        method: 'POST',
        headers: { 'Idempotency-Key': 'idemp-perm-prod' },
        body: JSON.stringify({
          materials: [
            { itemId: 'ITEM-FRAME-01', moqRoundedQty: 10, preferredVendorName: 'Vendor A' },
          ],
        }),
      })
    );
    expect(res.status).toBe(200);
    expect(mocks.createOrder).toHaveBeenCalledTimes(1);
  });

  it('allows access if user has canManageWarehouse permission', async () => {
    mocks.checkWritePermission.mockImplementation(async (_uid, _comp, perm) => perm === 'canManageWarehouse');
    const res = await POST(
      new NextRequest('http://localhost:3000/api/mrp/generate-po', {
        method: 'POST',
        headers: { 'Idempotency-Key': 'idemp-perm-wh' },
        body: JSON.stringify({
          materials: [
            { itemId: 'ITEM-FRAME-01', moqRoundedQty: 10, preferredVendorName: 'Vendor A' },
          ],
        }),
      })
    );
    expect(res.status).toBe(200);
    expect(mocks.createOrder).toHaveBeenCalledTimes(1);
  });

  it('calls PurchaseService.createOrder with canonical payload grouped by vendor', async () => {
    mocks.createOrder
      .mockResolvedValueOnce('PO-DOC-A1')
      .mockResolvedValueOnce('PO-DOC-B1');

    const res = await POST(
      new NextRequest('http://localhost:3000/api/mrp/generate-po', {
        method: 'POST',
        headers: { 'Idempotency-Key': 'run-mrp-999' },
        body: JSON.stringify({
          materials: [
            {
              itemId: 'ITEM-FRAME-01',
              itemName: '알루미늄 프레임',
              moqRoundedQty: 10,
              unitPrice: 999999, // client unit price ignored
              leadTimeDays: 7,
              suggestedOrderDate: '2026-10-15',
              preferredVendorId: 'VEND-A',
              preferredVendorName: '공급사A',
            },
            {
              itemId: 'ITEM-BOLT-01',
              itemName: 'M8 볼트',
              moqRoundedQty: 100,
              unitPrice: 88888,
              leadTimeDays: 3,
              suggestedOrderDate: '2026-10-10',
              preferredVendorId: 'VEND-B',
              preferredVendorName: '공급사B',
            },
          ],
        }),
      })
    );

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.createdPoCount).toBe(2);
    expect(body.poNumbers).toEqual(['PO-DOC-A1', 'PO-DOC-B1']);

    expect(mocks.createOrder).toHaveBeenCalledTimes(2);

    // First vendor call verification
    const call1 = mocks.createOrder.mock.calls[0];
    expect(call1[0]).toBe('COMP-A');
    expect(call1[2]).toBe('user-planner-1');
    expect(call1[1].vendor_name).toBe('공급사A');
    expect(call1[1].vendor_id).toBe('VEND-A');
    expect(call1[1].branch_id).toBe('본사');
    expect(call1[1].expected_date).toBe('2026-10-15');
    expect(call1[1].idempotency_key).toBe('mrp:COMP-A:run-mrp-999:공급사A');
    expect(call1[1].items[0]).toEqual({
      item_id: 'ITEM-FRAME-01',
      item_name: '알루미늄 프레임',
      spec: '리드타임: 7일',
      quantity: 10,
      order_qty: 10,
      price: 3500,
      unit_price: 3500,
      total_price: 35000,
    });

    // Second vendor call verification
    const call2 = mocks.createOrder.mock.calls[1];
    expect(call2[0]).toBe('COMP-A');
    expect(call2[1].vendor_name).toBe('공급사B');
    expect(call2[1].vendor_id).toBe('VEND-B');
    expect(call2[1].items[0].price).toBe(150);
    expect(call2[1].items[0].total_price).toBe(15000);
  });
});
