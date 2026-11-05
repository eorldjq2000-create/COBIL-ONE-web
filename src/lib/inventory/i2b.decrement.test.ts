import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { POST as shipmentsPost } from '@/app/api/logistics/shipments/route';
import { executeProductionComplete } from '@/app/api/production/complete/executeProductionComplete';
import { POST as branchTransferPost } from '@/app/api/warehouse/branch-transfer/route';
import { POST as barcodePost } from '@/app/api/warehouse/barcode/route';
import { POST as transactionsPost } from '@/app/api/inventory/transactions/route';
import { POST as stockAdjustPost } from '@/app/api/inventory/stock-adjust/route';
import { updateInventoryItem } from '@/services/inventory/itemUpdate';
import { handleCreatePostReceiptReturn } from '@/services/scm/scm-actions/quality';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(), getAdminDb: vi.fn(), generateDocNumber: vi.fn().mockResolvedValue('DOC-1'),
  checkModuleEntitlement: vi.fn().mockResolvedValue({ allowed: true }),
  checkFeatureAccess: vi.fn().mockResolvedValue({ allowed: true }), assertMonthOpen: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: mocks.getAdminDb, getAdminAuth: vi.fn(), initAdmin: vi.fn() }));
vi.mock('@/lib/firebaseAdmin', () => ({ get db() { return mocks.getAdminDb(); }, get adminDb() { return mocks.getAdminDb(); } }));
vi.mock('@/lib/finance/accountingGuard', () => ({ assertMonthOpen: mocks.assertMonthOpen }));
vi.mock('@/lib/finance/monthLock', () => ({ assertMonthOpen: mocks.assertMonthOpen, AccountingMonthLockedError: class extends Error {} }));
vi.mock('@/lib/counters/docCounters', () => ({ generateDocNumber: mocks.generateDocNumber }));
vi.mock('@/lib/moduleEntitlement', () => ({ checkModuleEntitlement: mocks.checkModuleEntitlement }));
vi.mock('@/lib/subscription/featureGuard', () => ({ checkFeatureAccess: mocks.checkFeatureAccess }));
vi.mock('@/utils/permissions', () => ({ checkWritePermission: vi.fn().mockResolvedValue(true) }));
vi.mock('@/utils/permissions/serverPermissions', () => ({
  checkViewPermission: vi.fn().mockResolvedValue(true), checkWritePermission: vi.fn().mockResolvedValue(true),
}));
vi.mock('@/lib/audit/wormLogger', () => ({ logWORMEvent: vi.fn().mockResolvedValue({}) }));
vi.mock('@/lib/finance/postingMode', () => ({ getPostingMode: vi.fn().mockResolvedValue('REALTIME'), resolveEntryStatus: vi.fn().mockReturnValue('POSTED') }));
vi.mock('@/services/scm/scm-actions/qualityHelpers', () => ({
  getPoPrice: vi.fn().mockReturnValue({ unitPrice: 100, itemName: '자재1' }), recordReturnJournal: vi.fn(),
  stripUndefined: vi.fn((x: any) => x), checkReturnJournalCap: vi.fn().mockResolvedValue({ allowed: true }),
}));
vi.mock('@/lib/finance/supplierLedger', () => ({ buildReturnPayable: vi.fn().mockReturnValue({}) }));

const postReq = (url: string, body: any, headers?: any) =>
  new NextRequest(url, { method: 'POST', headers, body: JSON.stringify(body) });

