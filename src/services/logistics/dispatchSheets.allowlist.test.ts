import { describe, it, expect } from 'vitest';
import { StrictTransaction } from '@/lib/billing/testing/strictTx';
import { updateDispatchSheet } from './dispatchSheets';

describe('dispatchSheets.allowlist', () => {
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
                    id,
                    path,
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
          set: (ref: any, data: any) => {
            store[ref.path] = data;
          },
          update: (ref: any, data: any) => {
            store[ref.path] = { ...store[ref.path], ...data };
          },
          delete: (ref: any) => {
            delete store[ref.path];
          },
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

  it('화면이 client_id: OTHER를 보내도 ClientDeliveryAddresses 쓰기 대상은 출하 문서의 client_id이고 기사 필드는 0이다', async () => {
    const store: Record<string, any> = {
      'DispatchSheets/SH-1': {
        id: 'SH-1',
        version: 1,
        status: 'DRAFT',
        stops: [],
        vehicle_snapshot: { ownership: 'OWN' },
      },
      'Shipments/S-1': {
        id: 'S-1',
        status: 'READY',
        client_id: 'REAL_CLIENT',
        client_name: '진짜거래처',
        shipment_no: 'SH-2026-001',
        items: [{ item_name: '부품A' }],
      },
      'ClientDeliveryAddresses/REAL_CLIENT': {
        client_id: 'REAL_CLIENT',
        address: '구 주소',
      },
    };
    const db = createTxMockDb(store);

    const res = await updateDispatchSheet(
      db,
      'COMP-1',
      'SH-1',
      {
        version: 1,
        stops: [
          {
            shipment_id: 'S-1',
            client_id: 'OTHER',
            address: '신규 배송 주소',
            first_done_at: 1728500000000,
            proof_id: 'FAKE_PROOF',
            driver_revert_used: true,
            status: 'DONE',
          },
        ],
      },
      actor
    );

    expect(res.version).toBe(2);
    const writes = db.getLastStrictTx()?.getWrites() || [];

    expect(writes.some((w) => w.ref.path === 'ClientDeliveryAddresses/REAL_CLIENT')).toBe(true);
    expect(writes.some((w) => w.ref.path === 'ClientDeliveryAddresses/OTHER')).toBe(false);
    expect(store['ClientDeliveryAddresses/REAL_CLIENT'].address).toBe('신규 배송 주소');

    const savedStops = store['DispatchSheets/SH-1'].stops;
    expect(savedStops).toHaveLength(1);
    const savedStop = savedStops[0];

    expect(savedStop.first_done_at).toBeUndefined();
    expect(savedStop.proof_id).toBeUndefined();
    expect(savedStop.driver_revert_used).toBeUndefined();
    expect('first_done_at' in savedStop).toBe(false);
    expect('proof_id' in savedStop).toBe(false);
    expect('driver_revert_used' in savedStop).toBe(false);

    expect(savedStop.status).toBe('PENDING');
    expect(savedStop.client_id).toBe('REAL_CLIENT');
    expect(savedStop.client_name).toBe('진짜거래처');
    expect(savedStop.shipment_no).toBe('SH-2026-001');
    expect(savedStop.items_summary).toBe('부품A');
  });

  it('기존 정차의 first_done_at 및 기사 필드가 저장 뒤에도 그대로 유지된다', async () => {
    const store: Record<string, any> = {
      'DispatchSheets/SH-1': {
        id: 'SH-1',
        version: 1,
        status: 'DRAFT',
        vehicle_snapshot: { ownership: 'OWN' },
        stops: [
          {
            seq: 1,
            shipment_id: 'S-PREV',
            status: 'DONE',
            first_done_at: 1728555555555,
            done_at: 1728555556666,
            driver_revert_used: false,
            proof_id: 'PROOF-ORIGINAL',
            client_id: 'C-PREV',
            client_name: '기존거래처',
            shipment_no: 'SH-PREV-01',
            address: '기존주소',
          },
        ],
      },
    };
    const db = createTxMockDb(store);

    const res = await updateDispatchSheet(
      db,
      'COMP-1',
      'SH-1',
      {
        version: 1,
        stops: [
          {
            shipment_id: 'S-PREV',
            first_done_at: null,
            proof_id: 'PROOF-HACKED',
            driver_revert_used: true,
            status: 'PENDING',
            client_id: 'C-HACK',
            address: '수정된주소',
          },
        ],
      },
      actor
    );

    expect(res.version).toBe(2);
    const savedStop = store['DispatchSheets/SH-1'].stops[0];

    expect(savedStop.first_done_at).toBe(1728555555555);
    expect(savedStop.done_at).toBe(1728555556666);
    expect(savedStop.driver_revert_used).toBe(false);
    expect(savedStop.proof_id).toBe('PROOF-ORIGINAL');
    expect(savedStop.status).toBe('DONE');
    expect(savedStop.client_id).toBe('C-PREV');
    expect(savedStop.address).toBe('수정된주소');
  });
});
