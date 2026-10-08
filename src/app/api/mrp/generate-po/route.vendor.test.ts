import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => {
  const batchMock = { set: vi.fn(), commit: vi.fn().mockResolvedValue(undefined) };
  const clientDocs = new Map<string, any>();
  const clientGetSpy = vi.fn();

  const mockDb = {
    batch: vi.fn(() => batchMock),
    collection: vi.fn(() => ({
      doc: vi.fn((_companyId: string) => ({
        collection: vi.fn((colName: string): any => {
          if (colName === 'IdempotentKeys') {
            return { doc: vi.fn(() => ({ get: vi.fn().mockResolvedValue({ exists: false }) })) };
          }
          if (colName === 'Clients') {
            return {
              doc: vi.fn((clientId: string) => ({
                get: vi.fn(async () => {
                  clientGetSpy(clientId);
                  if (clientDocs.has(clientId)) {
                    return { exists: true, id: clientId, data: () => clientDocs.get(clientId) };
                  }
                  return { exists: false, data: () => ({}) };
                }),
              })),
              where: vi.fn((_field: string, _op: string, val: string) => ({
                limit: vi.fn(() => ({
                  get: vi.fn(async () => {
                    const matched: any[] = [];
                    for (const [id, data] of clientDocs.entries()) {
                      if (data.name === val || data.client_name === val) {
                        matched.push({ id, data: () => data });
                        break;
                      }
                    }
                    return { docs: matched };
                  }),
                })),
              })),
            };
          }
          if (colName === 'PriceContracts') {
            return {
              where: vi.fn(() => ({
                limit: vi.fn(() => ({
                  get: vi.fn().mockResolvedValue({ docs: [] }),
                })),
              })),
            };
          }
          return { doc: vi.fn(() => ({ get: vi.fn().mockResolvedValue({ exists: false }) })) };
        }),
      })),
    })),
  };
  return { verifyUser: vi.fn(), checkWritePermission: vi.fn(), createOrder: vi.fn(), batchMock, mockDb, clientDocs, clientGetSpy };
});

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/firebaseAdmin', () => ({ db: mocks.mockDb }));
vi.mock('@/utils/permissions', () => ({ checkWritePermission: mocks.checkWritePermission }));
vi.mock('@/services/purchase.service', () => ({ PurchaseService: { createOrder: mocks.createOrder } }));
vi.mock('@/lib/inventory/companyItems', () => ({
  listCompanyItems: vi.fn(async () => [
    { id: 'M1', listId: 'wh1', data: { purchase_price: 1000 } },
    { id: 'M2', listId: 'wh1', data: { purchase_price: 2000 } },
    { id: 'M3', listId: 'wh1', data: { purchase_price: 3000 } },
  ]),
}));

import { POST } from './route';

