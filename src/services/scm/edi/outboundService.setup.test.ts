import { describe, it, expect, vi } from 'vitest';
import { createStrictTx } from '@/lib/billing/testing/strictTx';
import { previewAsn, generateAsn } from './outboundService';

function buildMockDb(init: {
  shipment?: any;
  partner?: any;
  itemMap?: any[];
  docs?: Record<string, any>;
  payloads?: Record<string, any>;
  idem?: Record<string, any>;
}) {
  const store = {
    shipment: init.shipment ? { ...init.shipment } : null,
    partner: init.partner ? { ...init.partner } : null,
    itemMap: init.itemMap || [],
    docs: init.docs || {},
    payloads: init.payloads || {},
    idem: init.idem || {},
  };
  let writeCount = 0;
  return {
    getWritesCount: () => writeCount,
    store,
    collection: vi.fn((cName: string) => {
      if (cName === 'Users') {
        return {
          doc: vi.fn(() => ({
            get: vi.fn(async () => ({
              exists: true,
              data: () => ({ company_code: 'COMP_A', rank: '지점장', custom_permissions: { canManageWarehouse: true } }),
            })),
          })),
        };
      }
      return {
        doc: vi.fn(() => ({
          get: vi.fn(async () => ({
            exists: true,
            data: () => ({ branch_isolation: false, rankPermissionMatrix: { canManageWarehouse: { 지점장: true } } }),
          })),
          collection: vi.fn((sub: string) => {
            if (sub === 'Settings') {
              return { doc: vi.fn(() => ({ get: vi.fn(async () => ({ exists: true, data: () => ({ branch_switch: false }) })) })) };
            }
            if (sub === 'Shipments') {
              return {
                doc: vi.fn((id: string) => ({
                  id,
                  get: vi.fn(async () => ({ exists: Boolean(store.shipment && store.shipment.id === id), data: () => store.shipment })),
                })),
              };
            }
            if (sub === 'EdiPartners') {
              return {
                where: vi.fn((f: string, op: string, v: any) => ({
                  get: vi.fn(async () => ({
                    docs: store.partner && store.partner[f] === v ? [{ id: store.partner.id || 'p1', data: () => store.partner }] : [],
                  })),
                })),
                doc: vi.fn((pId?: string) => ({
                  id: pId || 'p1',
                  collection: vi.fn(() => ({
                    limit: vi.fn(() => ({
                      get: vi.fn(async () => ({ docs: store.itemMap.map((im) => ({ id: im.partner_sku, data: () => im })) })),
                    })),
                  })),
                })),
              };
            }
            if (sub === 'EdiDocuments') {
              return {
                doc: vi.fn((docId: string) => ({
                  id: docId,
                  collection: vi.fn(() => ({
                    doc: vi.fn((innerId?: string) => ({
                      id: innerId || 'raw',
                      docId,
                      get: vi.fn(async () => ({ exists: Boolean(store.payloads[docId]), data: () => store.payloads[docId] })),
                    })),
                  })),
                  get: vi.fn(async () => ({ exists: Boolean(store.docs[docId]), data: () => store.docs[docId] })),
                })),
              };
            }
            if (sub === 'System_Idempotency_Logs') {
              return {
                doc: vi.fn((logId: string) => ({
                  get: vi.fn(async () => ({ exists: Boolean(store.idem[logId]), data: () => store.idem[logId] })),
                })),
              };
            }
            return {};
          }),
        })),
      };
    }),
    runTransaction: vi.fn(async (cb: any) => {
      const underlying = {
        get: vi.fn(async (r: any) => (r?.limit ? r.limit().get() : (r?.where ? r.get() : r.get()))),
        set: vi.fn((ref: any, data: any) => {
          writeCount++;
          if (ref.id?.startsWith('OUT856_')) store.docs[ref.id] = data;
          else if (ref.id === 'raw') store.payloads[ref.docId || 'OUT856_' + store.shipment?.id] = data;
          else if (ref.id?.startsWith('edi-asn-')) store.idem[ref.id] = data;
        }),
        update: vi.fn((ref: any, data: any) => {
          writeCount++;
          if (ref.id === store.partner?.id) store.partner = { ...store.partner, ...data };
          if (ref.id === store.shipment?.id) store.shipment = { ...store.shipment, ...data };
        }),
      };
      return cb(createStrictTx(underlying));
    }),
  };
}

const adminActor = { uid: 'u_admin', userData: { company_code: 'COMP_A', role: 'admin' } };

describe('outboundService - SETUP partner rejection', () => {
  const baseShipment = {
    id: 'sh_01',
    shipment_no: 'SHP-001',
    sales_order_id: 'so_01',
    status: 'SHIPPED',
    client_id: 'CLI_1',
    carrier_code: 'CJ',
    tracking_number: '123-456',
    ship_date: '2026-10-10',
    items: [{ item_id: 'it_1', item_name: 'Item 1', qty: 10, uom: 'EA' }],
  };
  const setupPartner = {
    id: 'p1',
    client_id: 'CLI_1',
    sender_id: 'SENDER01',
    receiver_id: 'RECV01',
    status: 'SETUP',
    carrier_map: { CJ: 'CJGL' },
    counters: { isa: 10, gs: 5, st: 2 },
  };

  it('previewAsn rejects SETUP partner with 409 EDI_PARTNER_NOT_LIVE', async () => {
    const db = buildMockDb({ shipment: baseShipment, partner: setupPartner });
    await expect(previewAsn(db, adminActor, 'sh_01', 1000)).rejects.toMatchObject({
      status: 409,
      code: 'EDI_PARTNER_NOT_LIVE',
    });
  });

  it('generateAsn rejects SETUP partner with 409 EDI_PARTNER_NOT_LIVE and 0 writes', async () => {
    const db = buildMockDb({ shipment: baseShipment, partner: setupPartner });
    const input = { shipmentId: 'sh_01', plan_hash: 'dummy_hash' };

    await expect(
      generateAsn(db, adminActor, input, 'idem-setup-key', 1000)
    ).rejects.toMatchObject({
      status: 409,
      code: 'EDI_PARTNER_NOT_LIVE',
    });

    expect(db.getWritesCount()).toBe(0);
  });
});
