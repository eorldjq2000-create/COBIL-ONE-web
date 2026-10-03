import { beforeEach, describe, expect, it, vi } from 'vitest';
import { handleInboundCheck } from './shipments';
import * as inboundQuality from '@/lib/qms/inboundQuality';

vi.mock('@/lib/firebase-admin', () => ({
  getAdminDb: vi.fn(),
  getAdminApp: vi.fn(),
}));
vi.mock('@/lib/moduleEntitlement', () => ({
  checkModuleEntitlement: vi.fn().mockResolvedValue({ allowed: true }),
}));
vi.mock('@/lib/finance/postingMode', () => ({
  getPostingMode: vi.fn().mockResolvedValue('AUTO'),
  resolveEntryStatus: vi.fn().mockReturnValue('POSTED'),
}));
vi.mock('@/lib/finance/monthLock', () => ({
  assertMonthOpen: vi.fn().mockResolvedValue(true),
  AccountingMonthLockedError: class extends Error {},
}));
vi.mock('./purchaseJournal', () => ({
  preparePurchaseJournal: vi.fn().mockReturnValue({ skipped: 'NO_UNIT_PRICE', missing: [] }),
  recordPurchaseJournal: vi.fn(),
}));

describe('SCM Inbound Quality & Idempotency Integration', () => {
  let mockTx: any;
  let mockCompanyRef: any;
  let mockAdminDb: any;
  let mockInboundSnap: any;

  beforeEach(() => {
    vi.clearAllMocks();
    mockTx = {
      get: vi.fn(),
      set: vi.fn(),
      update: vi.fn(),
    };
    mockInboundSnap = { exists: false, id: 'IB-1' };
    mockCompanyRef = {
      collection: vi.fn((col: string) => ({
        doc: vi.fn((docId?: string) => ({
          id: docId || `doc-${col}`,
          collection: vi.fn(() => ({
            doc: vi.fn((subId?: string) => ({
              id: subId || 'sub-doc',
              get: vi.fn().mockResolvedValue({ exists: true, data: () => ({ quantity: 10 }) }),
            })),
            where: vi.fn().mockReturnThis(),
            limit: vi.fn().mockReturnThis(),
            get: vi.fn().mockResolvedValue({ empty: true, docs: [] }),
          })),
          get: vi.fn().mockImplementation(async () => {
            if (col === 'InboundOrders') return mockInboundSnap;
            return { exists: true, data: () => ({ status: 'APPROVED' }) };
          }),
        })),
      })),
    };
    mockAdminDb = {
      runTransaction: vi.fn(async (cb) => cb(mockTx)),
    };
  });

  const baseContext = (payload: any) => ({
    payload,
    companyRef: mockCompanyRef,
    adminDb: mockAdminDb,
    uid: 'user-scm',
    company_code: 'COMP-1',
  });

  it('returns existing record idempotently when inbound_key exists in InboundOrders', async () => {
    mockInboundSnap = { exists: true, id: 'IB_KEY-100' };

    const context = baseContext({
      order_id: 'PO-1',
      warehouse_id: 'WH-1',
      inbound_key: 'KEY-100',
      items: [{ item_id: 'MAT-1', good_qty: 10, defect_qty: 0 }],
    });

    const res = await handleInboundCheck(context as any);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.idempotent).toBe(true);
    expect(body.inboundId).toBe('IB_KEY-100');
    expect(mockAdminDb.runTransaction).not.toHaveBeenCalled();
  });

  it('fails closed with 503 and zero writes when QMS plan check fails', async () => {
    vi.spyOn(inboundQuality, 'planQmsInbound').mockRejectedValueOnce(
      Object.assign(new Error('QMS 서비스 일시 중단'), { status: 503 })
    );

    const context = baseContext({
      order_id: 'PO-1',
      warehouse_id: 'WH-1',
      items: [{ item_id: 'MAT-1', good_qty: 10, defect_qty: 0 }],
    });

    const res = await handleInboundCheck(context as any);
    expect(res.status).toBe(503);
    const body = await res.json();
    expect(body.error).toContain('QMS 서비스 일시 중단');
    expect(mockAdminDb.runTransaction).not.toHaveBeenCalled();
  });

  it('aborts with 409 MULTIPLE_ACTIVE_SPECS when multiple active specs exist', async () => {
    vi.spyOn(inboundQuality, 'planQmsInbound').mockResolvedValueOnce({
      qmsSubscribed: true,
      itemSpecs: {},
    });
    vi.spyOn(inboundQuality, 'verifyQmsInboundInTx').mockRejectedValueOnce(
      Object.assign(new Error('복수의 활성 검사 기준서 충돌'), {
        status: 409,
        code: 'MULTIPLE_ACTIVE_SPECS',
      })
    );

    mockTx.get.mockImplementation(async (ref: any) => {
      return {
        exists: true,
        empty: false,
        data: () => ({ status: 'APPROVED', quantity: 100, received_qty: 0 }),
        docs: [{ ref: {}, id: 'MAT-1', data: () => ({ quantity: 100, received_qty: 0 }) }],
      };
    });

    const context = baseContext({
      order_id: 'PO-1',
      warehouse_id: 'WH-1',
      items: [{ item_id: 'MAT-1', good_qty: 10, defect_qty: 0 }],
    });

    const res = await handleInboundCheck(context as any);
    expect(res.status).toBe(409);
    const body = await res.json();
    expect(body.code).toBe('MULTIPLE_ACTIVE_SPECS');
  });

  it('creates PENDING_INSPECTION lots and pending inspection docs when spec is active', async () => {
    const mockSpec = {
      id: 'SPEC-MAT1',
      item_key: 'MAT-1',
      active: true,
      aql_level: 'II',
      aql_value: 2.5,
    };
    vi.spyOn(inboundQuality, 'planQmsInbound').mockResolvedValueOnce({
      qmsSubscribed: true,
      itemSpecs: { 'MAT-1': { specId: 'SPEC-MAT1', version: 1 } },
    });
    vi.spyOn(inboundQuality, 'verifyQmsInboundInTx').mockResolvedValueOnce();

    mockTx.get.mockImplementation(async () => {
      return {
        exists: true,
        empty: false,
        data: () => ({ status: 'APPROVED', quantity: 100, received_qty: 0 }),
        docs: [{ ref: {}, id: 'MAT-1', data: () => ({ quantity: 100, received_qty: 0 }) }],
      };
    });

    const context = baseContext({
      order_id: 'PO-1',
      warehouse_id: 'WH-1',
      items: [{ item_id: 'MAT-1', good_qty: 10, defect_qty: 0 }],
    });

    const res = await handleInboundCheck(context as any);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.qms_pending).toBe(1);
    expect(mockTx.set).toHaveBeenCalled();
  });
});
