import { describe, expect, it } from 'vitest';
import { listIssues } from './parcelIssueList';

function createMockDb(data: {
  companies?: Record<string, any>;
  shipments?: Record<string, any>;
  waybillIssues?: Array<{
    id: string;
    shipment_id: string;
    created_at: number;
    manual_required?: any;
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

describe('parcelIssueList manual_required field mapping', () => {
  const actor = {
    uid: 'user-1',
    company_code: 'CC_TEST',
    userData: { role: 'admin', branch_uid: 'HQ' },
  };

  it('correctly maps manual_required boolean strictly', async () => {
    const mockDb = createMockDb({
      shipments: { 'SH-1': {} },
      waybillIssues: [
        {
          id: 'ISSUE-1',
          shipment_id: 'SH-1',
          created_at: 300,
          manual_required: true,
        },
        {
          id: 'ISSUE-2',
          shipment_id: 'SH-1',
          created_at: 200,
          // 필드 없음
        },
        {
          id: 'ISSUE-3',
          shipment_id: 'SH-1',
          created_at: 100,
          manual_required: 'true', // 문자열 'true'
        },
      ],
    });

    const items = await listIssues(mockDb, actor, { shipmentId: 'SH-1' });
    expect(items).toHaveLength(3);
    expect(items[0].manual_required).toBe(true);
    expect(items[1].manual_required).toBe(false);
    expect(items[2].manual_required).toBe(false);
  });
});
