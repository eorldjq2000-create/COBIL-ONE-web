import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

let hasWritten = false;
const mocks = vi.hoisted(() => {
  const transaction = { get: vi.fn(), set: vi.fn(), update: vi.fn(), delete: vi.fn() };
  const runTransaction = vi.fn(async (cb: (tx: any) => Promise<any>) => cb(transaction));
  const doc = vi.fn(), collection = vi.fn(), verifyUser = vi.fn();
  const checkWritePermission = vi.fn(), checkModuleEntitlement = vi.fn(), getPostingMode = vi.fn();
  return { transaction, runTransaction, doc, collection, verifyUser, checkWritePermission, checkModuleEntitlement, getPostingMode, db: { collection, runTransaction } };
});

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/firebaseAdmin', () => ({ db: mocks.db }));
vi.mock('@/utils/permissions', () => ({ checkWritePermission: mocks.checkWritePermission }));
vi.mock('@/lib/moduleEntitlement', () => ({ checkModuleEntitlement: mocks.checkModuleEntitlement }));
vi.mock('@/lib/finance/postingMode', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/finance/postingMode')>()),
  getPostingMode: mocks.getPostingMode,
}));
vi.mock('firebase-admin/firestore', () => ({ FieldValue: { serverTimestamp: vi.fn(() => 'MOCK_TIMESTAMP') } }));
vi.mock('@/lib/counters/docCounters', () => ({ generateDocNumber: vi.fn(async () => 'SH-202610-00001') }));

import { POST } from './route';

