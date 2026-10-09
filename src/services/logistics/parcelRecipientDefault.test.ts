import { describe, expect, it } from 'vitest';
import {
  getRecipientDefault,
  ParcelRecipientDefaultError,
} from './parcelRecipientDefault';

function createMockDb(data: {
  companies?: Record<string, any>;
  shipments?: Record<string, any>;
  waybillIssues?: Array<{ shipment_id: string; created_at: number; recipient: any }>;
  clientDeliveryAddresses?: Record<string, any>;
  salesOrders?: Record<string, any>;
  quotations?: Record<string, any>;
}) {
  const tableMap: Record<string, Record<string, any> | undefined> = {
    Shipments: data.shipments,
    ClientDeliveryAddresses: data.clientDeliveryAddresses,
    SalesOrders: data.salesOrders,
    Quotations: data.quotations,
  };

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
                      return { empty: list.length === 0, docs: list.map((m) => ({ data: () => m })) };
                    },
                  }),
                }),
              }),
            };
          }
          const store = tableMap[sub] || {};
          return {
            doc: (id: string) => ({
              get: async () => ({ exists: Boolean(store[id]), data: () => store[id] || {} }),
            }),
          };
        },
      }),
    }),
  } as any;
}

describe('parcelRecipientDefault', () => {
  const actor = {
    uid: 'user-1',
    company_code: 'CC_TEST',
    userData: { role: 'admin', branch_uid: 'HQ' },
  };

  it('priority 1: returns LAST_ISSUE recipient when recent issue has recipient', async () => {
    const mockDb = createMockDb({
      shipments: { 'SH-1': { client_id: 'CLI-1' } },
      waybillIssues: [{
        shipment_id: 'SH-1',
        created_at: 100,
        recipient: { name: '이순신', phone: '01011112222', zip: '04524', address: '서울 중구', address_detail: '1층' },
      }],
      clientDeliveryAddresses: { 'CLI-1': { receiver_name: '홍길동', phone: '01099998888', zip_code: '12345' } },
    });

    const res = await getRecipientDefault(mockDb, actor, 'SH-1');
    expect(res).toEqual({
      name: '이순신',
      phone: '01011112222',
      zip: '04524',
      address: '서울 중구',
      address_detail: '1층',
      source: 'LAST_ISSUE',
    });
  });

  it('priority 2: falls through to CLIENT when previous issue recipient is null', async () => {
    const mockDb = createMockDb({
      shipments: { 'SH-2': { client_id: 'CLI-1' } },
      waybillIssues: [{ shipment_id: 'SH-2', created_at: 200, recipient: null }],
      clientDeliveryAddresses: {
        'CLI-1': { receiver_name: '강감찬', phone: '01033334444', zip_code: '06234', address: '서울 강남구 역삼로' },
      },
    });

    const res = await getRecipientDefault(mockDb, actor, 'SH-2');
    expect(res).toEqual({
      name: '강감찬',
      phone: '01033334444',
      zip: '06234',
      address: '서울 강남구 역삼로',
      address_detail: '',
      source: 'CLIENT',
    });
  });

  it('priority 3: returns QUOTATION when no issue and no client delivery address', async () => {
    const mockDb = createMockDb({
      shipments: { 'SH-3': { sales_order_id: 'SO-99' } },
      salesOrders: { 'SO-99': { quotation_id: 'QUO-88' } },
      quotations: {
        'QUO-88': { client_name: '을지문덕', client_phone: '027778888', client_address: '서울 종로구 세종대로' },
      },
    });

    const res = await getRecipientDefault(mockDb, actor, 'SH-3');
    expect(res).toEqual({
      name: '을지문덕',
      phone: '027778888',
      zip: '',
      address: '서울 종로구 세종대로',
      address_detail: '',
      source: 'QUOTATION',
    });
  });

  it('priority 4: returns NONE with empty strings when no sources exist', async () => {
    const mockDb = createMockDb({ shipments: { 'SH-4': {} } });
    const res = await getRecipientDefault(mockDb, actor, 'SH-4');
    expect(res).toEqual({
      name: '',
      phone: '',
      zip: '',
      address: '',
      address_detail: '',
      source: 'NONE',
    });
  });

  it('throws 404 SHIPMENT_NOT_FOUND when shipment does not exist', async () => {
    const mockDb = createMockDb({ shipments: {} });
    await expect(getRecipientDefault(mockDb, actor, 'NON_EXISTENT')).rejects.toThrow(ParcelRecipientDefaultError);
    try {
      await getRecipientDefault(mockDb, actor, 'NON_EXISTENT');
    } catch (err: any) {
      expect(err.status).toBe(404);
      expect(err.code).toBe('SHIPMENT_NOT_FOUND');
    }
  });

  it('throws 403 SHIPMENT_BRANCH_FORBIDDEN for shipment of different branch under isolation', async () => {
    const mockDb = createMockDb({
      companies: { CC_TEST: { branch_isolation: true } },
      shipments: { 'SH-DIFF-BRANCH': { branch_uid: 'BUSAN' } },
    });

    const branchActor = {
      uid: 'user-branch',
      company_code: 'CC_TEST',
      userData: { role: 'user', branch_uid: 'SEOUL' },
    };

    await expect(getRecipientDefault(mockDb, branchActor, 'SH-DIFF-BRANCH')).rejects.toThrow(ParcelRecipientDefaultError);
    try {
      await getRecipientDefault(mockDb, branchActor, 'SH-DIFF-BRANCH');
    } catch (err: any) {
      expect(err.status).toBe(403);
      expect(err.code).toBe('SHIPMENT_BRANCH_FORBIDDEN');
    }
  });
});
