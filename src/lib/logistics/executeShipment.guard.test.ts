import { beforeEach, describe, expect, it, vi } from 'vitest';
import { executeShipment } from './executeShipment';

describe('executeShipment unapproved guard', () => {
  let hasWritten = false;
  let writesCount = 0;

  const mockTransaction = {
    get: vi.fn(),
    set: vi.fn(() => { hasWritten = true; writesCount++; }),
    update: vi.fn(() => { hasWritten = true; writesCount++; }),
    delete: vi.fn(() => { hasWritten = true; writesCount++; }),
  };

  const makeDoc = (id = 'mock-doc'): any => ({
    id,
    ref: { id },
    collection: vi.fn(() => makeCollection()),
    get: vi.fn(async () => ({ exists: true, id, data: () => ({}) })),
  });
  const makeCollection = (): any => ({
    doc: vi.fn((id?: string) => makeDoc(id || 'mock-doc')),
    where: vi.fn(() => ({ limit: vi.fn(() => ({ get: vi.fn(async () => ({ empty: true, docs: [] })) })) })),
    limit: vi.fn((_n?: number) => ({ empty: true, size: 0, docs: [], get: vi.fn(async () => ({ empty: true, size: 0, docs: [] })) })),
  });

  const mockDb = {
    runTransaction: vi.fn(async (cb: (tx: any) => Promise<any>) => cb(mockTransaction)),
    collection: vi.fn(() => makeCollection()),
  };

  const salesOrderRef = { id: 'SO-GUARD-1', collection: vi.fn(() => ({ empty: true, docs: [] })) };
  const shipmentRef = { id: 'SH-GUARD-1' };
  const whItemRef = { id: 'ITEM-1', path: 'Companies/COMP-A/Lists/WH-1/Items/ITEM-1', collection: vi.fn(() => makeCollection()) };

  beforeEach(() => {
    vi.clearAllMocks();
    hasWritten = false;
    writesCount = 0;
  });

  it('수주 상태가 PENDING이면 409(ORDER_NOT_APPROVED) 에러 및 쓰기 0', async () => {
    mockTransaction.get.mockImplementation(async (ref: any) => {
      if (ref === salesOrderRef) {
        return {
          exists: true,
          data: () => ({
            status: 'PENDING',
            branch_id: 'HQ',
            items: [{ item_id: 'ITEM-1', quantity: 5, price: 1000 }],
          }),
        };
      }
      return { exists: false, empty: true, docs: [] };
    });

    let err: any = null;
    try {
      await executeShipment(mockDb, {
        company_code: 'COMP-A',
        salesOrderId: 'SO-GUARD-1',
        warehouseId: 'WH-1',
        requestHash: 'hash-pending',
        shipmentRef,
        salesOrderRef,
        shipmentNo: 'SH-001',
        uid: 'user-1',
        userRole: 'master',
        userBranch: 'HQ',
      });
    } catch (e: any) {
      err = e;
    }

    expect(err).toBeTruthy();
    expect(err.status).toBe(409);
    expect(err.code).toBe('ORDER_NOT_APPROVED');
    expect(err.message).toBe('승인되지 않은 수주는 출하할 수 없습니다.');
    expect(hasWritten).toBe(false);
    expect(writesCount).toBe(0);
  });

  it('수주 상태가 PENDING_PRICE_APPROVAL이면 409(ORDER_NOT_APPROVED) 에러 및 쓰기 0', async () => {
    mockTransaction.get.mockImplementation(async (ref: any) => {
      if (ref === salesOrderRef) {
        return {
          exists: true,
          data: () => ({
            status: 'PENDING_PRICE_APPROVAL',
            branch_id: 'HQ',
            items: [{ item_id: 'ITEM-1', quantity: 5, price: 1000 }],
          }),
        };
      }
      return { exists: false, empty: true, docs: [] };
    });

    let err: any = null;
    try {
      await executeShipment(mockDb, {
        company_code: 'COMP-A',
        salesOrderId: 'SO-GUARD-1',
        warehouseId: 'WH-1',
        requestHash: 'hash-price-pending',
        shipmentRef,
        salesOrderRef,
        shipmentNo: 'SH-002',
        uid: 'user-1',
        userRole: 'master',
        userBranch: 'HQ',
      });
    } catch (e: any) {
      err = e;
    }

    expect(err).toBeTruthy();
    expect(err.status).toBe(409);
    expect(err.code).toBe('ORDER_NOT_APPROVED');
    expect(hasWritten).toBe(false);
    expect(writesCount).toBe(0);
  });

  it('수주 상태가 WAITING_PURCHASE이고 재고가 충분하면 성공', async () => {
    mockTransaction.get.mockImplementation(async (ref: any) => {
      if (ref === salesOrderRef) {
        return {
          exists: true,
          data: () => ({
            order_number: 'SO-WAIT-1',
            status: 'WAITING_PURCHASE',
            branch_id: 'HQ',
            items: [{ item_id: 'ITEM-1', quantity: 5, shipped_qty: 0, price: 1000 }],
          }),
        };
      }
      if ((ref.id === undefined && typeof ref.empty !== 'undefined') || ref?.empty !== undefined || ref?.path?.includes('Serials')) {
        return { empty: true, size: 0, docs: [] };
      }
      return {
        exists: true,
        id: 'ITEM-1',
        ref: whItemRef,
        data: () => ({ quantity: 20, item_name: '상품-1' }),
      };
    });

    const result = await executeShipment(mockDb, {
      company_code: 'COMP-A',
      salesOrderId: 'SO-GUARD-1',
      warehouseId: 'WH-1',
      requestHash: 'hash-waiting-purchase',
      shipmentRef,
      salesOrderRef,
      shipmentNo: 'SH-003',
      uid: 'user-1',
      userRole: 'master',
      userBranch: 'HQ',
    });

    expect(result.shipmentId).toBe('SH-GUARD-1');
    expect(result.shipmentNo).toBe('SH-003');
    expect(hasWritten).toBe(true);
    expect(writesCount).toBeGreaterThan(0);
  });
});
