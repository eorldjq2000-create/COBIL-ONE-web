import { beforeEach, describe, expect, it, vi } from 'vitest';
import { executeShipment } from './executeShipment';
import { toKstDateString } from '@/lib/kst';

vi.mock('firebase-admin/firestore', () => ({
  FieldValue: {
    serverTimestamp: () => 'SENTINEL_TS',
    increment: (n: number) => ({ increment: n }),
  },
}));

interface WriteOp {
  op: 'update' | 'set';
  path: string;
  data: Record<string, unknown>;
}

describe('executeShipment — nowMs timestamp unification', () => {
  let writes: WriteOp[] = [];

  const mockTx = {
    get: vi.fn(),
    set: vi.fn((ref: { path: string }, data: any) => { writes.push({ op: 'set', path: ref.path, data }); }),
    update: vi.fn((ref: { path: string }, data: any) => { writes.push({ op: 'update', path: ref.path, data }); }),
    delete: vi.fn(),
  };

  const makeDocRef = (path: string, id: string) => ({
    id,
    path,
    collection: (sub: string) => makeColRef(`${path}/${sub}`),
  });
  const makeColRef = (path: string) => ({
    path,
    doc: (id = 'mock-id') => makeDocRef(`${path}/${id}`, id),
    where: () => ({ limit: () => ({ path, empty: true, size: 0, docs: [] }) }),
    limit: () => ({ path, empty: true, size: 0, docs: [] }),
  });
  const mockDb = {
    runTransaction: vi.fn(async (cb: (tx: any) => Promise<any>) => cb(mockTx)),
    collection: (name: string) => makeColRef(name),
  };

  const soRef = makeDocRef('Companies/COMP-A/SalesOrders/SO-1', 'SO-1');
  const soItemRef = makeDocRef('Companies/COMP-A/SalesOrders/SO-1/Items/SOI-1', 'SOI-1');
  const shRef = makeDocRef('Companies/COMP-A/Shipments/SH-1', 'SH-1');
  const whItem1Ref = makeDocRef('Companies/COMP-A/Lists/WH-1/Items/ITEM-1', 'ITEM-1');

  beforeEach(() => {
    vi.clearAllMocks();
    writes = [];
  });

  it('nowMs = 2026-10-31T15:30Z (KST 2026-11-01 00:30) 전달 시 shipped_at 및 KST 날짜가 11월 1일로 기록된다', async () => {
    const nowMs = Date.parse('2026-10-31T15:30:00.000Z');

    mockTx.get.mockImplementation(async (ref: any) => {
      if (ref === shRef) return { exists: false };
      if (ref === soRef) {
        return {
          exists: true,
          data: () => ({ order_number: 'SO-101', status: 'WAITING_SHIPMENT', branch_id: 'HQ' }),
        };
      }
      if (ref.path === 'Companies/COMP-A/SalesOrders/SO-1/Items') {
        return {
          empty: false,
          docs: [
            {
              id: 'SOI-1',
              ref: soItemRef,
              data: () => ({ item_id: 'ITEM-1', item_name: '부품1', quantity: 2, shipped_qty: 0, price: 1000 }),
            },
          ],
        };
      }
      if (ref.path === whItem1Ref.path) {
        return {
          exists: true,
          id: 'ITEM-1',
          ref: whItem1Ref,
          data: () => ({ item_name: '부품1', quantity: 10, safety_stock: 0 }),
        };
      }
      return { exists: false, empty: true, size: 0, docs: [] };
    });

    const result = await executeShipment(mockDb, {
      company_code: 'COMP-A',
      salesOrderId: 'SO-1',
      warehouseId: 'WH-1',
      requestHash: 'hash-nowms-1',
      shipmentRef: shRef,
      salesOrderRef: soRef,
      shipmentNo: 'SH-001',
      uid: 'user-1',
      userRole: 'master',
      userBranch: 'HQ',
      userName: '관리자',
      nowMs,
    } as any);

    expect(result.shipmentId).toBe('SH-1');

    // 출하 문서 쓰기 검증
    const shipWrite = writes.find((w) => w.path === 'Companies/COMP-A/Shipments/SH-1');
    expect(shipWrite).toBeDefined();
    expect(shipWrite?.op).toBe('set');

    const shippedAt = shipWrite?.data.shipped_at as Date;
    expect(shippedAt).toBeInstanceOf(Date);
    expect(shippedAt.getTime()).toBe(nowMs);
    expect(toKstDateString(shippedAt)).toBe('2026-11-01');

    // 수주 문서 업데이트 검증
    const soWrite = writes.find((w) => w.path === 'Companies/COMP-A/SalesOrders/SO-1');
    expect(soWrite).toBeDefined();
    const soShippedAt = soWrite?.data.shipped_at as Date;
    expect(soShippedAt).toBeInstanceOf(Date);
    expect(soShippedAt.getTime()).toBe(nowMs);
    expect(toKstDateString(soShippedAt)).toBe('2026-11-01');
  });
});
