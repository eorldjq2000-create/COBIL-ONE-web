import { describe, it, expect, vi, beforeEach } from 'vitest';
import { FieldValue, Timestamp } from 'firebase-admin/firestore';
import { validateAndApplyShipmentSerialsInTx, ShipmentSerialError } from './shipmentSerials';

function countFieldValuesInArrays(node: any, inArray = false): number {
  if (!node || typeof node !== 'object') return 0;
  let count = 0;
  if (inArray && (node instanceof FieldValue || node.constructor?.name?.includes('Transform'))) {
    count++;
  }
  if (Array.isArray(node)) {
    for (const item of node) count += countFieldValuesInArrays(item, true);
  } else if (node.constructor?.name?.includes('ArrayUnion') || node.constructor?.name?.includes('ArrayRemove')) {
    const elements = (node as any).elements || (node as any)._elements || [];
    for (const item of elements) count += countFieldValuesInArrays(item, true);
  } else {
    for (const val of Object.values(node)) count += countFieldValuesInArrays(val, inArray);
  }
  return count;
}

describe('validateAndApplyShipmentSerialsInTx', () => {
  let mockDb: any;
  let mockTx: any;
  const store = new Map<string, any>();

  beforeEach(() => {
    store.clear();
    mockTx = {
      get: vi.fn(async (ref: any) => {
        const data = store.get(ref.path);
        return { exists: Boolean(data), data: () => data };
      }),
      set: vi.fn((ref: any, data: any) => {
        store.set(ref.path, data);
      }),
      update: vi.fn((ref: any, data: any) => {
        const cur = store.get(ref.path) || {};
        store.set(ref.path, { ...cur, ...data });
      }),
    };

    mockDb = {
      collection: vi.fn((c1: string) => ({
        doc: vi.fn((d1: string) => ({
          collection: vi.fn((c2: string) => ({
            doc: vi.fn((d2: string) => ({
              path: `${c1}/${d1}/${c2}/${d2}`,
              collection: vi.fn((c3: string) => ({
                doc: vi.fn((d3: string) => ({
                  path: `${c1}/${d1}/${c2}/${d2}/${c3}/${d3}`,
                  collection: vi.fn((c4: string) => ({
                    doc: vi.fn((d4: string) => ({ path: `${c1}/${d1}/${c2}/${d2}/${c3}/${d3}/${c4}/${d4}` })),
                  })),
                })),
              })),
            })),
          })),
        })),
      })),
    };
  });

  it('시리얼 관리 품목이 아닌 경우 시리얼 없이도 통과한다', async () => {
    store.set('Companies/COMP_A/Lists/WH_1/Items/ITEM_NORMAL', {
      item_name: '일반 자재',
      serial_tracking: false,
    });

    await expect(
      validateAndApplyShipmentSerialsInTx(
        mockTx, mockDb, 'COMP_A', 'WH_1',
        [{ itemId: 'ITEM_NORMAL', qty: 2 }],
        { shipmentId: 'SHP_1', shipmentNo: 'SH-001', uid: 'user1' }
      )
    ).resolves.toBeUndefined();
  });

  it('시리얼 관리 품목에 시리얼이 없으면 409 SERIALS_REQUIRED 에러를 던진다', async () => {
    store.set('Companies/COMP_A/Lists/WH_1/Items/ITEM_SERIAL', {
      item_name: '공기청정기',
      serial_tracking: true,
    });

    await expect(
      validateAndApplyShipmentSerialsInTx(
        mockTx, mockDb, 'COMP_A', 'WH_1',
        [{ itemId: 'ITEM_SERIAL', qty: 2 }],
        { shipmentId: 'SHP_1', shipmentNo: 'SH-001', uid: 'user1' }
      )
    ).rejects.toThrowError(ShipmentSerialError);

    try {
      await validateAndApplyShipmentSerialsInTx(
        mockTx, mockDb, 'COMP_A', 'WH_1',
        [{ itemId: 'ITEM_SERIAL', qty: 2 }],
        { shipmentId: 'SHP_1', shipmentNo: 'SH-001', uid: 'user1' }
      );
    } catch (err: any) {
      expect(err.code).toBe('SERIALS_REQUIRED');
      expect(err.status).toBe(409);
    }
  });

  it('시리얼 개수 불일치 시 409 SERIALS_REQUIRED 에러를 던진다', async () => {
    store.set('Companies/COMP_A/Lists/WH_1/Items/ITEM_SERIAL', {
      item_name: '공기청정기',
      serial_tracking: true,
    });

    try {
      await validateAndApplyShipmentSerialsInTx(
        mockTx, mockDb, 'COMP_A', 'WH_1',
        [{ itemId: 'ITEM_SERIAL', qty: 2, serials: ['SN-01'] }],
        { shipmentId: 'SHP_1', shipmentNo: 'SH-001', uid: 'user1' }
      );
    } catch (err: any) {
      expect(err.code).toBe('SERIALS_REQUIRED');
    }
  });

  it('재고에 없거나 IN 상태가 아닌 시리얼 출하 시 409 SERIAL_NOT_IN_STOCK 을 던진다', async () => {
    store.set('Companies/COMP_A/Lists/WH_1/Items/ITEM_SERIAL', {
      item_name: '공기청정기',
      serial_tracking: true,
    });

    try {
      await validateAndApplyShipmentSerialsInTx(
        mockTx, mockDb, 'COMP_A', 'WH_1',
        [{ itemId: 'ITEM_SERIAL', qty: 1, serials: ['SN-NOT-FOUND'] }],
        { shipmentId: 'SHP_1', shipmentNo: 'SH-001', uid: 'user1' }
      );
    } catch (err: any) {
      expect(err.code).toBe('SERIAL_NOT_IN_STOCK');
    }
  });

  it('정상 시리얼 출하 확정 시 SHIPPED 상태, 거래처, 출하번호, 보증기간 기록', async () => {
    store.set('Companies/COMP_A/Lists/WH_1/Items/ITEM_SERIAL', {
      item_name: '공기청정기',
      serial_tracking: true,
      warranty_months: 12,
    });
    store.set('Companies/COMP_A/SerialLedger/ITEM_SERIAL__SN-VALID', {
      status: 'IN',
      item_id: 'ITEM_SERIAL',
      serial: 'SN-VALID',
    });

    await validateAndApplyShipmentSerialsInTx(
      mockTx, mockDb, 'COMP_A', 'WH_1',
      [{ itemId: 'ITEM_SERIAL', qty: 1, serials: ['SN-VALID'] }],
      { shipmentId: 'SHP_1', shipmentNo: 'SH-001', clientId: 'CLI_1', clientName: '한빛상사', uid: 'user1' }
    );

    const ledgerDoc = store.get('Companies/COMP_A/SerialLedger/ITEM_SERIAL__SN-VALID');
    expect(ledgerDoc).toBeDefined();
    expect(ledgerDoc.status).toBe('SHIPPED');
    expect(ledgerDoc.client_name).toBe('한빛상사');
    expect(ledgerDoc.shipment_id).toBe('SHP_1');
    expect(ledgerDoc.warranty_until).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    const historyElements = Array.isArray(ledgerDoc.history) ? ledgerDoc.history : (ledgerDoc.history?.elements || []);
    expect(historyElements[0].action).toBe('SHIPPED');
    expect(historyElements[0].at instanceof Timestamp).toBe(true);
    expect(ledgerDoc.history?.constructor?.name).toBe('ArrayUnionTransform');
    expect(countFieldValuesInArrays(ledgerDoc)).toBe(0);
  });
});
