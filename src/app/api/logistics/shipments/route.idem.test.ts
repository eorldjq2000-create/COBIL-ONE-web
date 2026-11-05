import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { computeShipmentRequestHash } from '@/lib/logistics/shipmentIdempotency';

let hasWritten = false;
const mocks = vi.hoisted(() => {
  const transaction = { get: vi.fn(), set: vi.fn(), update: vi.fn(), delete: vi.fn() };
  const runTransaction = vi.fn(async (cb: (tx: any) => Promise<any>) => cb(transaction));
  const doc = vi.fn(), collection = vi.fn(), verifyUser = vi.fn(), checkWritePermission = vi.fn(), checkModuleEntitlement = vi.fn();
  return { transaction, runTransaction, doc, collection, verifyUser, checkWritePermission, checkModuleEntitlement, db: { collection, runTransaction } };
});

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/firebaseAdmin', () => ({ db: mocks.db }));
vi.mock('@/utils/permissions', () => ({ checkWritePermission: mocks.checkWritePermission }));
vi.mock('@/lib/moduleEntitlement', () => ({ checkModuleEntitlement: mocks.checkModuleEntitlement }));
vi.mock('firebase-admin/firestore', () => ({ FieldValue: { serverTimestamp: vi.fn(() => 'MOCK_TIMESTAMP') } }));
vi.mock('@/lib/counters/docCounters', () => ({ generateDocNumber: vi.fn(async () => 'SH-202610-00001') }));

import { POST } from './route';

describe('POST /api/logistics/shipments idempotency', () => {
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
            order_number: 'ORD-100', status: 'CONFIRMED', branch_id: 'HQ',
            items: [{ item_id: 'ITEM-1', item_name: '품목A', quantity: 10, shipped_qty: 0, price: 1000 }],
          }),
        };
      }
      if (ref === itemsSubRef) return { empty: true, docs: [] };
      if (ref === whDocRef) return { exists: true, id: 'ITEM-1', ref: whDocRef, data: () => ({ quantity: 50, item_name: '품목A' }) };
      return { exists: false, empty: true, docs: [] };
    });
  });

  it('동일 멱등키와 동일 본문으로 2회 요청 시 두 번째 요청은 200 idempotent 반환 및 쓰기 0회 단언', async () => {
    const key = 'IDEM-KEY-VALID-123';
    const payload = { salesOrderId: 'SO-100', warehouseId: 'WH-CENTRAL', lines: [{ item_key: 'ITEM-1', qty: 2 }] };

    const res1 = await postReqWithHeaders(payload, { 'Idempotency-Key': key });
    expect(res1.status).toBe(200);
    const body1 = await res1.json();
    expect(body1.success).toBe(true);
    expect(body1.shipmentId).toBe(`SHP_${key}`);
    expect(mocks.transaction.set).toHaveBeenCalled();
    expect(mocks.transaction.update).toHaveBeenCalled();

    currentShipmentDoc = { request_hash: computeShipmentRequestHash(payload), shipment_no: body1.shipmentNo || 'SH-2026-001', sales_order_id: 'SO-100' };
    mocks.transaction.set.mockClear();
    mocks.transaction.update.mockClear();
    hasWritten = false;

    const res2 = await postReqWithHeaders(payload, { 'Idempotency-Key': key });
    expect(res2.status).toBe(200);
    const body2 = await res2.json();
    expect(body2.success).toBe(true);
    expect(body2.idempotent).toBe(true);
    expect(body2.shipmentId).toBe(`SHP_${key}`);
    expect(mocks.transaction.update).toHaveBeenCalledTimes(0);
    expect(mocks.transaction.set).toHaveBeenCalledTimes(0);
  });

  it('동일 멱등키에 다른 lines(본문 불일치) 전달 시 409 IDEMPOTENCY_KEY_REUSED 반환 및 쓰기 0회 단언', async () => {
    const key = 'IDEM-KEY-VALID-123';
    const orig = { salesOrderId: 'SO-100', warehouseId: 'WH-CENTRAL', lines: [{ item_key: 'ITEM-1', qty: 2 }] };
    const mod = { salesOrderId: 'SO-100', warehouseId: 'WH-CENTRAL', lines: [{ item_key: 'ITEM-1', qty: 4 }] };

    currentShipmentDoc = { request_hash: computeShipmentRequestHash(orig), shipment_no: 'SH-2026-001', sales_order_id: 'SO-100' };
    mocks.transaction.set.mockClear();
    mocks.transaction.update.mockClear();
    hasWritten = false;

    const res = await postReqWithHeaders(mod, { 'Idempotency-Key': key });
    expect(res.status).toBe(409);
    const body = await res.json();
    expect(body.error).toBe('IDEMPOTENCY_KEY_REUSED');
    expect(body.code).toBe('IDEMPOTENCY_KEY_REUSED');
    expect(mocks.transaction.set).toHaveBeenCalledTimes(0);
    expect(mocks.transaction.update).toHaveBeenCalledTimes(0);
  });

  it('헤더가 없으면 현행 동작(자동 문서 id 생성)으로 정상 출하 처리', async () => {
    const payload = { salesOrderId: 'SO-100', warehouseId: 'WH-CENTRAL', lines: [{ item_key: 'ITEM-1', qty: 2 }] };
    const res = await postReqWithHeaders(payload);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.shipmentId).toBe('SH-NEW');
    expect(body.idempotent).toBeUndefined();
    expect(mocks.transaction.set).toHaveBeenCalled();
    expect(mocks.transaction.update).toHaveBeenCalled();
  });

  it('형식 틀린 Idempotency-Key 헤더는 400 반환 및 트랜잭션/쓰기 0회 단언', async () => {
    const invalidKeys = ['short', 'has space', 'special!@#$', 'a'.repeat(65), ''];
    const payload = { salesOrderId: 'SO-100', warehouseId: 'WH-CENTRAL', lines: [{ item_key: 'ITEM-1', qty: 2 }] };

    for (const invalidKey of invalidKeys) {
      vi.clearAllMocks();
      hasWritten = false;
      const res = await postReqWithHeaders(payload, { 'Idempotency-Key': invalidKey });
      expect(res.status).toBe(400);
      const body = await res.json();
      expect(body.error).toContain('Idempotency-Key');
      expect(mocks.runTransaction).toHaveBeenCalledTimes(0);
      expect(mocks.transaction.set).toHaveBeenCalledTimes(0);
      expect(mocks.transaction.update).toHaveBeenCalledTimes(0);
    }
  });
});
