import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { computeShipmentRequestHash } from '@/lib/logistics/shipmentIdempotency';

let hasWritten = false;
const mocks = vi.hoisted(() => {
  const transaction = { get: vi.fn(), set: vi.fn(), update: vi.fn(), delete: vi.fn() };
  const runTransaction = vi.fn(async (cb: (tx: any) => Promise<any>) => cb(transaction));
  const doc = vi.fn(), collection = vi.fn(), verifyUser = vi.fn(), checkWritePermission = vi.fn(), checkModuleEntitlement = vi.fn(), emitWebhook = vi.fn();
  return { transaction, runTransaction, doc, collection, verifyUser, checkWritePermission, checkModuleEntitlement, emitWebhook, db: { collection, runTransaction } };
});

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/firebaseAdmin', () => ({ db: mocks.db }));
vi.mock('@/utils/permissions', () => ({ checkWritePermission: mocks.checkWritePermission }));
vi.mock('@/lib/moduleEntitlement', () => ({ checkModuleEntitlement: mocks.checkModuleEntitlement }));
vi.mock('firebase-admin/firestore', () => ({ FieldValue: { serverTimestamp: vi.fn(() => 'MOCK_TIMESTAMP') } }));
vi.mock('@/lib/counters/docCounters', () => ({ generateDocNumber: vi.fn(async () => 'SH-202610-00001') }));
vi.mock('@/lib/webhooks/emitWebhook', () => ({ emitWebhook: mocks.emitWebhook }));

import { POST } from './route';

