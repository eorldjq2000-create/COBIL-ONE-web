import { describe, it, expect, vi } from 'vitest';
import { createStrictTx } from '@/lib/billing/testing/strictTx';
import { exportPortal, markPortalDone } from './outboundPortal';

function createMockPortalDb(init: {
  doc?: any; partner?: any; shipment?: any; itemMap?: any[];
}) {
  let writes = 0;
  const store: Record<string, any> = {
    doc: init.doc ? { ...init.doc } : null,
    partner: init.partner ? { ...init.partner } : null,
    shipment: init.shipment ? { ...init.shipment } : null,
    itemMap: init.itemMap || [],
  };

  const db: any = {
    getWritesCount: () => writes,
    getStore: () => store,
    collection: vi.fn(() => ({
      doc: vi.fn((cId: string) => ({
        get: vi.fn(async () => ({ exists: true, data: () => ({ branch_switch: false }) })),
        collection: vi.fn((sub: string) => ({
          doc: vi.fn((docId: string) => ({
            id: docId,
            company_code: cId,
            get: vi.fn(async () => {
              if (cId !== 'COMP1') return { exists: false, data: () => ({}) };
              const map: Record<string, any> = { EdiDocuments: store.doc, Shipments: store.shipment, EdiPartners: store.partner };
              const cur = map[sub];
              return { exists: Boolean(cur && cur.id === docId), data: () => cur || {} };
            }),
            collection: vi.fn((inner: string) => ({
              limit: vi.fn(() => ({
                get: vi.fn(async () => ({ docs: inner === 'ItemMap' ? store.itemMap.map((im: any) => ({ data: () => im })) : [] })),
              })),
            })),
          })),
        })),
      })),
    })),
    runTransaction: vi.fn(async (cb: any) => {
      const underlying = {
        get: vi.fn(async (ref: any) => {
          if (ref.company_code && ref.company_code !== 'COMP1') return { exists: false, data: () => ({}) };
          if (store.doc && ref.id === store.doc.id) return { exists: true, data: () => store.doc };
          if (store.partner && ref.id === store.partner.id) return { exists: true, data: () => store.partner };
          if (store.shipment && ref.id === store.shipment.id) return { exists: true, data: () => store.shipment };
          return { exists: false, data: () => ({}) };
        }),
        update: vi.fn((ref: any, data: any) => {
          writes++;
          if (store.doc && ref.id === store.doc.id) store.doc = { ...store.doc, ...data };
          if (store.shipment && ref.id === store.shipment.id) {
            store.shipment = { ...store.shipment, ...data };
            if (data['edi_856.status']) {
              store.shipment.edi_856 = { ...(store.shipment.edi_856 || {}), status: data['edi_856.status'] };
            }
          }
        }),
      };
      return cb(createStrictTx(underlying));
    }),
  };
  return db;
}

const baseActor = { uid: 'u1', userData: { company_code: 'COMP1', role: 'admin' } };
const basePartner = {
  id: 'p1', transport: 'PORTAL', receiver_id: 'PORTAL01', status: 'LIVE',
  mapping: {
    portal_columns: [
      { header: 'PO', source: 'po_number' },
      { header: 'SKU', source: 'partner_sku' },
      { header: 'QTY', source: 'qty' },
    ],
  },
};
const baseShipment = {
  id: 's1', shipment_no: 'SH-001', sales_order_no: 'SO-100',
  items: [{ item_id: 'it1', item_name: 'Widget', qty: 5, lots: [{ lot_number: 'L1', qty: 5 }] }],
  edi_856: { status: 'GENERATED' },
};
const baseDoc = {
  id: 'OUT856_s1', direction: 'OUT', doc_type: '856', status: 'GENERATED',
  partner_id: 'p1', shipment_id: 's1', control_no: { isa: '1' },
};
const itemMap = [{ item_id: 'it1', partner_sku: 'PARTNER-IT1', active: true }];

