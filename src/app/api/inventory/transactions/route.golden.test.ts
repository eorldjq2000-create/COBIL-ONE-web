import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  checkWritePermission: vi.fn(),
  emitWebhook: vi.fn(),
}));

let itemDocData: Record<string, unknown> | null;
let idempExists: boolean;
let writes: WriteOp[];

interface WriteOp { op: 'update' | 'set' | 'create'; path: string; data: Record<string, unknown>; }

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/utils/permissions', () => ({ checkWritePermission: mocks.checkWritePermission }));
vi.mock('@/lib/webhooks/emitWebhook', () => ({ emitWebhook: mocks.emitWebhook }));
vi.mock('firebase-admin/firestore', () => ({
  FieldValue: { serverTimestamp: vi.fn(() => 'SENTINEL_TS') },
}));

vi.mock('@/lib/firebaseAdmin', () => ({
  adminDb: {
    collection: vi.fn((c1: string) => ({
      doc: vi.fn((d1?: string) => {
        if (c1 === 'IdempotencyKeys') return { id: d1, path: `IdempotencyKeys/${d1}` };
        return {
          collection: vi.fn((c2: string) => ({
            doc: vi.fn((d2?: string) => {
              if (c2 === 'Lists') {
                return { collection: vi.fn((c3: string) => ({ doc: vi.fn((d3: string) => ({ id: d3, path: `${c1}/${d1}/${c2}/${d2}/${c3}/${d3}` })) })) };
              }
              const txId = d2 || 'tx-mock-id';
              return { id: txId, path: `${c1}/${d1}/${c2}/${txId}` };
            }),
          })),
        };
      }),
    })),
    runTransaction: vi.fn(async (cb: (tx: any) => Promise<any>) => cb({
      get: vi.fn(async (ref: { path: string }) => ({ exists: ref.path.startsWith('IdempotencyKeys/') ? idempExists : Boolean(itemDocData), data: () => itemDocData || {} })),
      update: vi.fn((ref: { path: string }, data: any) => { writes.push({ op: 'update', path: ref.path, data }); }),
      set: vi.fn((ref: { path: string }, data: any) => { writes.push({ op: 'set', path: ref.path, data }); }),
      create: vi.fn((ref: { path: string }, data: any) => { writes.push({ op: 'create', path: ref.path, data }); }),
    })),
  },
}));

import { POST } from './route';

const mkItem = (qty: number, status: string): WriteOp => ({
  op: 'update', path: 'Companies/COMP-A/Lists/list-1/Items/item-1',
  data: { quantity: qty, status, updated_at: 'SENTINEL_TS' },
});

const mkTx = (type: string, qty: number, prev: number, next: number, extra: Record<string, unknown> = {}): WriteOp => ({
  op: 'set', path: 'Companies/COMP-A/Inventory_Transactions/tx-mock-id',
  data: {
    company_code: 'COMP-A', list_id: 'list-1', item_id: 'item-1', item_name: '테스트품목',
    sku_code: null, type, quantity: qty, prev_quantity: prev, next_quantity: next,
    memo: '관리자 직접 재고수정', created_at: 'SENTINEL_TS', created_by: 'user-1',
    manager_name: '테스터', branch_uid: 'HQ', ...extra,
  },
});

const mkIdemp = (key: string): WriteOp => ({
  op: 'create', path: `IdempotencyKeys/${key}`,
  data: { created_at: 'SENTINEL_TS', ttl: expect.any(Date) },
});

