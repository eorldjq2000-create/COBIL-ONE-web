import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

let hasWritten = false;
const mocks = vi.hoisted(() => {
  const transaction = { get: vi.fn(), set: vi.fn(), update: vi.fn(), delete: vi.fn() };
  const runTransaction = vi.fn(async (cb: (tx: unknown) => Promise<unknown>) => cb(transaction));
  const doc = vi.fn();
  const collection = vi.fn();
  const verifyUser = vi.fn();
  const checkWritePermission = vi.fn();
  const checkModuleEntitlement = vi.fn();
  const getPostingMode = vi.fn();
  return {
    transaction,
    runTransaction,
    doc,
    collection,
    verifyUser,
    checkWritePermission,
    checkModuleEntitlement,
    getPostingMode,
    db: { collection, runTransaction },
  };
});

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/firebaseAdmin', () => ({ db: mocks.db }));
vi.mock('@/utils/permissions', () => ({ checkWritePermission: mocks.checkWritePermission }));
vi.mock('@/lib/moduleEntitlement', () => ({ checkModuleEntitlement: mocks.checkModuleEntitlement }));
vi.mock('@/lib/finance/postingMode', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/finance/postingMode')>()),
  getPostingMode: mocks.getPostingMode,
}));
vi.mock('firebase-admin/firestore', () => ({
  FieldValue: { serverTimestamp: vi.fn(() => 'MOCK_TIMESTAMP') },
}));
vi.mock('@/lib/counters/docCounters', () => ({ generateDocNumber: vi.fn(async () => 'SH-202610-00001') }));

import { POST } from './route';

describe('POST /api/logistics/shipments - Client Name Resolution', () => {
  const itemsSubRef = { id: 'Items-ref' };
  const salesOrderRef = {
    id: 'SO-1',
    collection: vi.fn((s: string) => (s === 'Items' ? itemsSubRef : {})),
  };
  const shipmentRef = { id: 'SH-NEW' };
  const txRef = { id: 'TX-1' };
  const whDocRef = { id: 'ITEM-1', collection: vi.fn(() => ({ limit: vi.fn(() => ({ empty: true, docs: [] })) })) };
  let writtenDocs: Array<{ ref: unknown; data: Record<string, unknown> }> = [];

  const postReq = (b: Record<string, unknown>) =>
    POST(
      new NextRequest('http://localhost:3000/api/logistics/shipments', {
        method: 'POST',
        body: JSON.stringify(b),
      })
    );

  const mockTxGet = (soData: Record<string, unknown>, whQty = 20) => {
    mocks.transaction.get.mockImplementation(async (ref: unknown) => {
      if (hasWritten) throw new Error('Firestore transactions require all reads before writes.');
      if (ref === salesOrderRef) return { exists: !!soData, data: () => soData };
      if (ref === itemsSubRef) return { empty: true, docs: [] };
      if (ref === whDocRef) {
        return { exists: true, id: 'ITEM-1', ref: whDocRef, data: () => ({ quantity: whQty, item_name: '상품A' }) };
      }
      return { exists: false, empty: true, docs: [] };
    });
  };

  beforeEach(() => {
    vi.clearAllMocks();
    hasWritten = false;
    writtenDocs = [];
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'user-ship-1',
      userData: { company_code: 'COMP-A', branch: 'HQ', role: 'user', rank: '사원', user_name: '물류' },
    });
    mocks.checkWritePermission.mockResolvedValue(true);
    mocks.getPostingMode.mockResolvedValue('DISABLED');
    mocks.checkModuleEntitlement.mockResolvedValue({ allowed: true });
    mocks.transaction.get.mockImplementation(async () => ({ exists: false, empty: true, docs: [] }));
    mocks.transaction.set.mockImplementation((ref: unknown, data: Record<string, unknown>) => {
      hasWritten = true;
      writtenDocs.push({ ref, data });
    });
    mocks.transaction.update.mockImplementation(() => {
      hasWritten = true;
    });

    mocks.collection.mockImplementation(() => ({
      doc: vi.fn(() => ({
        collection: vi.fn((sub: string) => {
          if (sub === 'SalesOrders') return { doc: vi.fn(() => salesOrderRef) };
          if (sub === 'Shipments') return { doc: vi.fn(() => shipmentRef) };
          if (sub === 'Inventory_Transactions') return { doc: vi.fn(() => txRef) };
          if (sub === 'Inventory_Lists') {
            return {
              doc: vi.fn((id?: string) => ({
                get: vi.fn(async () => ({
                  exists: id === 'WH-CENTRAL',
                  data: () => ({ is_deleted: false, list_name: '중앙창고' }),
                })),
              })),
            };
          }
          if (sub === 'Lists') {
            return {
              doc: vi.fn(() => ({
                collection: vi.fn(() => ({
                  doc: vi.fn(() => whDocRef),
                  where: vi.fn(() => ({ limit: vi.fn(() => ({})) })),
                })),
              })),
            };
          }
          if (sub === 'clientReceivables') return { doc: vi.fn((id?: string) => ({ id })) };
          return { doc: vi.fn(() => ({})) };
        }),
      })),
    }));
  });

  it('본문에 거래처명이 없어도 수주 문서의 client_name이 원장과 출하 문서에 반영된다', async () => {
    mockTxGet({
      order_number: 'SO-2026-001',
      client_id: 'CLI-001',
      client_name: '대한상사', // 수주 문서의 거래처명
      status: 'CONFIRMED',
      items: [{ item_id: 'ITEM-1', item_name: '상품A', quantity: 5, shipped_qty: 0, price: 10000 }],
    });

    const res = await postReq({
      salesOrderId: 'SO-1',
      warehouseId: 'WH-CENTRAL',
      items: [{ item_id: 'ITEM-1', qty: 5, unit_price: 10000 }],
      // client_name 누락
    });

    expect(res.status).toBe(200);

    // 1. Shipment 문서 검증
    const shipmentDoc = writtenDocs.find((d) => d.ref === shipmentRef);
    expect(shipmentDoc?.data.client_name).toBe('대한상사');

    // 2. clientReceivables 원장 문서 검증
    const ledgerDoc = writtenDocs.find((d) => d.data.type === 'SALE');
    expect(ledgerDoc).toBeDefined();
    expect(ledgerDoc?.data.client_name).toBe('대한상사');
  });

  it('본문에 명시된 거래처명이 최우선으로 반영된다', async () => {
    mockTxGet({
      order_number: 'SO-2026-002',
      client_id: 'CLI-002',
      client_name: '수주등록거래처',
      status: 'CONFIRMED',
      items: [{ item_id: 'ITEM-1', item_name: '상품A', quantity: 5, shipped_qty: 0, price: 10000 }],
    });

    const res = await postReq({
      salesOrderId: 'SO-1',
      warehouseId: 'WH-CENTRAL',
      items: [{ item_id: 'ITEM-1', qty: 5, unit_price: 10000 }],
      client_name: '본문지정거래처',
    });

    expect(res.status).toBe(200);
    const ledgerDoc = writtenDocs.find((d) => d.data.type === 'SALE');
    expect(ledgerDoc?.data.client_name).toBe('본문지정거래처');
  });
});
