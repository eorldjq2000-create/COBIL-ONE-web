import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  checkWritePermission: vi.fn(),
  createOrder: vi.fn(),
  listCompanyItems: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/utils/permissions', () => ({ checkWritePermission: mocks.checkWritePermission }));
vi.mock('@/services/purchase.service', () => ({ PurchaseService: { createOrder: mocks.createOrder } }));
vi.mock('@/lib/inventory/companyItems', () => ({ listCompanyItems: mocks.listCompanyItems }));

let reqDoc: any = null;
let clientDoc: any = null;
const txUpdates: any[] = [];
const refUpdates: any[] = [];

vi.mock('@/lib/firebaseAdmin', () => ({
  db: {
    collection: (col: string) => ({
      doc: (id: string) => ({
        collection: (subCol: string) => ({
          doc: (subId: string) => ({
            get: async () => ({
              exists: subCol === 'Clients' ? !!clientDoc : !!reqDoc,
              data: () => (subCol === 'Clients' ? clientDoc : reqDoc),
            }),
            update: async (data: any) => {
              refUpdates.push(data);
              reqDoc = { ...reqDoc, ...data };
            },
          }),
        }),
      }),
    }),
    runTransaction: async (fn: any) =>
      fn({
        get: async (ref: any) => ({ exists: !!reqDoc, data: () => reqDoc }),
        update: (ref: any, data: any) => {
          txUpdates.push(data);
          reqDoc = { ...reqDoc, ...data };
        },
      }),
  },
}));

import { PATCH } from './route';

