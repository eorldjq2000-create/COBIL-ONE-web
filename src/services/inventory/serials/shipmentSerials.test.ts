import { describe, it, expect, vi, beforeEach } from 'vitest';
import { FieldValue, Timestamp } from 'firebase-admin/firestore';
import {
  validateShipmentSerialsInTx,
  applyShipmentSerialsInTx,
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

describe('validateAndApplyShipmentSerialsInTx & separation', () => {
  let mockDb: any;
  let mockTx: any;
  let writeCalled = false;
  const store = new Map<string, any>();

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
    writeCalled = false;

    mockTx = {
      get: vi.fn(async (ref: any) => {
        if (writeCalled) {
          throw new Error('Firestore transactions require all reads to be executed before all writes');
        }
        if (ref?._isQuery) {
          return ref.get();
        }
        const data = store.get(ref.path);
        return { exists: Boolean(data), data: () => data };
      }),
      set: vi.fn((ref: any, data: any) => {
        writeCalled = true;
        const prev = store.get(ref.path) || {};
        store.set(ref.path, { ...prev, ...data });
      }),
      update: vi.fn((ref: any, data: any) => {
        writeCalled = true;
        const cur = store.get(ref.path) || {};
        store.set(ref.path, { ...cur, ...data });
      }),
    };

    mockDb = {
      collection: (col: string) => makeColRef(col),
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

  it('시리얼 관리 플래그 품목에 시리얼이 없으면 409 SERIALS_REQUIRED 에러를 던진다', async () => {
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
  });

  it('플래그가 없어도 Serials 서브컬렉션 문서가 1건 이상이면 시리얼 품목으로 판정하여 409 요구', async () => {
    store.set('Companies/COMP_A/Lists/WH_1/Items/ITEM_NO_FLAG', {
      item_name: '플래그없는시리얼품목',
    });
    store.set('Companies/COMP_A/Lists/WH_1/Items/ITEM_NO_FLAG/Serials/SN-EXISTING-01', {
      serial_number: 'SN-EXISTING-01',
      status: 'IN',
    });

    await expect(
      validateAndApplyShipmentSerialsInTx(
        mockTx, mockDb, 'COMP_A', 'WH_1',
        [{ itemId: 'ITEM_NO_FLAG', qty: 1 }],
        { shipmentId: 'SHP_1', shipmentNo: 'SH-001', uid: 'user1' }
      )
    ).rejects.toThrowError(ShipmentSerialError);
  });

  it('수량 2개의 시리얼 출하 시 reads before writes 위반 없이 정상 처리', async () => {
    store.set('Companies/COMP_A/Lists/WH_1/Items/ITEM_SERIAL', {
      item_name: '공기청정기',
      serial_tracking: true,
      warranty_months: 24,
    });
    store.set('Companies/COMP_A/SerialLedger/ITEM_SERIAL__SN-01', {
      status: 'IN',
      item_id: 'ITEM_SERIAL',
      serial: 'SN-01',
      warehouse_id: 'WH_1',
    });
    store.set('Companies/COMP_A/SerialLedger/ITEM_SERIAL__SN-02', {
      status: 'IN',
      item_id: 'ITEM_SERIAL',
      serial: 'SN-02',
      warehouse_id: 'WH_1',
    });

    // 1단계 검증(reads only)
    const plans = await validateShipmentSerialsInTx(
      mockTx, mockDb, 'COMP_A', 'WH_1',
      [{ itemId: 'ITEM_SERIAL', qty: 2, serials: ['SN-01', 'SN-02'] }],
      { shipmentId: 'SHP_2', shipmentNo: 'SH-002', uid: 'user1', clientName: '테스트고객' }
    );
    expect(plans).toHaveLength(2);
    expect(writeCalled).toBe(false); // 쓰기 호출 전혀 없음

    // 2단계 적용(writes only)
    applyShipmentSerialsInTx(mockTx, plans);
    expect(writeCalled).toBe(true);

    const doc1 = store.get('Companies/COMP_A/SerialLedger/ITEM_SERIAL__SN-01');
    const doc2 = store.get('Companies/COMP_A/SerialLedger/ITEM_SERIAL__SN-02');
    expect(doc1.status).toBe('SHIPPED');
    expect(doc2.status).toBe('SHIPPED');
    expect(doc1.warranty_until).toBeDefined();
  });

  it('다른 창고의 시리얼 출하 시도 시 409 SERIAL_WAREHOUSE_MISMATCH 에러', async () => {
    store.set('Companies/COMP_A/Lists/WH_1/Items/ITEM_SERIAL', {
      item_name: '공기청정기',
      serial_tracking: true,
    });
    store.set('Companies/COMP_A/SerialLedger/ITEM_SERIAL__SN-OTHER-WH', {
      status: 'IN',
      item_id: 'ITEM_SERIAL',
      serial: 'SN-OTHER-WH',
      warehouse_id: 'WH_2', // 다른 창고!
    });

    try {
      await validateShipmentSerialsInTx(
        mockTx, mockDb, 'COMP_A', 'WH_1', // 출고 창고는 WH_1
        [{ itemId: 'ITEM_SERIAL', qty: 1, serials: ['SN-OTHER-WH'] }],
        { shipmentId: 'SHP_ERR', shipmentNo: 'SH-ERR', uid: 'user1' }
      );
      expect.fail('Should have thrown SERIAL_WAREHOUSE_MISMATCH');
    } catch (err: any) {
      expect(err).toBeInstanceOf(ShipmentSerialError);
      expect(err.code).toBe('SERIAL_WAREHOUSE_MISMATCH');
      expect(err.status).toBe(409);
    }
  });

  it('중복된 시리얼 번호가 입력되면 400 SERIAL_DUPLICATE 에러', async () => {
    store.set('Companies/COMP_A/Lists/WH_1/Items/ITEM_SERIAL', {
      item_name: '공기청정기',
      serial_tracking: true,
    });

    try {
      await validateShipmentSerialsInTx(
        mockTx, mockDb, 'COMP_A', 'WH_1',
        [{ itemId: 'ITEM_SERIAL', qty: 2, serials: ['SN-01', 'SN-01'] }],
        { shipmentId: 'SHP_ERR', shipmentNo: 'SH-ERR', uid: 'user1' }
      );
      expect.fail('Should have thrown SERIAL_DUPLICATE');
    } catch (err: any) {
      expect(err.code).toBe('SERIAL_DUPLICATE');
      expect(err.status).toBe(400);
    }
  });

  it('재고에 없거나 IN 상태가 아닌 시리얼 출하 시 409 SERIAL_NOT_IN_STOCK', async () => {
    store.set('Companies/COMP_A/Lists/WH_1/Items/ITEM_SERIAL', {
      item_name: '공기청정기',
      serial_tracking: true,
    });

    try {
      await validateShipmentSerialsInTx(
        mockTx, mockDb, 'COMP_A', 'WH_1',
        [{ itemId: 'ITEM_SERIAL', qty: 1, serials: ['SN-NOT-FOUND'] }],
        { shipmentId: 'SHP_1', shipmentNo: 'SH-001', uid: 'user1' }
      );
      expect.fail('Should have thrown SERIAL_NOT_IN_STOCK');
    } catch (err: any) {
      expect(err.code).toBe('SERIAL_NOT_IN_STOCK');
      expect(err.status).toBe(409);
    }
  });
});
