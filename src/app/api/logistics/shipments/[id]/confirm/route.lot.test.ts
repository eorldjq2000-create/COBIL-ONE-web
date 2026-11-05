import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import crypto from 'crypto';

let hasWritten = false;
let writesCount = 0;
const writtenSets: Array<{ path: string; data: any }> = [];

const mocks = vi.hoisted(() => {
  const transaction = {
    get: vi.fn(),
    set: vi.fn((ref: { path: string }, data: any) => { hasWritten = true; writesCount++; writtenSets.push({ path: ref.path, data }); }),
    update: vi.fn(() => { hasWritten = true; writesCount++; }),
    delete: vi.fn(() => { hasWritten = true; writesCount++; }),
  };
  const runTransaction = vi.fn(async (cb: (tx: any) => Promise<any>) => cb(transaction));
  const doc = vi.fn(), collection = vi.fn(), verifyUser = vi.fn(), checkWritePermission = vi.fn(), checkModuleEntitlement = vi.fn();
  return { transaction, runTransaction, doc, collection, verifyUser, checkWritePermission, checkModuleEntitlement, db: { collection, runTransaction } };
});

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/firebaseAdmin', () => ({ db: mocks.db }));
vi.mock('@/utils/permissions', () => ({ checkWritePermission: mocks.checkWritePermission }));
vi.mock('@/lib/moduleEntitlement', () => ({ checkModuleEntitlement: mocks.checkModuleEntitlement }));
vi.mock('firebase-admin/firestore', () => ({ FieldValue: { serverTimestamp: vi.fn(() => 'MOCK_TS') } }));
vi.mock('@/lib/finance/monthLock', () => ({ assertMonthOpen: vi.fn(async () => true) }));
vi.mock('@/lib/finance/postingMode', () => ({ getPostingMode: vi.fn(async () => 'AUTO'), resolveEntryStatus: vi.fn(() => 'POSTED') }));

import { POST } from './route';

