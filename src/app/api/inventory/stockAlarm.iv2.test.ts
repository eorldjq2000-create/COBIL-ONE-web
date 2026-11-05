import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const { mocks, dbState, mockDb } = vi.hoisted(() => {
  const mocks = { verifyUser: vi.fn(), checkWritePermission: vi.fn() };
  const dbState = { itemData: null as any, idempExists: false, writes: [] as any[] };
  const createCol = (colName: string): any => ({
    doc: (docId?: string) => ({
      id: docId || 'gen-doc',
      _isIdemp: colName === 'IdempotencyKeys',
      collection: (sub: string) => createCol(sub),
    }),
    where: () => ({ limit: () => ({ _isQuery: true }) }),
    limit: () => ({ _isSerials: colName === 'Serials' }),
  });
  const mockDb = {
    collection: (col: string) => createCol(col),
    runTransaction: async (cb: any) => {
      const { createStrictTx } = await import('@/lib/billing/testing/strictTx');
      const underlying = {
        get: async (ref: any) => {
          if (ref?._isSerials) return { empty: true, size: 0, docs: [] };
          if (ref?._isIdemp) return { exists: dbState.idempExists, data: () => ({}) };
          if (ref?._isQuery) return { empty: false, docs: [{ id: 'ITEM-1', ref: { id: 'ITEM-1' }, data: () => dbState.itemData }] };
          return { exists: true, id: 'ITEM-1', data: () => dbState.itemData };
        },
        update: () => {}, set: () => {}, create: () => {},
      };
      const strictTx = createStrictTx(underlying);
      await cb(strictTx);
      dbState.writes = strictTx.getWrites().map((w: any) => ({ type: w.type, data: w.data }));
    },
  };
  return { mocks, dbState, mockDb };
});

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/utils/permissions', () => ({ checkWritePermission: mocks.checkWritePermission }));
vi.mock('@/lib/firebaseAdmin', () => ({ adminDb: mockDb }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: () => mockDb }));
vi.mock('firebase-admin/firestore', () => ({
  FieldValue: { serverTimestamp: vi.fn(() => 'SERVER_TIMESTAMP') },
}));

import { POST as postTransactions } from './transactions/route';
import { POST as postStockAdjust } from './stock-adjust/route';
import { POST as postBarcode } from '../warehouse/barcode/route';

const userAuth = {
  status: 200, uid: 'user-1',
  userData: { company_code: 'COMP_A', user_name: '관리자', role: 'admin' },
};

function txReq(body: any) {
  return new NextRequest('http://localhost:3000/api/inventory/transactions', { method: 'POST', body: JSON.stringify(body) });
}

