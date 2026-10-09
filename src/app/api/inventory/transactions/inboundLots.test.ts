import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { hashInboundLots } from './inboundLots';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(), checkWritePermission: vi.fn(), emitWebhook: vi.fn(),
}));

let itemDocData: Record<string, unknown> | null;
let lotDocs: any[];
let idempDocData: Record<string, unknown> | null;
let writes: Array<{ op: 'update' | 'set' | 'create'; path: string; data: Record<string, unknown> }>;

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/utils/permissions', () => ({ checkWritePermission: mocks.checkWritePermission }));
vi.mock('@/lib/webhooks/emitWebhook', () => ({ emitWebhook: mocks.emitWebhook }));
vi.mock('firebase-admin/firestore', () => ({ FieldValue: { serverTimestamp: vi.fn(() => 'SENTINEL_TS') } }));

vi.mock('@/lib/firebaseAdmin', () => ({
  adminDb: {
    collection: vi.fn((colName: string) => ({
      doc: vi.fn((d1?: string) => {
        if (colName === 'IdempotencyKeys') return { id: d1, path: `IdempotencyKeys/${d1}` };
        return {
          collection: vi.fn((subCol: string) => {
            if (subCol === 'Lists') {
              return {
                doc: vi.fn((listId: string) => ({
                  collection: vi.fn((leafCol: string) => ({
                    doc: vi.fn((d3: string) => ({ id: d3, path: `${colName}/${d1}/${subCol}/${listId}/${leafCol}/${d3}` })),
                  })),
                })),
              };
            }
            if (subCol === 'InventoryLots') {
              return {
                doc: vi.fn((lotId: string) => ({ id: lotId, path: `${colName}/${d1}/${subCol}/${lotId}` })),
                where: vi.fn().mockReturnThis(), limit: vi.fn(() => ({ _path: `${colName}/${d1}/${subCol}` })),
              };
            }
            return {
              doc: vi.fn((docId?: string) => ({ id: docId || 'tx-mock-id', path: `${colName}/${d1}/${subCol}/${docId || 'tx-mock-id'}` })),
            };
          }),
        };
      }),
    })),
    runTransaction: vi.fn(async (cb: (tx: any) => Promise<any>) => cb({
      get: vi.fn(async (ref: any) => {
        const path = ref.path || ref._path || '';
        if (path.includes('IdempotencyKeys/')) return { exists: Boolean(idempDocData), data: () => idempDocData };
        if (path.includes('InventoryLots')) return { docs: lotDocs.map((d) => ({ id: d.id, data: () => d })) };
        return { exists: Boolean(itemDocData), data: () => itemDocData || {} };
      }),
      update: vi.fn((ref: { path: string }, data: any) => { writes.push({ op: 'update', path: ref.path, data }); }),
      set: vi.fn((ref: { path: string }, data: any) => { writes.push({ op: 'set', path: ref.path, data }); }),
      create: vi.fn((ref: { path: string }, data: any) => { writes.push({ op: 'create', path: ref.path, data }); }),
    })),
  },
}));

import { POST } from './route';