describe('QMS I2b - 8 inventory reduction paths assertAvailable tests', () => {
  let mockTx: any;
  let mockCompanyRef: any;
  let writeCalls: number;
  const mockItem = { id: 'it-1', item_name: '자재1', sku_code: 'SKU-1', quantity: 10, qc_hold_qty: 4, safety_stock: 5 };

  beforeEach(() => {
    vi.clearAllMocks();
    writeCalls = 0;
    mockTx = { get: vi.fn(), set: vi.fn(() => writeCalls++), update: vi.fn(() => writeCalls++), create: vi.fn(() => writeCalls++) };
    const makeDoc = (id = 'doc-1') => ({
      id, ref: { id }, collection: vi.fn(() => makeColl()),
      get: vi.fn(async () => ({ exists: true, id, data: () => ({ ...mockItem, is_deleted: false }) })),
    });
    const makeColl = () => ({
      doc: vi.fn((id?: string) => makeDoc(id || 'doc-1')), where: vi.fn().mockReturnThis(), limit: vi.fn().mockReturnThis(),
      get: vi.fn(async () => ({ empty: false, docs: [{ exists: true, id: 'it-1', ref: { id: 'it-1' }, data: () => ({ ...mockItem }) }] })),
    });
    mockCompanyRef = { doc: vi.fn((id?: string) => makeDoc(id)), collection: vi.fn(() => makeColl()) };
    mocks.getAdminDb.mockReturnValue({
      collection: vi.fn(() => mockCompanyRef), runTransaction: vi.fn(async (cb: (tx: any) => Promise<unknown>) => cb(mockTx)),
    });
    mocks.verifyUser.mockResolvedValue({ status: 200, uid: 'u1', userData: { company_code: 'C1', role: 'admin', uid: 'u1', user_name: '관리자' } });
  });

  it('1. shipments: req 7 -> 409 & 0 writes, req 6 -> 200 & writes', async () => {
    const makeSnap = () => ({
      exists: true, id: 'SO-1',
      data: () => ({ company_code: 'C1', warehouse_id: 'wh-1', items: [{ docId: 'it-1', item_id: 'it-1', quantity: 10, shipped_qty: 0 }] }),
    });
    const headers7 = { 'idempotency-key': '00000000-0000-4000-8000-000000000001' };
    mockTx.get.mockImplementation(async (ref: any) => {
      if (typeof ref?.where === 'function') return { empty: true, docs: [] };
      const id = String(ref?.id || '');
      if (id.startsWith('SHP_')) return { exists: false };
      if (id === 'SO-1') return makeSnap();
      return { exists: true, id: 'it-1', ref: { id: 'it-1' }, data: () => ({ ...mockItem }) };
    });
    const body7 = { salesOrderId: 'SO-1', warehouseId: 'wh-1', lines: [{ item_key: 'it-1', qty: 7 }] };
    const res7 = await shipmentsPost(postReq('http://localhost/api/logistics/shipments', body7, headers7));
    expect(res7.status).toBe(409); expect(writeCalls).toBe(0);

    const headers6 = { 'idempotency-key': '00000000-0000-4000-8000-000000000002' };
    const body6 = { salesOrderId: 'SO-1', warehouseId: 'wh-1', lines: [{ item_key: 'it-1', qty: 6 }] };
    const res6 = await shipmentsPost(postReq('http://localhost/api/logistics/shipments', body6, headers6));
    expect(res6.status).toBe(200); expect(writeCalls).toBeGreaterThan(0);
  });

  it('2. production/complete: req 7 -> 409 & 0 writes, req 6 -> success & writes', async () => {
    const makeParams = (reqQty: number) => ({
      db: mocks.getAdminDb(), targetCompanyCode: 'C1', orderId: 'ord-1', idempotencyKey: `IDEMP-${reqQty}`, whId: 'wh-1', verifiedUid: 'u1',
      orderData: {
        product_code: 'PRD-1', sku_code: 'PRD-1', product_name: '완제품', warehouse_id: 'wh-1',
        required_materials: [{ name: '자재1', required_qty: reqQty }],
      } as any,
    });
    mockTx.get.mockImplementation(async (ref: any) => {
      const id = String(ref?.id || '');
      if (id === 'ord-1') return {
        exists: true, data: () => ({ status: 'IN_PROGRESS', quantity: 1, product_name: '완제품', required_materials: [{ name: '자재1', required_qty: 7 }] }),
      };
      if (id.startsWith('IDEMP')) return { exists: false };
      return { exists: true, id: 'it-1', docs: [{ id: 'it-1', data: () => ({ ...mockItem }) }], data: () => ({ ...mockItem }) };
    });
    await expect(executeProductionComplete(makeParams(7))).rejects.toThrow();
    expect(writeCalls).toBe(0);

    mockTx.get.mockImplementation(async (ref: any) => {
      const id = String(ref?.id || '');
      if (id === 'ord-1') return {
        exists: true, data: () => ({ status: 'IN_PROGRESS', quantity: 1, product_name: '완제품', required_materials: [{ name: '자재1', required_qty: 6 }] }),
      };
      if (id.startsWith('IDEMP')) return { exists: false };
      return { exists: true, id: 'it-1', docs: [{ id: 'it-1', data: () => ({ ...mockItem }) }], data: () => ({ ...mockItem }) };
    });
    await executeProductionComplete(makeParams(6));
    expect(writeCalls).toBeGreaterThan(0);
  });

  it('3. branch-transfer: req 7 -> 409 & 0 writes, req 6 -> 200 & writes', async () => {
    mockTx.get.mockImplementation(async (ref: any) => ref?.where
      ? { empty: false, docs: [{ id: 'dest-it', ref: { id: 'dest-it' }, data: () => ({ quantity: 0 }) }] }
      : { exists: true, id: 'it-1', ref: { id: 'it-1' }, data: () => ({ ...mockItem }) });
    const b7 = { fromListId: 'wh-1', toListId: 'wh-2', itemId: 'it-1', amount: 7, sku_code: 'SKU-1' };
    const r7 = await branchTransferPost(postReq('http://localhost/api/warehouse/branch-transfer', b7));
    expect(r7.status).toBe(409); expect(writeCalls).toBe(0);

    const b6 = { fromListId: 'wh-1', toListId: 'wh-2', itemId: 'it-1', amount: 6, sku_code: 'SKU-1' };
    const r6 = await branchTransferPost(postReq('http://localhost/api/warehouse/branch-transfer', b6));
    expect(r6.status).toBe(200); expect(writeCalls).toBeGreaterThan(0);
  });

  it('4. barcode: req 7 -> 409 & 0 writes, req 6 -> 200 & writes', async () => {
    mockTx.get.mockImplementation(async (ref: any) => {
      if (ref?.where || ref?.limit || ref?.empty !== undefined || ref?.docs !== undefined) {
        return { empty: true, size: 0, docs: [] };
      }
      return { exists: true, id: 'it-1', ref: { id: 'it-1' }, data: () => ({ ...mockItem }) };
    });
    const b7 = { listId: 'wh-1', scannedItem: { id: 'it-1', item_name: '자재1' }, qty: 7, actionType: 'subtract' };
    const r7 = await barcodePost(postReq('http://localhost/api/warehouse/barcode', b7));
    expect(r7.status).toBe(409); expect(writeCalls).toBe(0);

    const b6 = { listId: 'wh-1', scannedItem: { id: 'it-1', item_name: '자재1' }, qty: 6, actionType: 'subtract' };
    const r6 = await barcodePost(postReq('http://localhost/api/warehouse/barcode', b6));
    expect(r6.status).toBe(200); expect(writeCalls).toBeGreaterThan(0);
  });

  it('5. transactions: req 7 -> 409 & 0 writes, req 6 -> 200 & writes', async () => {
    mockTx.get.mockImplementation(async (ref: any) => {
      const id = String(ref?.id || '');
      if (id.startsWith('IDEMP')) return { exists: false };
      return { exists: true, id: 'it-1', ref: { id: 'it-1' }, data: () => ({ ...mockItem }) };
    });
    const item = { item_id: 'it-1', item_name: '자재1' };
    const b7 = { company_code: 'C1', listId: 'wh-1', item, type: 'OUT', qty: 7, idempotencyKey: 'IDEMP-1' };
    const r7 = await transactionsPost(postReq('http://localhost/api/inventory/transactions', b7));
    expect(r7.status).toBe(409); expect(writeCalls).toBe(0);

    const b6 = { company_code: 'C1', listId: 'wh-1', item, type: 'OUT', qty: 6, idempotencyKey: 'IDEMP-2' };
    const r6 = await transactionsPost(postReq('http://localhost/api/inventory/transactions', b6));
    expect(r6.status).toBe(200); expect(writeCalls).toBeGreaterThan(0);
  });

  it('6. stock-adjust: req 7 -> 409 & 0 writes, req 6 -> 200 & writes', async () => {
    mockTx.get.mockImplementation(async () => ({
      exists: true, empty: false, docs: [{ ref: { id: 'it-1' }, data: () => ({ ...mockItem }) }], ref: { id: 'it-1' }, data: () => ({ ...mockItem }),
    }));
    const r7 = await stockAdjustPost(postReq('http://localhost/api/inventory/stock-adjust', { listId: 'wh-1', materialCode: 'SKU-1', type: 'OUT', qty: 7 }));
    expect(r7.status).toBe(409); expect(writeCalls).toBe(0);

    const r6 = await stockAdjustPost(postReq('http://localhost/api/inventory/stock-adjust', { listId: 'wh-1', materialCode: 'SKU-1', type: 'OUT', qty: 6 }));
    expect(r6.status).toBe(200); expect(writeCalls).toBeGreaterThan(0);
  });

  it('7. itemUpdate: qty 3 (below hold 4) -> 409 & 0 writes, qty 6 (>= hold 4) -> success & writes', async () => {
    mockTx.get.mockImplementation(async () => ({ exists: true, id: 'it-1', ref: { id: 'it-1' }, data: () => ({ ...mockItem }) }));
    await expect(updateInventoryItem({
      adminDb: mocks.getAdminDb(), company_code: 'C1', listId: 'wh-1', itemId: 'it-1', updateData: { quantity: 3 }, uid: 'u1', userName: '관리자',
    })).rejects.toThrow();
    expect(writeCalls).toBe(0);

    await updateInventoryItem({
      adminDb: mocks.getAdminDb(), company_code: 'C1', listId: 'wh-1', itemId: 'it-1', updateData: { quantity: 6 }, uid: 'u1', userName: '관리자',
    });
    expect(writeCalls).toBeGreaterThan(0);
  });

  it('8. scm quality return: req 7 -> 409 & 0 writes, req 6 -> 200 & writes', async () => {
    mockTx.get.mockImplementation(async () => ({ exists: true, id: 'it-1', ref: { id: 'it-1' }, data: () => ({ ...mockItem, is_deleted: false }) }));
    const makeCtx = (qty: number) => ({
      payload: { item_id: 'it-1', warehouse_id: 'wh-1', qty }, companyRef: mockCompanyRef, adminDb: mocks.getAdminDb(), uid: 'u1', company_code: 'C1',
    });
    const res7 = await handleCreatePostReceiptReturn(makeCtx(7) as any);
    expect(res7.status).toBe(409); expect(writeCalls).toBe(0);

    const res6 = await handleCreatePostReceiptReturn(makeCtx(6) as any);
    expect(res6.status).toBe(200); expect(writeCalls).toBeGreaterThan(0);
  });
});