describe('POST /api/logistics/shipments - Webhook Emission', () => {
  const itemsSubRef = { id: 'Items-ref' };
  const salesOrderRef = { id: 'SO-100', collection: vi.fn((s: string) => (s === 'Items' ? itemsSubRef : {})) };
  const txRef = { id: 'TX-100' };
  const whDocRef = { id: 'ITEM-1', collection: vi.fn(() => ({ limit: vi.fn(() => ({ empty: true, docs: [] })) })) };
  const autoShipmentRef = { id: 'SH-NEW' };
  let currentShipmentDoc: any = null;

  const postReqWithHeaders = (body: any, headers?: Record<string, string>) =>
    POST(new NextRequest('http://localhost:3000/api/logistics/shipments', {
      method: 'POST', headers: headers || {}, body: JSON.stringify(body),
    }));

  beforeEach(() => {
    vi.clearAllMocks();
    hasWritten = false;
    currentShipmentDoc = null;
    process.env.NEXT_PUBLIC_SITE_URL = 'http://localhost:3000';
    mocks.checkModuleEntitlement.mockResolvedValue({ allowed: false });
    mocks.verifyUser.mockResolvedValue({
      status: 200, uid: 'user-ship-1',
      userData: { company_code: 'COMP-A', branch: 'HQ', role: 'admin', rank: '대표', user_name: '관리자' },
    });
    mocks.checkWritePermission.mockResolvedValue(true);
    mocks.transaction.set.mockImplementation(() => { hasWritten = true; });
    mocks.transaction.update.mockImplementation(() => { hasWritten = true; });
    mocks.transaction.delete.mockImplementation(() => { hasWritten = true; });

    mocks.collection.mockImplementation(() => ({
      doc: vi.fn(() => ({
        collection: vi.fn((sub: string) => {
          if (sub === 'SalesOrders') return { doc: vi.fn(() => salesOrderRef) };
          if (sub === 'Shipments') return { doc: vi.fn((id?: string) => (id ? { id } : autoShipmentRef)) };
          if (sub === 'Inventory_Transactions') return { doc: vi.fn(() => txRef) };
          if (sub === 'Inventory_Lists') {
            return {
              doc: vi.fn((id?: string) => ({
                get: vi.fn(async () => ({ exists: id === 'WH-CENTRAL', data: () => ({ is_deleted: false, list_name: '중앙창고' }) })),
              })),
            };
          }
          if (sub === 'Lists') {
            return {
              doc: vi.fn(() => ({
                collection: vi.fn(() => ({ doc: vi.fn(() => whDocRef), where: vi.fn(() => ({ limit: vi.fn(() => ({})) })) })),
              })),
            };
          }
          return { doc: vi.fn() };
        }),
      })),
    }));

    mocks.transaction.get.mockImplementation(async (ref: any) => {
      if (hasWritten) throw new Error('Firestore transactions require all reads to be executed before all writes.');
      if (ref?.id?.startsWith('SHP_') || ref === autoShipmentRef) {
        return currentShipmentDoc ? { exists: true, data: () => currentShipmentDoc } : { exists: false, data: () => undefined };
      }
      if (ref === salesOrderRef) {
        return {
          exists: true,
          data: () => ({
            order_number: 'ORD-100', status: 'CONFIRMED', branch_id: 'HQ', client_id: 'CLIENT-1', client_name: '고객사A',
            items: [{ item_id: 'ITEM-1', item_name: '품목A', quantity: 10, shipped_qty: 0, price: 1000 }],
          }),
        };
      }
      if (ref === itemsSubRef) return { empty: true, docs: [] };
      if (ref === whDocRef) return { exists: true, id: 'ITEM-1', ref: whDocRef, data: () => ({ quantity: 50, item_name: '품목A' }) };
      return { exists: false, empty: true, docs: [] };
    });
  });

  it('출하 성공 → emitWebhook 1회이고 data 키가 정확하다', async () => {
    const payload = { salesOrderId: 'SO-100', warehouseId: 'WH-CENTRAL', lines: [{ item_key: 'ITEM-1', qty: 2 }] };
    const res = await postReqWithHeaders(payload);
    expect(res.status).toBe(200);
    expect(mocks.emitWebhook).toHaveBeenCalledTimes(1);
    expect(mocks.emitWebhook).toHaveBeenCalledWith(
      'COMP-A',
      'shipment.created',
      'SH-NEW',
      expect.objectContaining({
        id: 'SH-NEW',
        shipment_no: 'SH-202610-00001',
        sales_order_id: 'SO-100',
        sales_order_no: 'ORD-100',
        client_id: 'CLIENT-1',
        client_name: '고객사A',
        status: 'PARTIAL_SHIPPED',
        total_amount: 2000,
      })
    );
  });

  it('같은 키·같은 본문 재생 → emitWebhook 0회', async () => {
    const key = 'IDEM-VALID-KEY-111';
    const payload = { salesOrderId: 'SO-100', warehouseId: 'WH-CENTRAL', lines: [{ item_key: 'ITEM-1', qty: 2 }] };
    currentShipmentDoc = {
      request_hash: computeShipmentRequestHash(payload),
      shipment_no: 'SH-202610-00001',
      sales_order_id: 'SO-100',
    };

    const res = await postReqWithHeaders(payload, { 'Idempotency-Key': key });
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.idempotent).toBe(true);
    expect(mocks.emitWebhook).not.toHaveBeenCalled();
    expect(mocks.transaction.set).toHaveBeenCalledTimes(0);
  });

  it('키 재사용 409 → emitWebhook 0회 (Firestore 쓰기 0회)', async () => {
    const key = 'IDEM-VALID-KEY-222';
    const payload = { salesOrderId: 'SO-100', warehouseId: 'WH-CENTRAL', lines: [{ item_key: 'ITEM-1', qty: 2 }] };
    currentShipmentDoc = {
      request_hash: 'DIFFERENT_HASH_VALUE_PREVIOUS',
      shipment_no: 'SH-PREV-001',
      sales_order_id: 'SO-100',
    };

    const res = await postReqWithHeaders(payload, { 'Idempotency-Key': key });
    expect(res.status).toBe(409);
    expect(mocks.emitWebhook).not.toHaveBeenCalled();
    expect(mocks.transaction.set).toHaveBeenCalledTimes(0);
    expect(mocks.transaction.update).toHaveBeenCalledTimes(0);
  });

  it('잘못된 요청 400 → emitWebhook 0회 (Firestore 쓰기 0회)', async () => {
    const res = await postReqWithHeaders({ salesOrderId: '' });
    expect(res.status).toBe(400);
    expect(mocks.emitWebhook).not.toHaveBeenCalled();
    expect(mocks.transaction.set).toHaveBeenCalledTimes(0);
    expect(mocks.transaction.update).toHaveBeenCalledTimes(0);
  });

  it('트랜잭션 throw → emitWebhook 0회', async () => {
    mocks.runTransaction.mockRejectedValueOnce(new Error('DB transaction aborted'));
    const payload = { salesOrderId: 'SO-100', warehouseId: 'WH-CENTRAL', lines: [{ item_key: 'ITEM-1', qty: 2 }] };

    const res = await postReqWithHeaders(payload);
    expect(res.status).toBe(500);
    expect(mocks.emitWebhook).not.toHaveBeenCalled();
  });
});