describe('outboundPortal unit tests', () => {
  it('Non-PORTAL partner throws 400 NOT_PORTAL', async () => {
    const db = createMockPortalDb({ doc: baseDoc, partner: { ...basePartner, transport: 'SFTP' }, shipment: baseShipment, itemMap });
    await expect(exportPortal(db, baseActor, 'OUT856_s1', 'csv')).rejects.toMatchObject({ code: 'NOT_PORTAL', status: 400 });
  });

  it('Invalid format throws 400 INVALID_FORMAT', async () => {
    const db = createMockPortalDb({ doc: baseDoc, partner: basePartner, shipment: baseShipment, itemMap });
    await expect(exportPortal(db, baseActor, 'OUT856_s1', 'pdf' as any)).rejects.toMatchObject({ code: 'INVALID_FORMAT', status: 400 });
  });

  it('CSV download: first 3 bytes UTF-8 BOM, formula prefixed with single quote', async () => {
    const formulaShipment = {
      ...baseShipment,
      sales_order_no: '=SUM(A1)',
    };
    const db = createMockPortalDb({ doc: baseDoc, partner: basePartner, shipment: formulaShipment, itemMap });
    const res = await exportPortal(db, baseActor, 'OUT856_s1', 'csv');

    expect(res.contentType).toBe('text/csv; charset=utf-8');
    expect(res.filename).toBe('PORTAL01_856_OUT856_s1.csv');
    expect(res.buffer[0]).toBe(0xef);
    expect(res.buffer[1]).toBe(0xbb);
    expect(res.buffer[2]).toBe(0xbf);

    const text = res.buffer.toString('utf8');
    expect(text).toContain("'=SUM(A1)");
    expect(text).toContain('PARTNER-IT1');
  });

  it('XLSX download: generates valid Excel buffer', async () => {
    const db = createMockPortalDb({ doc: baseDoc, partner: basePartner, shipment: baseShipment, itemMap });
    const res = await exportPortal(db, baseActor, 'OUT856_s1', 'xlsx');
    expect(res.contentType).toBe('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    expect(res.filename).toBe('PORTAL01_856_OUT856_s1.xlsx');
    // zip header PK
    expect(res.buffer[0]).toBe(0x50);
    expect(res.buffer[1]).toBe(0x4b);
  });

  it('First download on GENERATED doc: transitions to PORTAL_EXPORTED', async () => {
    const db = createMockPortalDb({ doc: { ...baseDoc, status: 'GENERATED' }, partner: basePartner, shipment: baseShipment, itemMap });
    await exportPortal(db, baseActor, 'OUT856_s1', 'csv', { nowMs: 12345 });
    expect(db.getStore().doc.status).toBe('PORTAL_EXPORTED');
    expect(db.getStore().doc.exported_at).toBe(12345);
    expect(db.getStore().doc.exported_by).toBe('u1');
    expect(db.getStore().shipment.edi_856.status).toBe('PORTAL_EXPORTED');
  });

  it('Second download on PORTAL_EXPORTED doc: status unchanged', async () => {
    const db = createMockPortalDb({ doc: { ...baseDoc, status: 'PORTAL_EXPORTED', exported_at: 1000 }, partner: basePartner, shipment: baseShipment, itemMap });
    const prevWrites = db.getWritesCount();
    await exportPortal(db, baseActor, 'OUT856_s1', 'csv', { nowMs: 2000 });
    expect(db.getStore().doc.status).toBe('PORTAL_EXPORTED');
    expect(db.getStore().doc.exported_at).toBe(1000);
    expect(db.getWritesCount()).toBe(prevWrites);
  });

  it('markPortalDone on PORTAL_EXPORTED doc: transitions to SENT (PORTAL_MANUAL)', async () => {
    const db = createMockPortalDb({ doc: { ...baseDoc, status: 'PORTAL_EXPORTED' }, partner: basePartner, shipment: baseShipment, itemMap });
    const res = await markPortalDone(db, baseActor, 'OUT856_s1', { nowMs: 5000 });
    expect(res.status).toBe('SENT');
    expect(res.sent_via).toBe('PORTAL_MANUAL');
    expect(db.getStore().doc.status).toBe('SENT');
    expect(db.getStore().doc.sent_via).toBe('PORTAL_MANUAL');
    expect(db.getStore().shipment.edi_856.status).toBe('SENT');
  });

  it('markPortalDone on GENERATED doc: throws 409 INVALID_STATUS', async () => {
    const db = createMockPortalDb({ doc: { ...baseDoc, status: 'GENERATED' }, partner: basePartner, shipment: baseShipment, itemMap });
    await expect(markPortalDone(db, baseActor, 'OUT856_s1')).rejects.toMatchObject({ code: 'INVALID_STATUS', status: 409 });
  });

  it('Isolation: different company doc throws 404, 0 writes', async () => {
    const db = createMockPortalDb({ doc: baseDoc, partner: basePartner, shipment: baseShipment, itemMap });
    const otherActor = { uid: 'u2', userData: { company_code: 'COMP_OTHER', role: 'admin' } };
    await expect(exportPortal(db, otherActor, 'OUT856_s1', 'csv')).rejects.toMatchObject({ code: 'DOCUMENT_NOT_FOUND', status: 404 });
    expect(db.getWritesCount()).toBe(0);
    await expect(markPortalDone(db, otherActor, 'OUT856_s1')).rejects.toMatchObject({ code: 'DOCUMENT_NOT_FOUND', status: 404 });
    expect(db.getWritesCount()).toBe(0);
  });
});