describe('POST /api/logistics/shipments - Ledger & Journal', () => {
  const itemsSubRef = { id: 'Items-ref' };
  const salesOrderRef = { id: 'SO-1', collection: vi.fn((s: string) => (s === 'Items' ? itemsSubRef : {})) };
  const shipmentRef = { id: 'SH-NEW' }, txRef = { id: 'TX-1' };
  const whDocRef = { id: 'ITEM-1', collection: vi.fn(() => ({ limit: vi.fn(() => ({ empty: true, docs: [] })) })) };
  let writtenDocs: Array<{ ref: any; data: any }> = [];

  const postReq = (b: any) => POST(new NextRequest('http://localhost:3000/api/logistics/shipments', { method: 'POST', body: JSON.stringify(b) }));

  const mockTxGet = (soData: any, whQty = 20) => {
    mocks.transaction.get.mockImplementation(async (ref: any) => {
      if (hasWritten) throw new Error('Firestore transactions require all reads before writes.');
      if (ref === salesOrderRef) return { exists: !!soData, data: () => soData };
      if (ref === itemsSubRef) return { empty: true, docs: [] };
      if (ref === whDocRef) return { exists: true, id: 'ITEM-1', ref: whDocRef, data: () => ({ quantity: whQty, item_name: '상품A' }) };
      return { exists: false, empty: true, docs: [] };
    });
  };

  beforeEach(() => {
    vi.clearAllMocks(); hasWritten = false; writtenDocs = [];
    mocks.verifyUser.mockResolvedValue({ status: 200, uid: 'user-ship-1', userData: { company_code: 'COMP-A', branch: 'HQ', role: 'user', rank: '사원', user_name: '물류' } });
    mocks.checkWritePermission.mockResolvedValue(true);
    mocks.getPostingMode.mockResolvedValue('IMMEDIATE');
    mocks.checkModuleEntitlement.mockResolvedValue({ allowed: true });
    mocks.transaction.get.mockImplementation(async () => ({ exists: false, empty: true, docs: [] }));
    mocks.transaction.set.mockImplementation((ref: any, data: any) => { hasWritten = true; writtenDocs.push({ ref, data }); });
    mocks.transaction.update.mockImplementation(() => { hasWritten = true; });

    mocks.collection.mockImplementation(() => ({
      doc: vi.fn(() => ({
        collection: vi.fn((sub: string) => {
          if (sub === 'SalesOrders') return { doc: vi.fn(() => salesOrderRef) };
          if (sub === 'Shipments') return { doc: vi.fn(() => shipmentRef) };
          if (sub === 'Inventory_Transactions') return { doc: vi.fn(() => txRef) };
          if (sub === 'Inventory_Lists') return { doc: vi.fn((id?: string) => ({ get: vi.fn(async () => ({ exists: id === 'WH-CENTRAL', data: () => ({ is_deleted: false, list_name: '중앙창고' }) })) })) };
          if (sub === 'Lists') return { doc: vi.fn(() => ({ collection: vi.fn(() => ({ doc: vi.fn(() => whDocRef), where: vi.fn(() => ({ limit: vi.fn(() => ({})) })) })) })) };
          if (sub === 'clientReceivables') return { doc: vi.fn((id?: string) => ({ id: id || 'REC-DOC', collectionName: 'clientReceivables' })) };
          if (sub === 'JournalEntries') return { doc: vi.fn(() => ({ id: 'JRN-DOC', collectionName: 'JournalEntries' })) };
          return { doc: vi.fn(() => ({ id: 'UNKNOWN-DOC' })) };
        }),
      })),
    }));
  });

  it('① 회계 구독 → 원장 1·전표 1(균형)', async () => {
    mocks.checkModuleEntitlement.mockResolvedValue({ allowed: true });
    mockTxGet({ order_number: 'ORD-101', status: 'CONFIRMED', branch_id: 'HQ', client_id: 'CLI-99', client: '대한물산', items: [{ item_id: 'ITEM-1', item_name: '상품A', quantity: 10, shipped_qty: 0, price: 1000 }] }, 20);

    const res = await postReq({ salesOrderId: 'SO-1', warehouseId: 'WH-CENTRAL', items: [{ item_id: 'ITEM-1', qty: 10, unit_price: 1000 }] });
    expect(res.status).toBe(200);

    const ledgerWrite = writtenDocs.find((w) => w.ref.collectionName === 'clientReceivables');
    expect(ledgerWrite).toBeDefined();
    expect(ledgerWrite?.data.type).toBe('SALE');
    expect(ledgerWrite?.data.supply_amount).toBe(10000);
    expect(ledgerWrite?.data.vat).toBe(1000);
    expect(ledgerWrite?.data.amount).toBe(11000);
    expect(ledgerWrite?.data.client_id).toBe('CLI-99');

    const journalWrite = writtenDocs.find((w) => w.ref.collectionName === 'JournalEntries');
    expect(journalWrite).toBeDefined();
    expect(journalWrite?.data.source).toBe('SALES');
    expect(journalWrite?.data.total_amount).toBe(11000);

    const lines = journalWrite?.data.lines || [];
    const sumDebit = lines.reduce((acc: number, l: any) => acc + l.debit, 0);
    const sumCredit = lines.reduce((acc: number, l: any) => acc + l.credit, 0);
    expect(sumDebit).toBe(11000);
    expect(sumCredit).toBe(11000);
    expect(lines.find((l: any) => l.account_code === '108')?.debit).toBe(11000);
    expect(lines.find((l: any) => l.account_code === '401')?.credit).toBe(10000);
    expect(lines.find((l: any) => l.account_code === '255')?.credit).toBe(1000);
  });

  it('② 미구독 → 원장 1·전표 0', async () => {
    mocks.checkModuleEntitlement.mockResolvedValue({ allowed: false });
    mockTxGet({ order_number: 'ORD-102', status: 'CONFIRMED', branch_id: 'HQ', client_id: 'CLI-99', client: '대한물산', items: [{ item_id: 'ITEM-1', item_name: '상품A', quantity: 5, shipped_qty: 0, price: 2000 }] }, 20);

    const res = await postReq({ salesOrderId: 'SO-1', warehouseId: 'WH-CENTRAL', items: [{ item_id: 'ITEM-1', qty: 5, unit_price: 2000 }] });
    expect(res.status).toBe(200);

    const ledgerWrite = writtenDocs.find((w) => w.ref.collectionName === 'clientReceivables');
    expect(ledgerWrite).toBeDefined();
    expect(ledgerWrite?.data.type).toBe('SALE');
    expect(ledgerWrite?.data.supply_amount).toBe(10000);
    expect(ledgerWrite?.data.vat).toBe(1000);
    expect(ledgerWrite?.data.amount).toBe(11000);

    const journalWrite = writtenDocs.find((w) => w.ref.collectionName === 'JournalEntries');
    expect(journalWrite).toBeUndefined();
  });

  it('③ 부분 출하 4/10 → 4개분 금액만', async () => {
    mocks.checkModuleEntitlement.mockResolvedValue({ allowed: true });
    mockTxGet({ order_number: 'ORD-103', status: 'CONFIRMED', branch_id: 'HQ', client_id: 'CLI-99', client: '대한물산', items: [{ item_id: 'ITEM-1', item_name: '상품A', quantity: 10, shipped_qty: 0, price: 1000 }] }, 20);

    const res = await postReq({ salesOrderId: 'SO-1', warehouseId: 'WH-CENTRAL', lines: [{ item_key: 'ITEM-1', qty: 4 }] });
    expect(res.status).toBe(200);

    const ledgerWrite = writtenDocs.find((w) => w.ref.collectionName === 'clientReceivables');
    expect(ledgerWrite).toBeDefined();
    expect(ledgerWrite?.data.supply_amount).toBe(4000);
    expect(ledgerWrite?.data.vat).toBe(400);
    expect(ledgerWrite?.data.amount).toBe(4400);

    const journalWrite = writtenDocs.find((w) => w.ref.collectionName === 'JournalEntries');
    expect(journalWrite).toBeDefined();
    expect(journalWrite?.data.total_amount).toBe(4400);
    expect(journalWrite?.data.lines.find((l: any) => l.account_code === '108')?.debit).toBe(4400);
    expect(journalWrite?.data.lines.find((l: any) => l.account_code === '401')?.credit).toBe(4000);
    expect(journalWrite?.data.lines.find((l: any) => l.account_code === '255')?.credit).toBe(400);
  });

  it('④ 출하 실패(재고 부족) → 원장·전표 쓰기 0', async () => {
    mocks.checkModuleEntitlement.mockResolvedValue({ allowed: true });
    mockTxGet({ order_number: 'ORD-104', status: 'CONFIRMED', branch_id: 'HQ', client_id: 'CLI-99', client: '대한물산', items: [{ item_id: 'ITEM-1', item_name: '상품A', quantity: 10, shipped_qty: 0, price: 1000 }] }, 2);

    const res = await postReq({ salesOrderId: 'SO-1', warehouseId: 'WH-CENTRAL', items: [{ item_id: 'ITEM-1', qty: 5, unit_price: 1000 }] });
    expect(res.status).toBe(409);
    expect(writtenDocs.find((w) => w.ref.collectionName === 'clientReceivables')).toBeUndefined();
    expect(writtenDocs.find((w) => w.ref.collectionName === 'JournalEntries')).toBeUndefined();
  });
});
