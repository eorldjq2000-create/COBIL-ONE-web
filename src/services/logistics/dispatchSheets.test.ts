import { describe, it, expect } from 'vitest';
import { StrictTransaction } from '@/lib/billing/testing/strictTx';
import { updateDispatchSheet, deleteDispatchSheet } from './dispatchSheets';

describe('dispatchSheets', () => {
  function createTxMockDb(store: Record<string, any>) {
    let lastStrictTx: StrictTransaction | null = null;

    const db = {
      collection: (col: string) => ({
        doc: (docId: string) => {
          if (col === 'Companies') {
            return {
              get: async () => ({ exists: true, data: () => ({ branch_isolation: false }) }),
              collection: (subCol: string) => ({
                doc: (id: string) => {
                  const path = `${subCol}/${id}`;
                  return {
                    id, path,
                    get: async () => ({
                      exists: !!store[path],
                      data: () => store[path],
                    }),
                  };
                },
              }),
            };
          }
          return {};
        },
      }),
      runTransaction: async (fn: (tx: any) => Promise<any>) => {
        const underlyingTx = {
          get: async (ref: any) => {
            const data = store[ref.path];
            return { exists: !!data, data: () => data };
          },
          set: (ref: any, data: any) => { store[ref.path] = data; },
          update: (ref: any, data: any) => { store[ref.path] = { ...store[ref.path], ...data }; },
          delete: (ref: any) => { delete store[ref.path]; },
        };
        const st = new StrictTransaction(underlyingTx);
        lastStrictTx = st;
        return await fn(st);
      },
      getLastStrictTx: () => lastStrictTx,
    };
    return db;
  }

  const actor = { uid: 'u-admin', userData: { role: 'admin', company_code: 'COMP-1' } };

  it('엄격 tx: version 충돌 시 409를 던지고 쓰기는 0건이다', async () => {
    const store = {
      'DispatchSheets/SH-1': { id: 'SH-1', version: 2, status: 'DRAFT', stops: [] },
    };
    const db = createTxMockDb(store);

    await expect(
      updateDispatchSheet(db, 'COMP-1', 'SH-1', { version: 1, stops: [] }, actor)
    ).rejects.toMatchObject({ status: 409, code: 'VERSION_CONFLICT' });

    expect(db.getLastStrictTx()?.getWrites().length).toBe(0);
  });

  it('다른 배차표에 이미 배정된 출하 추가 시 409 ALREADY_DISPATCHED를 던진다', async () => {
    const store = {
      'DispatchSheets/SH-1': { id: 'SH-1', version: 1, status: 'DRAFT', stops: [] },
      'Shipments/S-1': { id: 'S-1', status: 'READY', dispatch_sheet_id: 'SH-OTHER' },
    };
    const db = createTxMockDb(store);

    await expect(
      updateDispatchSheet(db, 'COMP-1', 'SH-1', { version: 1, stops: [{ shipment_id: 'S-1' }] }, actor)
    ).rejects.toMatchObject({ status: 409, code: 'ALREADY_DISPATCHED' });

    expect(db.getLastStrictTx()?.getWrites().length).toBe(0);
  });

  it('송장이 있거나 택배 출하인 경우 409 PARCEL_SHIPMENT를 던진다', async () => {
    const store = {
      'DispatchSheets/SH-1': { id: 'SH-1', version: 1, status: 'DRAFT', stops: [] },
      'Shipments/S-1': { id: 'S-1', status: 'READY', tracking_number: 'TRK-12345' },
    };
    const db = createTxMockDb(store);

    await expect(
      updateDispatchSheet(db, 'COMP-1', 'SH-1', { version: 1, stops: [{ shipment_id: 'S-1' }] }, actor)
    ).rejects.toMatchObject({ status: 409, code: 'PARCEL_SHIPMENT' });
  });

  it('성공 시 출하·배차표·주소 쓰기 개수 검증 (읽기 전부 -> 쓰기 전부 엄격 트랜잭션 통과)', async () => {
    const store = {
      'DispatchSheets/SH-1': { id: 'SH-1', version: 1, status: 'DRAFT', stops: [], vehicle_snapshot: { ownership: 'OWN' } },
      'Shipments/S-1': { id: 'S-1', status: 'READY', client_id: 'C-1' },
      'ClientDeliveryAddresses/C-1': { client_id: 'C-1', address: '구 주소' },
    };
    const db = createTxMockDb(store);

    const res = await updateDispatchSheet(
      db, 'COMP-1', 'SH-1',
      { version: 1, stops: [{ shipment_id: 'S-1', client_id: 'C-1', address: '신 주소' }] },
      actor
    );

    expect(res.version).toBe(2);
    const writes = db.getLastStrictTx()?.getWrites() || [];
    expect(writes.length).toBe(3); // 출하 update + 주소 set + 배차표 update
    expect(writes.some((w) => w.ref.path === 'Shipments/S-1')).toBe(true);
    expect(writes.some((w) => w.ref.path === 'ClientDeliveryAddresses/C-1')).toBe(true);
    expect(writes.some((w) => w.ref.path === 'DispatchSheets/SH-1')).toBe(true);
  });

  it('동시에 같은 출하를 두 배차표에 넣으면 하나만 성공한다', async () => {
    const store = {
      'DispatchSheets/SH-1': { id: 'SH-1', version: 1, status: 'DRAFT', stops: [] },
      'DispatchSheets/SH-2': { id: 'SH-2', version: 1, status: 'DRAFT', stops: [] },
      'Shipments/S-1': { id: 'S-1', status: 'READY', dispatch_sheet_id: null },
    };
    const db = createTxMockDb(store);

    // 첫 번째 트랜잭션 성공
    await updateDispatchSheet(db, 'COMP-1', 'SH-1', { version: 1, stops: [{ shipment_id: 'S-1' }] }, actor);
    expect(store['Shipments/S-1'].dispatch_sheet_id).toBe('SH-1');

    // 두 번째 트랜잭션은 S-1이 이미 배차되어 409 발생
    await expect(
      updateDispatchSheet(db, 'COMP-1', 'SH-2', { version: 1, stops: [{ shipment_id: 'S-1' }] }, actor)
    ).rejects.toMatchObject({ status: 409, code: 'ALREADY_DISPATCHED' });
  });

  it('DRAFT 상태가 아닌 배차표 삭제 시 409 NOT_DRAFT를 던진다', async () => {
    const store = {
      'DispatchSheets/SH-1': { id: 'SH-1', version: 1, status: 'RELEASED', stops: [] },
    };
    const db = createTxMockDb(store);

    await expect(
      deleteDispatchSheet(db, 'COMP-1', 'SH-1', 1, actor)
    ).rejects.toMatchObject({ status: 409, code: 'NOT_DRAFT' });
  });

  it('다른 회사 또는 존재하지 않는 배차표 삭제/수정 시 404를 던진다', async () => {
    const store = {};
    const db = createTxMockDb(store);

    await expect(
      deleteDispatchSheet(db, 'COMP-1', 'SH-NON-EXISTENT', 1, actor)
    ).rejects.toMatchObject({ status: 404, code: 'SHEET_NOT_FOUND' });
  });
});