describe('POST /api/inventory/transactions — Inbound Lots Tests (L3b)', () => {
  const cc = 'COMP-A';

  beforeEach(() => {
    vi.clearAllMocks();
    writes = [];
    lotDocs = [];
    itemDocData = null;
    idempDocData = null;
    mocks.verifyUser.mockResolvedValue({
      status: 200, uid: 'user-1', userData: { company_code: cc, user_name: '테스터', role: 'admin' },
    });
    mocks.checkWritePermission.mockResolvedValue(true);
  });

  const sendReq = (body: Record<string, unknown>) =>
    POST(new NextRequest('http://localhost:3000/api/inventory/transactions', {
      method: 'POST',
      body: JSON.stringify({
        company_code: cc, listId: 'list-1', item: { item_id: 'item-1', item_name: '테스트품목' },
        idempotencyKey: 'idemp-in-1', ...body,
      }),
    }));

  it('type IN + inbound_lots -> V2, IN 이동, 카운터 반영', async () => {
    itemDocData = { quantity: 10, safety_stock: 5, item_name: 'LOT품목', lot_tracked: true, lot_assigned_qty: 0 };
    const res = await sendReq({
      type: 'IN', qty: 5,
      inbound_lots: [{ lot_number: 'LOT-IN-1', qty: 5, expiration_date: '2028-12-31' }],
    });
    expect(res.status).toBe(200);

    const lotWrite = writes.find((w) => w.path.includes('InventoryLots') && (w.data as any).lot_scheme === 'V2');
    expect(lotWrite).toBeDefined();
    expect((lotWrite?.data as any).inbound_kind).toBe('MANUAL');
    expect((lotWrite?.data as any).inbound_refs[0].kind).toBe('MANUAL');

    const movWrite = writes.find((w) => w.path.includes('LotMovements') && (w.data as any).type === 'IN');
    expect(movWrite).toBeDefined();
    expect((movWrite?.data as any).purpose).toBe('INBOUND');

    const itemWrite = writes.find((w) => w.path.includes('Items/item-1'));
    expect((itemWrite?.data as any).lot_assigned_qty).toBe(5);
  });

  it('type 없음 + 증가 + inbound_lots -> 400 INBOUND_LOTS_NOT_ALLOWED', async () => {
    itemDocData = { quantity: 10, safety_stock: 5, item_name: 'LOT품목', lot_tracked: true };
    const res = await sendReq({
      qty: 15, inbound_lots: [{ lot_number: 'LOT-IN-1', qty: 5 }],
    });
    expect(res.status).toBe(400);
    const json = await res.json();
    expect(json.code).toBe('INBOUND_LOTS_NOT_ALLOWED');
    expect(writes).toEqual([]);
  });

  it('type IN + 출고용 lots -> 400 LOT_FIELD_MISMATCH', async () => {
    itemDocData = { quantity: 10, safety_stock: 5, item_name: 'LOT품목', lot_tracked: true };
    const res = await sendReq({
      type: 'IN', qty: 5, lots: [{ lot_id: 'lot-1', qty: 5 }],
    });
    expect(res.status).toBe(400);
    const json = await res.json();
    expect(json.code).toBe('LOT_FIELD_MISMATCH');
    expect(writes).toEqual([]);
  });

  it('type OUT 의 기존 lots 동작 그대로', async () => {
    itemDocData = { quantity: 10, safety_stock: 5, item_name: 'LOT품목', lot_tracked: true, lot_assigned_qty: 10, is_food: false };
    lotDocs = [{ id: 'lot-1', lot_scheme: 'V2', is_open: true, lot_remaining_qty: 10, hold_qty: 0, expiration_date: '2099-12-31' }];

    const res = await sendReq({
      type: 'OUT', qty: 3, lots: [{ lot_id: 'lot-1', qty: 3 }],
    });
    expect(res.status).toBe(200);
  });

  it('같은 멱등 키 + 다른 inbound_lots -> 409 IDEMPOTENCY_KEY_REUSED', async () => {
    idempDocData = {
      request_hash: hashInboundLots([{ lot_number: 'LOT-A', qty: 5 }]),
    };
    const res = await sendReq({
      type: 'IN', qty: 5, inbound_lots: [{ lot_number: 'LOT-B', qty: 5 }],
    });
    expect(res.status).toBe(409);
    const json = await res.json();
    expect(json.code).toBe('IDEMPOTENCY_KEY_REUSED');
    expect(writes).toEqual([]);
  });

  it('같은 키 같은 본문 -> 기존 결과 및 쓰기 0', async () => {
    const rawLots = [{ lot_number: 'LOT-SAME', qty: 5 }];
    idempDocData = { request_hash: hashInboundLots(rawLots) };

    const res = await sendReq({
      type: 'IN', qty: 5, inbound_lots: rawLots,
    });
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.message).toContain('Idempotent replay');
    expect(writes).toEqual([]);
  });

  it('LOT 품목 아님 + inbound_lots -> 400 LOT_NOT_TRACKED', async () => {
    itemDocData = { quantity: 10, safety_stock: 5, item_name: '일반품목', lot_tracked: false };
    const res = await sendReq({
      type: 'IN', qty: 5, inbound_lots: [{ lot_number: 'LOT-1', qty: 5 }],
    });
    expect(res.status).toBe(400);
    const json = await res.json();
    expect(json.code).toBe('LOT_NOT_TRACKED');
    expect(writes).toEqual([]);
  });
});