describe('POST /api/mrp/generate-po - Vendor Validation (MC4)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.clientDocs.clear();
    mocks.checkWritePermission.mockResolvedValue(true);
    mocks.createOrder.mockResolvedValue('PO-TEST-001');
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'user-mc4',
      userData: { company_code: 'COMP-TEST', branch: '본사', role: 'admin' },
    });
  });

  it('1. rejects unconfirmed vendor name alone with 400 and createOrder 0', async () => {
    const res = await POST(new NextRequest('http://localhost:3000/api/mrp/generate-po', {
      method: 'POST',
      headers: { 'Idempotency-Key': 'key-v1' },
      body: JSON.stringify({ materials: [{ itemId: 'M1', itemName: '가짜자재', moqRoundedQty: 10, preferredVendorName: '협력사' }] }),
    }));
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error).toContain('거래처 정보가 누락되었습니다');
    expect(body.error).toContain('가짜자재');
    expect(mocks.createOrder).toHaveBeenCalledTimes(0);
  });

  it('2. rejects unconfirmed vendor id alone with 400 and createOrder 0', async () => {
    const res = await POST(new NextRequest('http://localhost:3000/api/mrp/generate-po', {
      method: 'POST',
      headers: { 'Idempotency-Key': 'key-v2' },
      body: JSON.stringify({ materials: [{ itemId: 'M1', itemName: '유령자재', moqRoundedQty: 5, preferredVendorId: 'GHOST-VENDOR' }] }),
    }));
    expect(res.status).toBe(400);
    expect(mocks.createOrder).toHaveBeenCalledTimes(0);
  });

  it('3. resolves vendor by name and uses doc id for PO', async () => {
    mocks.clientDocs.set('CLIENT-STEEL-77', { name: '한국철강' });
    const res = await POST(new NextRequest('http://localhost:3000/api/mrp/generate-po', {
      method: 'POST',
      headers: { 'Idempotency-Key': 'key-v3' },
      body: JSON.stringify({ materials: [{ itemId: 'M1', itemName: '철판', moqRoundedQty: 20, preferredVendorName: '한국철강' }] }),
    }));
    expect(res.status).toBe(200);
    expect(mocks.createOrder).toHaveBeenCalledTimes(1);
    const payload = mocks.createOrder.mock.calls[0][1];
    expect(payload.vendor_id).toBe('CLIENT-STEEL-77');
    expect(payload.vendor_name).toBe('한국철강');
  });

  it('4. excludes unconfirmed items, creates PO for valid items, and returns excludedItems', async () => {
    mocks.clientDocs.set('VEND-VALID-1', { name: '정상업체1' });
    mocks.clientDocs.set('VEND-VALID-2', { name: '정상업체2' });
    const res = await POST(new NextRequest('http://localhost:3000/api/mrp/generate-po', {
      method: 'POST',
      headers: { 'Idempotency-Key': 'key-v4' },
      body: JSON.stringify({
        materials: [
          { itemId: 'M1', itemName: '자재1', moqRoundedQty: 10, preferredVendorId: 'VEND-VALID-1' },
          { itemId: 'M2', itemName: '자재2', moqRoundedQty: 20, preferredVendorName: '정상업체2' },
          { itemId: 'M3', itemName: '미등록자재', moqRoundedQty: 30, preferredVendorName: '없는업체' },
        ],
      }),
    }));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.excludedCount).toBe(1);
    expect(body.excludedItems).toEqual(['미등록자재']);
    expect(mocks.createOrder).toHaveBeenCalledTimes(2);
  });

  it('5. separates groups when vendors have same name but different ids', async () => {
    mocks.clientDocs.set('VEND-01', { name: '동일상사' });
    mocks.clientDocs.set('VEND-02', { name: '동일상사' });
    const res = await POST(new NextRequest('http://localhost:3000/api/mrp/generate-po', {
      method: 'POST',
      headers: { 'Idempotency-Key': 'key-v5' },
      body: JSON.stringify({
        materials: [
          { itemId: 'M1', itemName: '품목1', moqRoundedQty: 10, preferredVendorId: 'VEND-01' },
          { itemId: 'M2', itemName: '품목2', moqRoundedQty: 15, preferredVendorId: 'VEND-02' },
        ],
      }),
    }));
    expect(res.status).toBe(200);
    expect(mocks.createOrder).toHaveBeenCalledTimes(2);
    const vIds = mocks.createOrder.mock.calls.map((c: any) => c[1].vendor_id);
    expect(vIds).toContain('VEND-01');
    expect(vIds).toContain('VEND-02');
  });

  it('6. reads client doc once when multiple materials share same id (cache check)', async () => {
    mocks.clientDocs.set('VEND-COMMON', { name: '공통공급사' });
    const res = await POST(new NextRequest('http://localhost:3000/api/mrp/generate-po', {
      method: 'POST',
      headers: { 'Idempotency-Key': 'key-v6' },
      body: JSON.stringify({
        materials: [
          { itemId: 'M1', moqRoundedQty: 10, preferredVendorId: 'VEND-COMMON' },
          { itemId: 'M2', moqRoundedQty: 20, preferredVendorId: 'VEND-COMMON' },
          { itemId: 'M3', moqRoundedQty: 30, preferredVendorId: 'VEND-COMMON' },
        ],
      }),
    }));
    expect(res.status).toBe(200);
    expect(mocks.clientGetSpy).toHaveBeenCalledWith('VEND-COMMON');
    expect(mocks.clientGetSpy).toHaveBeenCalledTimes(1);
  });

  it('7. ensures vendor name is never used as vendor_id in PO payload or response', async () => {
    mocks.clientDocs.set('CLIENT-REAL-ID', { name: '이름뿐인상사' });
    const res = await POST(new NextRequest('http://localhost:3000/api/mrp/generate-po', {
      method: 'POST',
      headers: { 'Idempotency-Key': 'key-v7' },
      body: JSON.stringify({
        materials: [{ itemId: 'M1', itemName: '테스트', moqRoundedQty: 10, preferredVendorName: '이름뿐인상사' }],
      }),
    }));
    expect(res.status).toBe(200);
    const payload = mocks.createOrder.mock.calls[0][1];
    expect(payload.vendor_id).toBe('CLIENT-REAL-ID');
    expect(payload.vendor_id).not.toBe('이름뿐인상사');
  });
});