const patch = (id: string, body: any) =>
  PATCH(new NextRequest(`http://localhost/api/inventory/orders/requests/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(body),
  }), { params: Promise.resolve({ id }) });

describe('PATCH /api/inventory/orders/requests/[id]', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    txUpdates.length = 0;
    refUpdates.length = 0;
    clientDoc = { client_name: 'V1', is_deleted: false };
    reqDoc = { item_id: 'i1', quantity: '5', status: 'PENDING', created_by: 'u1' };
    mocks.verifyUser.mockResolvedValue({ uid: 'admin_1', userData: { company_code: 'CC1', role: 'admin', branch: '강남' } });
    mocks.listCompanyItems.mockResolvedValue([{ id: 'i1', data: { purchase_price: 1200.4 } }]);
    mocks.createOrder.mockResolvedValue('PO-100');
  });

  it('rejects invalid action with 400 and not found with 404', async () => {
    expect((await patch('r1', { action: 'foo' })).status).toBe(400);
    reqDoc = null;
    expect((await patch('r1', { action: 'reject' })).status).toBe(404);
  });

  it('handles reject: 200 for admin, 403 non-admin, 409 not-pending with 0 writes', async () => {
    const ok = await patch('r1', { action: 'reject', reason: '재고 과다' });
    expect(ok.status).toBe(200);
    expect(txUpdates[0].status).toBe('REJECTED');

    mocks.verifyUser.mockResolvedValue({ uid: 'u1', userData: { company_code: 'CC1', role: 'staff' } });
    mocks.checkWritePermission.mockResolvedValue(false);
    txUpdates.length = 0;
    expect((await patch('r1', { action: 'reject' })).status).toBe(403);
    expect(txUpdates).toHaveLength(0);

    mocks.verifyUser.mockResolvedValue({ uid: 'admin_1', userData: { company_code: 'CC1', role: 'admin' } });
    reqDoc.status = 'REJECTED';
    expect((await patch('r1', { action: 'reject' })).status).toBe(409);
    expect(txUpdates).toHaveLength(0);
  });

  it('handles cancel: 200 for creator, 403 for other non-admin', async () => {
    mocks.verifyUser.mockResolvedValue({ uid: 'u1', userData: { company_code: 'CC1', role: 'staff' } });
    mocks.checkWritePermission.mockResolvedValue(false);
    expect((await patch('r1', { action: 'cancel' })).status).toBe(200);
    expect(txUpdates[0].status).toBe('CANCELED');

    mocks.verifyUser.mockResolvedValue({ uid: 'other', userData: { company_code: 'CC1', role: 'staff' } });
    txUpdates.length = 0;
    expect((await patch('r1', { action: 'cancel' })).status).toBe(403);
    expect(txUpdates).toHaveLength(0);
  });

  it('handles convert: normal converts with createOrder call, server price Math.round, branch', async () => {
    const res = await patch('r1', { action: 'convert', vendorId: 'v1', expectedDate: '2026-10-25' });
    expect(res.status).toBe(200);
    expect(mocks.createOrder).toHaveBeenCalledWith('CC1', expect.objectContaining({
      vendor_id: 'v1',
      branch_id: '강남',
      expected_date: '2026-10-25',
      items: [{ item_id: 'i1', item_name: undefined, quantity: 5, price: 1200 }],
    }), 'admin_1');
    expect((await res.json()).poId).toBe('PO-100');
    expect(refUpdates[0].status).toBe('CONVERTED');
  });

  it('validates vendor (missing / is_deleted) with 400 and zero writes', async () => {
    clientDoc = null;
    expect((await patch('r1', { action: 'convert', vendorId: 'v1', expectedDate: '2026-10-25' })).status).toBe(400);
    clientDoc = { client_name: 'V1', is_deleted: true };
    expect((await patch('r1', { action: 'convert', vendorId: 'v1', expectedDate: '2026-10-25' })).status).toBe(400);
    expect(mocks.createOrder).not.toHaveBeenCalled();
  });

  it('validates quantity (0, 1.5, abc) and price missing with 400', async () => {
    for (const q of ['0', '1.5', 'abc']) {
      reqDoc.quantity = q;
      expect((await patch('r1', { action: 'convert', vendorId: 'v1', expectedDate: '2026-10-25' })).status).toBe(400);
    }
    reqDoc.quantity = 5;
    mocks.listCompanyItems.mockResolvedValue([]);
    expect((await patch('r1', { action: 'convert', vendorId: 'v1', expectedDate: '2026-10-25' })).status).toBe(400);
    expect(mocks.createOrder).not.toHaveBeenCalled();
  });

  it('handles already CONVERTED (idempotent, 0 createOrder)', async () => {
    reqDoc.status = 'CONVERTED';
    reqDoc.po_id = 'PO-ALREADY';
    const res = await patch('r1', { action: 'convert', vendorId: 'v1', expectedDate: '2026-10-25' });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ idempotent: true, poId: 'PO-ALREADY' });
    expect(mocks.createOrder).not.toHaveBeenCalled();
  });

  it('handles CONVERTING: recent 409, 11m ago re-preempts with same convert_key', async () => {
    reqDoc.status = 'CONVERTING';
    reqDoc.convert_key = 'ck-123';
    reqDoc.converting_at = new Date();
    expect((await patch('r1', { action: 'convert', vendorId: 'v1', expectedDate: '2026-10-25' })).status).toBe(409);
    expect(mocks.createOrder).not.toHaveBeenCalled();

    reqDoc.converting_at = new Date(Date.now() - 11 * 60 * 1000);
    const ok = await patch('r1', { action: 'convert', vendorId: 'v1', expectedDate: '2026-10-25' });
    expect(ok.status).toBe(200);
    expect(mocks.createOrder).toHaveBeenCalledWith('CC1', expect.objectContaining({ idempotency_key: 'ck-123' }), 'admin_1');
  });

  it('handles collision (409 CONVERT_UNCERTAIN) and failure (reverts to PENDING)', async () => {
    mocks.createOrder.mockRejectedValueOnce(new Error('Idempotency collision'));
    const colRes = await patch('r1', { action: 'convert', vendorId: 'v1', expectedDate: '2026-10-25' });
    expect(colRes.status).toBe(409);
    expect(reqDoc.status).toBe('CONVERTING');

    reqDoc.status = 'PENDING';
    reqDoc.convert_key = 'ck-fail';
    mocks.createOrder.mockRejectedValueOnce(new Error('Network err'));
    const failRes = await patch('r1', { action: 'convert', vendorId: 'v1', expectedDate: '2026-10-25' });
    expect(failRes.status).toBe(500);
    expect(reqDoc.status).toBe('PENDING');
    expect(reqDoc.convert_key).toBe('ck-fail');
  });
});
