import { describe, it, expect, vi, beforeEach } from 'vitest';
import { FieldValue, Timestamp } from 'firebase-admin/firestore';
import {
  validateAndApplyShipmentSerialsInTx,
  ShipmentSerialError,
} from './shipmentSerials';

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

describe('shipmentSerials restored assertions (단언 복원)', () => {
  let mockDb: any;
  let mockTx: any;
  const store = new Map<string, any>();
  const setPayloads: any[] = [];

  const makeDocRef = (path: string): any => ({
    id: path.split('/').pop(),
    path,
    collection: (col: string) => makeColRef(`${path}/${col}`),
  });

  const makeColRef = (path: string): any => ({
    path,
    doc: (id: string) => makeDocRef(`${path}/${id}`),
    limit: vi.fn((_n: number) => ({
      path,
      _isQuery: true,
      get: vi.fn(async () => {
        const prefix = `${path}/`;
        const docs = Array.from(store.keys())
          .filter((k) => k.startsWith(prefix))
          .map((k) => ({ id: k.replace(prefix, ''), data: () => store.get(k) }));
        return { empty: docs.length === 0, docs };
      }),
    })),
  });

  beforeEach(() => {
    store.clear();
    setPayloads.length = 0;

    mockTx = {
      get: vi.fn(async (ref: any) => {
        if (ref?._isQuery) return ref.get();
        const data = store.get(ref.path);
        return { exists: Boolean(data), data: () => data };
      }),
      set: vi.fn((ref: any, data: any) => {
        setPayloads.push(data);
        const prev = store.get(ref.path) || {};
        store.set(ref.path, { ...prev, ...data });
      }),
      update: vi.fn((ref: any, data: any) => {
        const cur = store.get(ref.path) || {};
        store.set(ref.path, { ...cur, ...data });
      }),
    };

    mockDb = {
      collection: (col: string) => makeColRef(col),
    };
  });

  it('시리얼 관리 품목에 시리얼이 없으면 409 SERIALS_REQUIRED 에러 (err.code, status)', async () => {
    store.set('Companies/COMP_A/Lists/WH_1/Items/ITEM_SERIAL', {
      item_name: '공기청정기',
      serial_tracking: true,
    });

    try {
      await validateAndApplyShipmentSerialsInTx(
        mockTx, mockDb, 'COMP_A', 'WH_1',
        [{ itemId: 'ITEM_SERIAL', qty: 2 }],
        { shipmentId: 'SHP_1', shipmentNo: 'SH-001', uid: 'user1' }
      );
      expect.fail('Should throw');
    } catch (err: any) {
      expect(err).toBeInstanceOf(ShipmentSerialError);
      expect(err.code).toBe('SERIALS_REQUIRED');
      expect(err.status).toBe(409);
    }
  });

  it('시리얼 개수 불일치 시 409 SERIALS_REQUIRED 에러를 던진다 (err.code)', async () => {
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
      expect.fail('Should throw');
    } catch (err: any) {
      expect(err).toBeInstanceOf(ShipmentSerialError);
      expect(err.code).toBe('SERIALS_REQUIRED');
      expect(err.status).toBe(409);
    }
  });

  it('재고에 없거나 IN 상태가 아닌 시리얼 출하 시 409 SERIAL_NOT_IN_STOCK 을 던진다 (err.code)', async () => {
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
      expect.fail('Should throw');
    } catch (err: any) {
      expect(err).toBeInstanceOf(ShipmentSerialError);
      expect(err.code).toBe('SERIAL_NOT_IN_STOCK');
      expect(err.status).toBe(409);
    }
  });

  it('정상 시리얼 출하 기록 검증 (client_name, shipment_id, 보증일 형식, Timestamp, ArrayUnion, 배열 내 FieldValue 0)', async () => {
    store.set('Companies/COMP_A/Lists/WH_1/Items/ITEM_SERIAL', {
      item_name: '공기청정기',
      serial_tracking: true,
      warranty_months: 12,
    });
    store.set('Companies/COMP_A/SerialLedger/ITEM_SERIAL__SN-VALID', {
      status: 'IN',
      item_id: 'ITEM_SERIAL',
      serial: 'SN-VALID',
      warehouse_id: 'WH_1',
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

    // setPayload 검증
    const setPayload = setPayloads.find((p) => p.serial === 'SN-VALID');
    expect(setPayload).toBeDefined();
    expect(setPayload.history).toBeDefined();

    // history 는 FieldValue.arrayUnion(...)
    const elements = (setPayload.history as any).elements || (setPayload.history as any)._elements || [];
    expect(elements.length).toBeGreaterThan(0);
    const event = elements[0];
    expect(event.action).toBe('SHIPPED');
    expect(event.at).toBeInstanceOf(Timestamp);

    // 배열 내 FieldValue 0건 단언 (FieldValue.serverTimestamp() 가 arrayUnion 내부에 들어가면 안 됨)
    expect(countFieldValuesInArrays(setPayload)).toBe(0);
  });
});