describe('POST /api/logistics/shipments/[id]/confirm - lot integration tests', () => {
  const salesOrderRef = { id: 'SO-1', path: 'Companies/COMP-A/SalesOrders/SO-1', collection: vi.fn(() => ({ empty: true, docs: [] })) };
  const whDocRef1 = { id: 'ITEM-1', path: 'Companies/COMP-A/Lists/WH-1/Items/ITEM-1', collection: vi.fn(() => ({ limit: vi.fn(() => ({ empty: true, docs: [] })) })) };
  let currentShipData: any = null, currentSoData: any = null;

  const shaEmpty = crypto.createHash('sha256').update('{}').digest('hex');

  const postConfirm = (id: string, bodyText?: string) =>
    POST(new NextRequest(`http://localhost:3000/api/logistics/shipments/${id}/confirm`, {
      method: 'POST',
      body: bodyText !== undefined ? bodyText : undefined,
    }), { params: Promise.resolve({ id }) });

  beforeEach(() => {
    vi.clearAllMocks();
    hasWritten = false;
    writesCount = 0;
    writtenSets.length = 0;
    mocks.checkModuleEntitlement.mockResolvedValue({ allowed: true });
    mocks.verifyUser.mockResolvedValue({
      status: 200, uid: 'user-wh-1',
      userData: { company_code: 'COMP-A', branch: 'HQ', role: 'admin', rank: '사원', user_name: '물류원' },
    });
    mocks.checkWritePermission.mockResolvedValue(true);
    currentShipData = {
      shipment_no: 'SH-2026-0001', status: 'READY', warehouse_id: 'WH-1', sales_order_id: 'SO-1',
      lines: [{ item_key: 'ITEM-1', qty: 5 }], carrier_name: 'CJ', tracking_number: '1234',
    };
    currentSoData = {
      order_number: 'SO-2026-001', status: 'CONFIRMED', branch_id: 'HQ',
      items: [{ item_id: 'ITEM-1', item_name: '품목1', quantity: 10, shipped_qty: 0, price: 1000 }],
    };

    mocks.collection.mockImplementation(() => ({
      doc: vi.fn((companyId?: string) => ({
        collection: vi.fn((sub: string) => ({
          doc: vi.fn((subId?: string) => {
            if (sub === 'Shipments') {
              return {
                id: subId, path: `Companies/${companyId}/Shipments/${subId}`,
                get: vi.fn(async () => ({ exists: subId === 'SH-READY-1' && !!currentShipData, data: () => currentShipData })),
              };
            }
            if (sub === 'SalesOrders') return salesOrderRef;
            if (sub === 'Inventory_Lists') return { get: vi.fn(async () => ({ exists: subId === 'WH-1', data: () => ({ is_deleted: false }) })) };
            if (sub === 'Lists') {
              return {
                collection: vi.fn(() => ({
                  doc: vi.fn(() => whDocRef1),
                  where: vi.fn(() => ({ limit: vi.fn(() => ({})) })),
                })),
              };
            }
            return { id: subId || 'mock-id', path: `mock/${subId}` };
          }),
        })),
      })),
    }));

    mocks.transaction.get.mockImplementation(async (ref: any) => {
      if (ref?.id === 'SH-READY-1') return { exists: !!currentShipData, data: () => currentShipData };
      if (ref === salesOrderRef) return { exists: !!currentSoData, data: () => currentSoData };
      if (ref === whDocRef1) return { exists: true, id: 'ITEM-1', ref: whDocRef1, data: () => ({ quantity: 20, item_name: '품목1' }) };
      return { exists: false, empty: true, docs: [] };
    });
  });

  it('빈 본문 확정 성공 및 해시 confirm:{id}:{sha256("{}")}', async () => {
    const res = await postConfirm('SH-READY-1', '');
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    const shipSet = writtenSets.find((w) => w.path.includes('Shipments/SH-READY-1'));
    expect(shipSet).toBeDefined();
    expect(shipSet?.data.request_hash).toBe(`confirm:SH-READY-1:${shaEmpty}`);
  });

  it('깨진 JSON 400', async () => {
    const res = await postConfirm('SH-READY-1', '{bad json');
    expect(res.status).toBe(400);
    expect(hasWritten).toBe(false);
  });

  it('모르는 키 400', async () => {
    const res = await postConfirm('SH-READY-1', JSON.stringify({ unknown_field: 123 }));
    expect(res.status).toBe(400);
    expect(hasWritten).toBe(false);
  });

  it('이미 출하 + 같은 본문 재요청 → idempotent', async () => {
    currentShipData.status = 'SHIPPED';
    currentShipData.request_hash = `confirm:SH-READY-1:${shaEmpty}`;
    const res = await postConfirm('SH-READY-1', '');
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.idempotent).toBe(true);
    expect(hasWritten).toBe(false);
  });

  it('이미 출하 + 다른 LOT 본문 → 409 IDEMPOTENCY_BODY_MISMATCH 및 쓰기 0', async () => {
    currentShipData.status = 'SHIPPED';
    currentShipData.request_hash = `confirm:SH-READY-1:${shaEmpty}`;
    const diffBody = JSON.stringify({ lot_ack_unassigned: true });
    const res = await postConfirm('SH-READY-1', diffBody);
    expect(res.status).toBe(409);
    const body = await res.json();
    expect(body.code).toBe('IDEMPOTENCY_BODY_MISMATCH');
    expect(hasWritten).toBe(false);
    expect(writesCount).toBe(0);
  });

  it('옛 confirm:{id} 문서 + 아무 본문 → 성공', async () => {
    currentShipData.status = 'SHIPPED';
    currentShipData.request_hash = 'confirm:SH-READY-1';
    const res = await postConfirm('SH-READY-1', JSON.stringify({ lot_ack_unassigned: true }));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.idempotent).toBe(true);
  });

  it('LotGuardError 발생 시 400 에러 반환', async () => {
    // 줄의 출하 수량(5)을 초과하는 lot qty(10) 지정 시 LOT_QTY_EXCEEDED
    const invalidLots = JSON.stringify({
      lots_override: [{ item_key: 'ITEM-1', lots: [{ lot_id: 'LOT-1', qty: 10 }] }],
    });
    const res = await postConfirm('SH-READY-1', invalidLots);
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.code).toBe('LOT_QTY_EXCEEDED');
  });
});