describe('IV2 stockAlarm: 수동 재고 3경로 공용 헬퍼 연결 검증', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    dbState.writes = [];
    dbState.itemData = { quantity: 10, safety_stock: 10, item_name: '부품A', sku_code: 'MAT-01', moving_average_cost: 1000 };
    dbState.idempExists = false;
    mocks.verifyUser.mockResolvedValue(userAuth);
    mocks.checkWritePermission.mockResolvedValue(true);
  });

  it('1. transactions: 10 → 출고 1 (안전재고 10) → 알람 기록 (LOW_STOCK, is_read: false)', async () => {
    const res = await postTransactions(txReq({ company_code: 'COMP_A', listId: 'L1', item: { item_id: 'ITEM-1', item_name: '부품A' }, type: 'OUT', qty: 1, idempotencyKey: 'k1' }));
    expect(res.status).toBe(200);
    const txLog = dbState.writes.find(w => w.type === 'set')?.data;
    expect(txLog?.is_alarm).toBe(true);
    expect(txLog?.alarm_type).toBe('LOW_STOCK');
    expect(txLog?.is_read).toBe(false);
    expect(txLog?.alarm_message).toContain('재고 부족');
  });

  it('2. transactions: 9 → 출고 1 (이미 부족) → 알람 없음', async () => {
    dbState.itemData.quantity = 9;
    const res = await postTransactions(txReq({ company_code: 'COMP_A', listId: 'L1', item: { item_id: 'ITEM-1', item_name: '부품A' }, type: 'OUT', qty: 1, idempotencyKey: 'k2' }));
    expect(res.status).toBe(200);
    expect(dbState.writes.find(w => w.type === 'set')?.data?.is_alarm).toBeUndefined();
  });

  it('3. transactions: 12 → 출고 12 → 품절 메시지 알람', async () => {
    dbState.itemData.quantity = 12;
    const res = await postTransactions(txReq({ company_code: 'COMP_A', listId: 'L1', item: { item_id: 'ITEM-1', item_name: '부품A' }, type: 'OUT', qty: 12, idempotencyKey: 'k3' }));
    expect(res.status).toBe(200);
    const txLog = dbState.writes.find(w => w.type === 'set')?.data;
    expect(txLog?.is_alarm).toBe(true);
    expect(txLog?.alarm_message).toBe('부품A 품절');
  });

  it('4. transactions: 입고 → 알람 없음 및 moving_average_cost 키 없음', async () => {
    const res = await postTransactions(txReq({ company_code: 'COMP_A', listId: 'L1', item: { item_id: 'ITEM-1', item_name: '부품A' }, type: 'IN', qty: 5, idempotencyKey: 'k4' }));
    expect(res.status).toBe(200);
    expect(dbState.writes.find(w => w.type === 'set')?.data?.is_alarm).toBeUndefined();
    expect(dbState.writes.find(w => w.type === 'update')?.data?.moving_average_cost).toBeUndefined();
  });

  it('5. transactions: safety_stock 문자열 "5" → 5 기준 알람 발생', async () => {
    dbState.itemData = { quantity: 6, safety_stock: '5', item_name: '부품A' };
    const res = await postTransactions(txReq({ company_code: 'COMP_A', listId: 'L1', item: { item_id: 'ITEM-1', item_name: '부품A' }, type: 'OUT', qty: 2, idempotencyKey: 'k5' }));
    expect(res.status).toBe(200);
    expect(dbState.writes.find(w => w.type === 'set')?.data?.is_alarm).toBe(true);
  });

  it('6. transactions: 권한 거부 / 수량 오류 / 멱등키 재호출 → 쓰기 0회', async () => {
    mocks.checkWritePermission.mockResolvedValueOnce(false);
    const r1 = await postTransactions(txReq({ company_code: 'COMP_A', listId: 'L1', item: { item_id: 'ITEM-1' }, type: 'IN', qty: 1, idempotencyKey: 'k6' }));
    expect(r1.status).toBe(403);
    expect(dbState.writes.length).toBe(0);

    const r2 = await postTransactions(txReq({ company_code: 'COMP_A', listId: 'L1', item: { item_id: 'ITEM-1' }, type: 'IN', qty: 0, idempotencyKey: 'k7' }));
    expect(r2.status).toBe(400);
    expect(dbState.writes.length).toBe(0);

    dbState.idempExists = true;
    const r3 = await postTransactions(txReq({ company_code: 'COMP_A', listId: 'L1', item: { item_id: 'ITEM-1' }, type: 'IN', qty: 1, idempotencyKey: 'k8' }));
    expect(r3.status).toBe(200);
    expect(dbState.writes.length).toBe(0);
  });

  it('7. stock-adjust: 10 → OUT 1 → 알람 기록 & StrictTx(읽기 전 쓰기 검증)', async () => {
    const res = await postStockAdjust(new NextRequest('http://localhost:3000/api/inventory/stock-adjust', {
      method: 'POST', body: JSON.stringify({ listId: 'L1', materialCode: 'MAT-01', qty: 1, type: 'OUT' }),
    }));
    expect(res.status).toBe(200);
    const txLog = dbState.writes.find(w => w.type === 'set')?.data;
    expect(txLog?.is_alarm).toBe(true);
    expect(txLog?.alarm_type).toBe('LOW_STOCK');
  });

  it('8. stock-adjust: IN 5 → 알람 없음 및 moving_average_cost 키 없음', async () => {
    const res = await postStockAdjust(new NextRequest('http://localhost:3000/api/inventory/stock-adjust', {
      method: 'POST', body: JSON.stringify({ listId: 'L1', materialCode: 'MAT-01', qty: 5, type: 'IN' }),
    }));
    expect(res.status).toBe(200);
    expect(dbState.writes.find(w => w.type === 'set')?.data?.is_alarm).toBeUndefined();
    expect(dbState.writes.find(w => w.type === 'update')?.data?.moving_average_cost).toBeUndefined();
  });

  it('9. barcode: 10 → subtract 1 → 알람 기록 & StrictTx', async () => {
    const res = await postBarcode(new NextRequest('http://localhost:3000/api/warehouse/barcode', {
      method: 'POST', body: JSON.stringify({ listId: 'L1', scannedItem: { id: 'ITEM-1', item_name: '부품A' }, actionType: 'subtract', qty: 1 }),
    }));
    expect(res.status).toBe(200);
    const txLog = dbState.writes.find(w => w.type === 'set')?.data;
    expect(txLog?.is_alarm).toBe(true);
    expect(txLog?.alarm_type).toBe('LOW_STOCK');
  });

  it('10. barcode: add 5 → 알람 없음 및 moving_average_cost 키 없음', async () => {
    const res = await postBarcode(new NextRequest('http://localhost:3000/api/warehouse/barcode', {
      method: 'POST', body: JSON.stringify({ listId: 'L1', scannedItem: { id: 'ITEM-1', item_name: '부품A' }, actionType: 'add', qty: 5 }),
    }));
    expect(res.status).toBe(200);
    expect(dbState.writes.find(w => w.type === 'set')?.data?.is_alarm).toBeUndefined();
    expect(dbState.writes.find(w => w.type === 'update')?.data?.moving_average_cost).toBeUndefined();
  });
});