describe('POST /api/inventory/transactions — Golden Tests', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    writes = [];
    idempExists = false;
    itemDocData = null;
    mocks.verifyUser.mockResolvedValue({
      status: 200, uid: 'user-1',
      userData: { company_code: 'COMP-A', user_name: '테스터', role: 'staff' },
    });
    mocks.checkWritePermission.mockResolvedValue(true);
  });

  const sendReq = (body: Record<string, unknown>) =>
    POST(new NextRequest('http://localhost:3000/api/inventory/transactions', {
      method: 'POST',
      body: JSON.stringify({ company_code: 'COMP-A', listId: 'list-1', item: { item_id: 'item-1', item_name: '테스트품목' }, idempotencyKey: 'idemp-1', ...body }),
    }));

  it('입고 +5 (재고 10, 안전 8)', async () => {
    itemDocData = { quantity: 10, safety_stock: 8, item_name: '테스트품목' };
    const res = await sendReq({ type: 'IN', qty: 5 });
    expect(res.status).toBe(200);
    expect(writes).toEqual([mkItem(15, '정상'), mkTx('IN', 5, 10, 15), mkIdemp('idemp-1')]);
  });

  it('출고 −3 (재고 10, 안전 8 → 알람 교차)', async () => {
    itemDocData = { quantity: 10, safety_stock: 8, item_name: '테스트품목' };
    const res = await sendReq({ type: 'OUT', qty: 3 });
    expect(res.status).toBe(200);
    expect(writes).toEqual([
      mkItem(7, '부족'),
      mkTx('OUT', 3, 10, 7, {
        is_alarm: true, alarm_type: 'LOW_STOCK', is_read: false,
        alarm_message: '테스트품목 재고 부족: 7개 (안전재고 8개)',
      }),
      mkIdemp('idemp-1'),
    ]);
  });

  it('품절 교차 (재고 2 → 0)', async () => {
    itemDocData = { quantity: 2, safety_stock: 8, item_name: '테스트품목' };
    const res = await sendReq({ type: 'OUT', qty: 2 });
    expect(res.status).toBe(200);
    expect(writes).toEqual([
      mkItem(0, '품절'),
      mkTx('OUT', 2, 2, 0, { is_alarm: true, alarm_type: 'LOW_STOCK', is_read: false, alarm_message: '테스트품목 품절' }),
      mkIdemp('idemp-1'),
    ]);
  });

  it('음수 허용 (override + reason)', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200, uid: 'user-1',
      userData: { company_code: 'COMP-A', user_name: '테스터', role: 'master' },
    });
    itemDocData = { quantity: 2, safety_stock: 8, item_name: '테스트품목' };
    const res = await sendReq({ type: 'OUT', qty: 5, allow_negative: true, reason_code: 'DAMAGE' });
    expect(res.status).toBe(200);
    expect(writes).toEqual([
      mkItem(-3, '품절'),
      mkTx('OUT', 5, 2, -3, {
        is_alarm: true, alarm_type: 'LOW_STOCK', is_read: false,
        alarm_message: '테스트품목 품절', reason_code: 'DAMAGE', negative_override: true,
      }),
      mkIdemp('idemp-1'),
    ]);
  });

  it('보류 있는 품목 가용 초과 출고 → 거절·쓰기 0', async () => {
    itemDocData = { quantity: 10, qc_hold_qty: 5, safety_stock: 8, item_name: '테스트품목' };
    const res = await sendReq({ type: 'OUT', qty: 8 });
    expect(res.status).toBe(409);
    expect(writes).toEqual([]);
  });

  it('안전재고 없음 (→10 기본)', async () => {
    itemDocData = { quantity: 12, item_name: '테스트품목' };
    const res = await sendReq({ type: 'OUT', qty: 3 });
    expect(res.status).toBe(200);
    expect(writes).toEqual([
      mkItem(9, '부족'),
      mkTx('OUT', 3, 12, 9, {
        is_alarm: true, alarm_type: 'LOW_STOCK', is_read: false,
        alarm_message: '테스트품목 재고 부족: 9개 (안전재고 10개)',
      }),
      mkIdemp('idemp-1'),
    ]);
  });

  it('절대값 모드 (증가 및 감소 알람)', async () => {
    itemDocData = { quantity: 10, safety_stock: 8, item_name: '테스트품목' };
    const res1 = await sendReq({ qty: 15 });
    expect(res1.status).toBe(200);
    expect(writes).toEqual([mkItem(15, '정상'), mkTx('IN', 5, 10, 15), mkIdemp('idemp-1')]);

    writes = [];
    itemDocData = { quantity: 10, safety_stock: 8, item_name: '테스트품목' };
    const res2 = await sendReq({ qty: 7, idempotencyKey: 'idemp-2' });
    expect(res2.status).toBe(200);
    expect(writes).toEqual([
      mkItem(7, '부족'),
      mkTx('OUT', 3, 10, 7, {
        is_alarm: true, alarm_type: 'LOW_STOCK', is_read: false,
        alarm_message: '테스트품목 재고 부족: 7개 (안전재고 8개)',
      }),
      mkIdemp('idemp-2'),
    ]);
  });

  it('같은 멱등키 재요청 → 재실행 차단 및 쓰기 0', async () => {
    idempExists = true;
    itemDocData = { quantity: 10, safety_stock: 8, item_name: '테스트품목' };
    const res = await sendReq({ type: 'IN', qty: 5 });
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.message).toContain('Idempotent replay');
    expect(writes).toEqual([]);
  });
});
