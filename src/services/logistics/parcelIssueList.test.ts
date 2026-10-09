import { describe, expect, it } from 'vitest';
import { opKey } from '@/lib/logistics/idempotencyKey';
import {
  listIssues,
  ParcelIssueListError,
} from './parcelIssueList';

function createMockDb(data: {
  companies?: Record<string, any>;
  shipments?: Record<string, any>;
  waybillIssues?: Array<{
    id: string;
    shipment_id: string;
    created_at: number;
    op_key?: string;
    vendor_order_no?: string;
    request_hash?: string;
    coin_ledger_id?: string;
    [key: string]: any;
  }>;
}) {
  return {
    collection: () => ({
      doc: (cc: string) => ({
        get: async () => ({ exists: Boolean(data.companies?.[cc]), data: () => data.companies?.[cc] || {} }),
        collection: (sub: string) => {
          if (sub === 'WaybillIssues') {
            return {
              where: (_f: string, _op: string, val: string) => ({
                orderBy: () => ({
                  limit: () => ({
                    get: async () => {
                      const list = (data.waybillIssues || [])
                        .filter((w) => w.shipment_id === val)
                        .sort((a, b) => b.created_at - a.created_at);
                      return { empty: list.length === 0, docs: list.map((m) => ({ id: m.id, data: () => m })) };
                    },
                  }),
                }),
              }),
            };
          }
          return {
            doc: (id: string) => ({
              get: async () => ({ exists: Boolean(data.shipments?.[id]), data: () => data.shipments?.[id] || {} }),
            }),
          };
        },
      }),
    }),
  } as any;
}

describe('parcelIssueList', () => {
  const actor = {
    uid: 'user-1',
    company_code: 'CC_TEST',
    userData: { role: 'admin', branch_uid: 'HQ' },
  };

  const validKey = 'IdemKey_1234567890abcdef';
  const validOpKey = opKey('CC_TEST', 'parcel_issue', validKey);
  const otherShipmentOpKey = opKey('CC_TEST', 'parcel_issue', 'OtherShipKey_1234567890');
  const otherCompanyOpKey = opKey('CC_OTHER', 'parcel_issue', validKey);

  it('rejects invalid idempotency key format with 400 INVALID_IDEMPOTENCY_KEY', async () => {
    const mockDb = createMockDb({ shipments: { 'SH-1': {} } });
    await expect(listIssues(mockDb, actor, { shipmentId: 'SH-1', key: 'short' })).rejects.toThrow(ParcelIssueListError);
    try {
      await listIssues(mockDb, actor, { shipmentId: 'SH-1', key: 'short' });
    } catch (err: any) {
      expect(err.status).toBe(400);
      expect(err.code).toBe('INVALID_IDEMPOTENCY_KEY');
    }
  });

  it('returns matching issues for valid key and shipment', async () => {
    const mockDb = createMockDb({
      shipments: { 'SH-1': {} },
      waybillIssues: [{
        id: 'ISSUE-1',
        shipment_id: 'SH-1',
        created_at: 100,
        state: 'ISSUED',
        carrier_code: 'EPOST',
        tracking_number: '6892012345678',
        issue_env: 'live',
        op_key: validOpKey,
        vendor_order_no: 'C12345678901234567890123401',
        request_hash: 'hash123',
        coin_ledger_id: 'ledger123',
        parcel: { size: 'M' },
        recipient: { name: '홍길동' },
      }],
    });

    const items = await listIssues(mockDb, actor, { shipmentId: 'SH-1', key: validKey });
    expect(items).toHaveLength(1);
    expect(items[0].issue_id).toBe('ISSUE-1');
    expect(items[0].state).toBe('ISSUED');
    expect(items[0].tracking_number).toBe('6892012345678');
  });

  it('ensures op_key, vendor_order_no, request_hash, coin_ledger_id are strictly excluded', async () => {
    const mockDb = createMockDb({
      shipments: { 'SH-1': {} },
      waybillIssues: [{
        id: 'ISSUE-1',
        shipment_id: 'SH-1',
        created_at: 100,
        state: 'ISSUED',
        carrier_code: 'CJ',
        op_key: validOpKey,
        vendor_order_no: 'CVENDOR123456789012345601',
        request_hash: 'secret_hash',
        coin_ledger_id: 'secret_ledger',
      }],
    });

    const items = await listIssues(mockDb, actor, { shipmentId: 'SH-1' });
    expect(items).toHaveLength(1);
    const item = items[0] as any;
    expect(item.op_key).toBeUndefined();
    expect(item.vendor_order_no).toBeUndefined();
    expect(item.request_hash).toBeUndefined();
    expect(item.coin_ledger_id).toBeUndefined();
    expect('op_key' in item).toBe(false);
    expect('vendor_order_no' in item).toBe(false);
    expect('request_hash' in item).toBe(false);
    expect('coin_ledger_id' in item).toBe(false);
  });

  it('returns empty list when key belongs to another shipment', async () => {
    const mockDb = createMockDb({
      shipments: { 'SH-1': {} },
      waybillIssues: [{ id: 'ISSUE-OTHER-SHIP', shipment_id: 'SH-1', created_at: 100, op_key: otherShipmentOpKey }],
    });
    const items = await listIssues(mockDb, actor, { shipmentId: 'SH-1', key: validKey });
    expect(items).toEqual([]);
  });

  it('returns empty list when key belongs to another company', async () => {
    const mockDb = createMockDb({
      shipments: { 'SH-1': {} },
      waybillIssues: [{ id: 'ISSUE-OTHER-CC', shipment_id: 'SH-1', created_at: 100, op_key: otherCompanyOpKey }],
    });
    const items = await listIssues(mockDb, actor, { shipmentId: 'SH-1', key: validKey });
    expect(items).toEqual([]);
  });

  it('throws 404 SHIPMENT_NOT_FOUND when shipment does not exist', async () => {
    const mockDb = createMockDb({ shipments: {} });
    await expect(listIssues(mockDb, actor, { shipmentId: 'NON_EXISTENT' })).rejects.toThrow(ParcelIssueListError);
  });

  it('throws 403 SHIPMENT_BRANCH_FORBIDDEN for shipment of different branch under isolation', async () => {
    const mockDb = createMockDb({
      companies: { CC_TEST: { branch_isolation: true } },
      shipments: { 'SH-DIFF-BRANCH': { branch_uid: 'DAEGU' } },
    });

    const branchActor = {
      uid: 'user-branch',
      company_code: 'CC_TEST',
      userData: { role: 'user', branch_uid: 'SEOUL' },
    };

    await expect(listIssues(mockDb, branchActor, { shipmentId: 'SH-DIFF-BRANCH' })).rejects.toThrow(ParcelIssueListError);
  });
});
