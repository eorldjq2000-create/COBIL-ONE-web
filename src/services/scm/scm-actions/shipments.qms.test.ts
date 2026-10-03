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

describe('fix2 - Inbound Idempotency & Entitlement', () => {
  let mockTx2: any;
  let mockCompanyRef2: any;
  let mockAdminDb2: any;
  let dbStore: Record<string, any>;

  beforeEach(() => {
    dbStore = {};

    mockTx2 = {
      get: vi.fn().mockImplementation(async (ref: any) => {
        const path = ref.path || ref.id || 'doc';
        if (dbStore[path]) {
          return { exists: true, data: () => dbStore[path], id: ref.id || path };
        }
        if (path.includes('InboundOrders')) {
          return { exists: false, data: () => null, id: ref.id || path };
        }
        return {
          exists: true,
          data: () => ({ status: 'APPROVED', quantity: 100, received_qty: 0 }),
          empty: false,
          docs: [{ ref: {}, id: 'MAT-1', data: () => ({ quantity: 100, received_qty: 0 }) }],
        };
      }),
      set: vi.fn().mockImplementation((ref: any, data: any) => {
        const path = ref.path || ref.id || 'doc';
        dbStore[path] = data;
      }),
      update: vi.fn().mockImplementation((ref: any, data: any) => {
        const path = ref.path || ref.id || 'doc';
        dbStore[path] = { ...dbStore[path], ...data };
      }),
    };

    mockCompanyRef2 = {
      collection: vi.fn((col: string) => ({
        doc: vi.fn((docId?: string) => {
          const id = docId || `doc-${col}`;
          const docPath = `${col}/${id}`;
          return {
            id,
            path: docPath,
            collection: vi.fn((subCol: string) => ({
              doc: vi.fn((subId?: string) => ({
                id: subId || 'sub-doc',
                path: `${docPath}/${subCol}/${subId || 'sub-doc'}`,
                get: vi.fn().mockResolvedValue({ exists: true, data: () => ({ quantity: 10 }) }),
              })),
              where: vi.fn().mockReturnThis(),
              limit: vi.fn().mockReturnThis(),
              get: vi.fn().mockResolvedValue({ empty: true, docs: [] }),
            })),
            get: vi.fn().mockImplementation(async () => {
              if (dbStore[docPath]) {
                return { exists: true, data: () => dbStore[docPath], id };
              }
              if (col === 'InboundOrders') {
                return { exists: false, id };
              }
              return { exists: true, data: () => ({ status: 'APPROVED', activeModules: {} }), id };
            }),
          };
        }),
      })),
      get: vi.fn().mockResolvedValue({
        exists: true,
        data: () => ({ status: 'APPROVED', activeModules: {} }),
      }),
    };

    mockAdminDb2 = {
      collection: vi.fn((c: string) => {
        if (c === 'Companies') {
          return {
            doc: vi.fn(() => mockCompanyRef2),
          };
        }
        return mockCompanyRef2.collection(c);
      }),
      runTransaction: vi.fn(async (cb) => cb(mockTx2)),
    };
  });

  const baseContext2 = (payload: any) => ({
    payload,
    companyRef: mockCompanyRef2,
    adminDb: mockAdminDb2,
    uid: 'user-scm',
    company_code: 'COMP-1',
  });

  it('1. 같은 inbound_key로 동시 2요청 시 재고는 1회만 증가하고 두번째 요청은 기존 결과를 반환한다', async () => {
    const payload = {
      order_id: 'PO-1',
      warehouse_id: 'WH-1',
      inbound_key: 'KEY-CONCURRENT-1',
      items: [{ item_id: 'MAT-1', good_qty: 10, defect_qty: 0 }],
    };

    const res1 = await handleInboundCheck(baseContext2(payload) as any);
    expect(res1.status).toBe(200);
    const body1 = await res1.json();
    expect(body1.success).toBe(true);
    expect(body1.idempotent).toBeUndefined();

    const updateCallsFirst = mockTx2.update.mock.calls.length;
    expect(updateCallsFirst).toBeGreaterThan(0);

    const res2 = await handleInboundCheck(baseContext2(payload) as any);
    expect(res2.status).toBe(200);
    const body2 = await res2.json();
    expect(body2.idempotent).toBe(true);
    expect(mockTx2.update.mock.calls.length).toBe(updateCallsFirst);
  });

  it('2. QMS 미구독 회사는 LOT 문서 및 inspection 문서 set이 0회 호출된다', async () => {
    const payload = {
      order_id: 'PO-1',
      warehouse_id: 'WH-1',
      inbound_key: 'KEY-NO-QMS',
      items: [{ item_id: 'MAT-1', good_qty: 10, defect_qty: 0 }],
    };

    const res = await handleInboundCheck(baseContext2(payload) as any);
    expect(res.status).toBe(200);

    const lotOrInspSets = mockTx2.set.mock.calls.filter((call: any[]) => {
      const path = call[0]?.path || call[0]?.id || '';
      return path.includes('InventoryLots') || path.includes('qms_inspection_results');
    });
    expect(lotOrInspSets.length).toBe(0);
  });

  it('3. QMS 구독 조회 시 Firestore 읽기 실패 시 planQmsInbound를 목으로 바꾸지 않고 503을 반환한다', async () => {
    mockCompanyRef2.get = vi.fn().mockRejectedValue(new Error('Firestore read timeout from DB engine'));

    const payload = {
      order_id: 'PO-1',
      warehouse_id: 'WH-1',
      inbound_key: 'KEY-503-ERR',
      items: [{ item_id: 'MAT-1', good_qty: 10, defect_qty: 0 }],
    };

    const res = await handleInboundCheck(baseContext2(payload) as any);
    expect(res.status).toBe(503);
    const body = await res.json();
    expect(body.error).toContain('503 Service Unavailable');
    expect(mockAdminDb2.runTransaction).not.toHaveBeenCalled();
  });
});
