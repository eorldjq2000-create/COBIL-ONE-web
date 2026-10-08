import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => {
  const batchMock = { set: vi.fn(), commit: vi.fn().mockResolvedValue(undefined) };
  let contractDocs: any[] = [];
  const priceContractsGetSpy = vi.fn();
  const mockDb = {
    batch: vi.fn(() => batchMock),
    collection: vi.fn(() => ({
      doc: vi.fn(() => ({
        collection: vi.fn((subCol: string): any => {
          if (subCol === 'IdempotentKeys') {
            return { doc: vi.fn(() => ({ get: vi.fn().mockResolvedValue({ exists: false }) })) };
          }
          if (subCol === 'Clients') {
            return {
              doc: vi.fn((clientId: string) => ({
                get: vi.fn().mockResolvedValue({
                  exists: true, id: clientId,
                  data: () => ({ name: '(주)한국알루미늄', client_name: '(주)한국알루미늄' }),
                }),
              })),
              where: vi.fn((_f: string, _o: string, val: string) => ({
                limit: vi.fn(() => ({
                  get: vi.fn().mockResolvedValue({
                    docs: [{ id: 'VEND-A', data: () => ({ name: val || '(주)한국알루미늄' }) }],
                  }),
                })),
              })),
            };
          }
          if (subCol === 'PriceContracts') {
            return {
              where: vi.fn(() => ({
                limit: vi.fn(() => ({
                  get: vi.fn(async () => {
                    priceContractsGetSpy();
                    return { docs: contractDocs.map((c, i) => ({ id: `PC-${i}`, data: () => c })) };
                  }),
                })),
              })),
            };
          }
          return { doc: vi.fn(() => ({ get: vi.fn().mockResolvedValue({ exists: false }) })) };
        }),
      })),
    })),
  };
  return {
    verifyUser: vi.fn(), checkWritePermission: vi.fn(), createOrder: vi.fn(),
    batchMock, mockDb, priceContractsGetSpy, setDocs: (d: any[]) => { contractDocs = d; },
  };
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

const postMrp = (materials: any[]) =>
  POST(new NextRequest('http://localhost:3000/api/mrp/generate-po', {
    method: 'POST',
    headers: { 'Idempotency-Key': 'idemp-key-1' },
    body: JSON.stringify({ materials }),
  }));

describe('POST /api/mrp/generate-po Contract Price Tests (HARDEN1)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.setDocs([]);
    mocks.checkWritePermission.mockResolvedValue(true);
    mocks.createOrder.mockResolvedValue('PO-202610-001');
    mocks.verifyUser.mockResolvedValue({
      status: 200, uid: 'user-mrp',
      userData: { uid: 'user-mrp', company_code: 'COMP-A', branch: '본사', role: 'admin' },
    });
  });

  it('거래처·품목 일치 유효 원화 계약 있으면 계약가·CONTRACT', async () => {
    mocks.setDocs([{
      vendor_id: 'VEND-A', item_id: 'ITEM-FRAME-01', contract_unit_price: 3200,
      is_active: true, currency: 'KRW', valid_from: '2020-01-01', valid_to: '2099-12-31',
    }]);
    const res = await postMrp([{ itemId: 'ITEM-FRAME-01', itemName: '프레임', moqRoundedQty: 10, preferredVendorName: '(주)한국알루미늄' }]);
    expect(res.status).toBe(200);
    expect(mocks.createOrder).toHaveBeenCalledTimes(1);
    const orderPayload = mocks.createOrder.mock.calls[0][1];
    expect(orderPayload.items[0].unit_price).toBe(3200);
    expect(orderPayload.items[0].price_source).toBe('CONTRACT');
  });

  it('다른 거래처 계약은 무시하고 마스터가·MASTER', async () => {
    mocks.setDocs([{
      vendor_id: 'VEND-OTHER', item_id: 'ITEM-FRAME-01', contract_unit_price: 2500,
      is_active: true, currency: 'KRW', valid_from: '2020-01-01', valid_to: '2099-12-31',
    }]);
    const res = await postMrp([{ itemId: 'ITEM-FRAME-01', itemName: '프레임', moqRoundedQty: 10, preferredVendorName: '(주)한국알루미늄' }]);
    expect(res.status).toBe(200);
    const orderPayload = mocks.createOrder.mock.calls[0][1];
    expect(orderPayload.items[0].unit_price).toBe(3500);
    expect(orderPayload.items[0].price_source).toBe('MASTER');
  });

  it('만료 계약 무시', async () => {
    mocks.setDocs([{
      vendor_id: 'VEND-A', item_id: 'ITEM-FRAME-01', contract_unit_price: 3000,
      is_active: true, currency: 'KRW', valid_from: '2020-01-01', valid_to: '2020-12-31',
    }]);
    const res = await postMrp([{ itemId: 'ITEM-FRAME-01', itemName: '프레임', moqRoundedQty: 10, preferredVendorName: '(주)한국알루미늄' }]);
    expect(res.status).toBe(200);
    const orderPayload = mocks.createOrder.mock.calls[0][1];
    expect(orderPayload.items[0].unit_price).toBe(3500);
    expect(orderPayload.items[0].price_source).toBe('MASTER');
  });

  it('화면 unitPrice 999999 는 계약 있어도 무시', async () => {
    mocks.setDocs([{
      vendor_id: 'VEND-A', item_id: 'ITEM-FRAME-01', contract_unit_price: 3200,
      is_active: true, currency: 'KRW', valid_from: '2020-01-01', valid_to: '2099-12-31',
    }]);
    const res = await postMrp([{
      itemId: 'ITEM-FRAME-01', itemName: '프레임', moqRoundedQty: 10, unitPrice: 999999, preferredVendorName: '(주)한국알루미늄',
    }]);
    expect(res.status).toBe(200);
    const orderPayload = mocks.createOrder.mock.calls[0][1];
    expect(orderPayload.items[0].unit_price).toBe(3200);
    expect(orderPayload.items[0].price_source).toBe('CONTRACT');
  });

  it('계약 조회는 요청당 1회', async () => {
    mocks.setDocs([{
      vendor_id: 'VEND-A', item_id: 'ITEM-FRAME-01', contract_unit_price: 3200, is_active: true, currency: 'KRW',
    }]);
    const res = await postMrp([
      { itemId: 'ITEM-FRAME-01', itemName: '프레임', moqRoundedQty: 10, preferredVendorName: '(주)한국알루미늄' },
      { itemId: 'ITEM-BOLT-01', itemName: '볼트', moqRoundedQty: 20, preferredVendorName: '(주)한국알루미늄' },
    ]);
    expect(res.status).toBe(200);
    expect(mocks.priceContractsGetSpy).toHaveBeenCalledTimes(1);
  });
});
