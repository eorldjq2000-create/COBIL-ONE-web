import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

let hasWritten = false;
const mocks = vi.hoisted(() => {
  const transaction = { get: vi.fn(), set: vi.fn(), update: vi.fn(), delete: vi.fn() };
  const runTransaction = vi.fn(async (cb: (tx: any) => Promise<any>) => cb(transaction));
  const doc = vi.fn(), collection = vi.fn(), verifyUser = vi.fn();
  const checkWritePermission = vi.fn(), checkModuleEntitlement = vi.fn(), getPostingMode = vi.fn();
  const assertMonthOpen = vi.fn();
  return {
    transaction, runTransaction, doc, collection, verifyUser,
    checkWritePermission, checkModuleEntitlement, getPostingMode,
    assertMonthOpen, db: { collection, runTransaction },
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
vi.mock('@/lib/finance/monthLock', () => ({
  assertMonthOpen: mocks.assertMonthOpen,
  AccountingMonthLockedError: class AccountingMonthLockedError extends Error {
    readonly status = 409;
    readonly code = 'ACCOUNTING_MONTH_LOCKED';
    constructor(month: string) {
      super(`${month}은 회계 마감된 달입니다`);
      this.name = 'AccountingMonthLockedError';
    }
  },
}));
vi.mock('firebase-admin/firestore', () => ({ FieldValue: { serverTimestamp: vi.fn(() => 'MOCK_TIMESTAMP') } }));
vi.mock('@/lib/counters/docCounters', () => ({ generateDocNumber: vi.fn(async () => 'SH-202610-00001') }));

import { POST } from './route';
import { AccountingMonthLockedError } from '@/lib/finance/monthLock';

describe('POST /api/logistics/shipments - R1 requirement tests', () => {
  const itemsSubRef = { id: 'Items-ref' };
  const salesOrderRef = {
    id: 'SO-1',
    collection: vi.fn((s: string) => (s === 'Items' ? itemsSubRef : {})),
  };
  const shipmentRef = { id: 'SH-NEW' };
  const txRef = { id: 'TX-1' };
  const whDocRef = { id: 'WH-ITEM-99', collection: vi.fn(() => ({ limit: vi.fn(() => ({ empty: true, docs: [] })) })) };
  let writtenDocs: Array<{ ref: any; data: any }> = [];

  const postReq = (b: any) =>
    POST(new NextRequest('http://localhost:3000/api/logistics/shipments', {
      method: 'POST',
      body: JSON.stringify(b),
    }));

  const mockTxGet = (soData: any, whQty = 20) => {
    mocks.transaction.get.mockImplementation(async (ref: any) => {
      if (hasWritten) {
        throw new Error('Firestore transactions require all reads before writes.');
      }
      if (ref === salesOrderRef) return { exists: !!soData, data: () => soData };
      if (ref === itemsSubRef) return { empty: true, docs: [] };
      if (ref === whDocRef) {
        return {
          exists: true, id: 'WH-ITEM-99', ref: whDocRef,
          data: () => ({ quantity: whQty, item_name: '정밀센서' }),
        };
      }
      return { exists: false, empty: true, docs: [] };
    });
  };

  beforeEach(() => {
    vi.clearAllMocks();
    hasWritten = false;
    writtenDocs = [];
    mocks.verifyUser.mockResolvedValue({
      status: 200, uid: 'user-1',
      userData: { company_code: 'COMP-A', branch: 'HQ', role: 'admin', rank: '이사', user_name: '관리자' },
    });
    mocks.checkWritePermission.mockResolvedValue(true);
    mocks.getPostingMode.mockResolvedValue('IMMEDIATE');
    mocks.checkModuleEntitlement.mockResolvedValue({ allowed: true });
    mocks.assertMonthOpen.mockResolvedValue(undefined);
    mocks.transaction.get.mockImplementation(async () => ({ exists: false, empty: true, docs: [] }));
    mocks.transaction.set.mockImplementation((ref: any, data: any) => {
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
          if (sub === 'Inventory_Lists') return { doc: vi.fn((id?: string) => ({ get: vi.fn(async () => ({ exists: id === 'WH-1', data: () => ({ is_deleted: false, list_name: '중앙창고' }) })) })) };
          if (sub === 'Lists') return { doc: vi.fn(() => ({ collection: vi.fn(() => ({ doc: vi.fn(() => whDocRef), where: vi.fn(() => ({ limit: vi.fn(() => ({})) })) })) })) };
          return { doc: vi.fn(() => ({ id: 'doc-id' })) };
        }),
      })),
    }));
  });

  it('본문 branchId를 무시하고 수주 문서의 branch_id를 출하와 원장에 저장한다', async () => {
    mockTxGet({
      status: 'APPROVED',
      branch_id: 'BRANCH-BUSAN',
      client_id: 'CL-1',
      client_name: '한라정밀',
      items: [{ item_id: 'ITEM-1', item_name: '정밀센서', qty: 5, price: 10000, shipped_qty: 0 }],
    });

    const res = await postReq({
      salesOrderId: 'SO-1',
      warehouseId: 'WH-1',
      branchId: 'HACKED-BRANCH',
      items: [{ item_id: 'ITEM-1', qty: 2 }],
    });

    expect(res.status).toBe(200);
    const shipmentWrite = writtenDocs.find((w) => w.ref === shipmentRef);
    expect(shipmentWrite).toBeDefined();
    expect(shipmentWrite?.data.branch_id).toBe('BRANCH-BUSAN');

    const ledgerWrite = writtenDocs.find((w) => w.data?.type === 'SALE');
    expect(ledgerWrite).toBeDefined();
    expect(ledgerWrite?.data.branch_id).toBe('BRANCH-BUSAN');
  });

  it('출하 품목마다 inventory_item_id와 inventory_list_id가 저장된다', async () => {
    mockTxGet({
      status: 'APPROVED',
      branch_id: 'BRANCH-BUSAN',
      client_id: 'CL-1',
      items: [{ item_id: 'ITEM-1', item_name: '정밀센서', qty: 5, price: 10000, shipped_qty: 0 }],
    });

    const res = await postReq({
      salesOrderId: 'SO-1',
      warehouseId: 'WH-1',
      items: [{ item_id: 'ITEM-1', qty: 2 }],
    });

    expect(res.status).toBe(200);
    const shipmentWrite = writtenDocs.find((w) => w.ref === shipmentRef);
    expect(shipmentWrite).toBeDefined();
    const item = shipmentWrite?.data.items[0];
    expect(item.inventory_item_id).toBe('WH-ITEM-99');
    expect(item.inventory_list_id).toBe('WH-1');
  });

  it('회계 월 마감 시 409를 반환하고 트랜잭션 쓰기(set/update)가 0회여야 한다', async () => {
    mocks.assertMonthOpen.mockRejectedValue(new AccountingMonthLockedError('2026-10'));
    mockTxGet({
      status: 'APPROVED', branch_id: 'BRANCH-BUSAN', client_id: 'CL-1',
      items: [{ item_id: 'ITEM-1', item_name: '정밀센서', qty: 5, price: 10000, shipped_qty: 0 }],
    });

    const res = await postReq({
      salesOrderId: 'SO-1',
      warehouseId: 'WH-1',
      items: [{ item_id: 'ITEM-1', qty: 2 }],
    });

    expect(res.status).toBe(409);
    const body = await res.json();
    expect(body.error).toContain('회계 마감된 달입니다');
    expect(mocks.transaction.set).toHaveBeenCalledTimes(0);
    expect(mocks.transaction.update).toHaveBeenCalledTimes(0);
  });

  it('잠긴 달이라도 단가 0원 출하 시 assertMonthOpen 호출 없이 출하가 성공해야 한다', async () => {
    mocks.assertMonthOpen.mockRejectedValue(new AccountingMonthLockedError('2026-10'));
    mockTxGet({
      status: 'APPROVED', branch_id: 'BRANCH-BUSAN', client_id: 'CL-1',
      items: [{ item_id: 'ITEM-1', item_name: '샘플센서', qty: 5, price: 0, shipped_qty: 0 }],
    });

    const res = await postReq({
      salesOrderId: 'SO-1', warehouseId: 'WH-1', items: [{ item_id: 'ITEM-1', qty: 2 }],
    });

    expect(res.status).toBe(200);
    expect(mocks.assertMonthOpen).toHaveBeenCalledTimes(0);
    expect(mocks.transaction.set).toHaveBeenCalled();
  });
});
