import { describe, it, expect, vi } from 'vitest';
import { createStrictTx } from '@/lib/billing/testing/strictTx';
import { validateX12Envelope } from '@/lib/scm/edi/x12Envelope';
import { previewAsn, generateAsn } from './outboundService';

function buildMockDb(init: {
  shipment?: any; partner?: any; itemMap?: any[];
  docs?: Record<string, any>; payloads?: Record<string, any>; idem?: Record<string, any>;
}) {
  const store = {
    shipment: init.shipment ? { ...init.shipment } : null,
    partner: init.partner ? { ...init.partner } : null,
    itemMap: init.itemMap || [], docs: init.docs || {},
    payloads: init.payloads || {}, idem: init.idem || {},
  };
  let writeCount = 0;
  return {
    getWritesCount: () => writeCount, store,
    collection: vi.fn((cName: string) => {
      if (cName === 'Users') {
        return {
          doc: vi.fn(() => ({
            get: vi.fn(async () => ({ exists: true, data: () => ({ company_code: 'COMP_A', rank: '지점장', custom_permissions: { canManageWarehouse: true } }) })),
          })),
        };
      }
      return {
        doc: vi.fn(() => ({
          get: vi.fn(async () => ({ exists: true, data: () => ({ branch_isolation: true, rankPermissionMatrix: { canManageWarehouse: { 지점장: true } } }) })),
          collection: vi.fn((sub: string) => {
            if (sub === 'Settings') return { doc: vi.fn(() => ({ get: vi.fn(async () => ({ exists: true, data: () => ({ branch_switch: true }) })) })) };
            if (sub === 'Shipments') {
              return { doc: vi.fn((id: string) => ({ id, get: vi.fn(async () => ({ exists: Boolean(store.shipment && store.shipment.id === id), data: () => store.shipment })) })) };
            }
            if (sub === 'EdiPartners') {
              return {
                where: vi.fn((f: string, op: string, v: any) => ({
                  get: vi.fn(async () => ({ docs: store.partner && store.partner[f] === v ? [{ id: store.partner.id || 'p1', data: () => store.partner }] : [] })),
                })),
                doc: vi.fn((pId?: string) => ({
                  id: pId || 'p1',
                  collection: vi.fn(() => ({ limit: vi.fn(() => ({ get: vi.fn(async () => ({ docs: store.itemMap.map((im) => ({ id: im.partner_sku, data: () => im })) })) })) })),
                })),
              };
            }
            if (sub === 'EdiDocuments') {
              return {
                doc: vi.fn((docId: string) => ({
                  id: docId,
                  collection: vi.fn(() => ({
                    doc: vi.fn((innerId?: string) => ({ id: innerId || 'raw', docId, get: vi.fn(async () => ({ exists: Boolean(store.payloads[docId]), data: () => store.payloads[docId] })) })),
                  })),
                  get: vi.fn(async () => ({ exists: Boolean(store.docs[docId]), data: () => store.docs[docId] })),
                })),
              };
            }
            if (sub === 'System_Idempotency_Logs') {
              return { doc: vi.fn((logId: string) => ({ get: vi.fn(async () => ({ exists: Boolean(store.idem[logId]), data: () => store.idem[logId] })) })) };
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
const viewerActor = { uid: 'u_view', userData: { company_code: 'COMP_A', role: 'viewer' } };
const branchActor = { uid: 'u_br', userData: { company_code: 'COMP_A', role: 'user', rank: '팀원', branch_uid: 'BR_OTHER' } };

describe('outboundService', () => {
  const baseShipment = {
    id: 'sh_01', shipment_no: 'SHP-001', sales_order_id: 'so_01', status: 'SHIPPED',
    client_id: 'CLI_1', carrier_code: 'CJ', tracking_number: '123-456', ship_date: '2026-10-10',
    items: [{ item_id: 'it_1', item_name: 'Item 1', qty: 10, uom: 'EA' }],
  };
  const basePartner = {
    id: 'p1', client_id: 'CLI_1', sender_id: 'SENDER01', receiver_id: 'RECV01', status: 'LIVE',
    carrier_map: { CJ: 'CJGL' }, counters: { isa: 10, gs: 5, st: 2 },
  };
  const baseItemMap = [{ item_id: 'it_1', partner_sku: 'PART_SKU_1', active: true }];

  it('previewAsn returns plan and writes 0 times', async () => {
    const db = buildMockDb({ shipment: baseShipment, partner: basePartner, itemMap: baseItemMap });
    const preview = await previewAsn(db, adminActor, 'sh_01', 1000);
    expect(preview.can_generate).toBe(true);
    expect(preview.missing).toEqual([]);
    expect(preview.lines).toHaveLength(1);
    expect(db.getWritesCount()).toBe(0);
  });

  it('previewAsn rejects non-shipped shipment with 409 and 0 writes', async () => {
    const db = buildMockDb({ shipment: { ...baseShipment, status: 'READY' }, partner: basePartner });
    await expect(previewAsn(db, adminActor, 'sh_01', 1000)).rejects.toMatchObject({ status: 409, code: 'SHIPMENT_NOT_SHIPPED' });
    expect(db.getWritesCount()).toBe(0);
  });

  it('previewAsn rejects PAUSED partner with 409 and 0 writes', async () => {
    const db = buildMockDb({ shipment: baseShipment, partner: { ...basePartner, status: 'PAUSED' } });
    await expect(previewAsn(db, adminActor, 'sh_01', 1000)).rejects.toMatchObject({ status: 409, code: 'PARTNER_PAUSED' });
    expect(db.getWritesCount()).toBe(0);
  });

  it('previewAsn rejects viewer with 403 and other branch with 404', async () => {
    const db = buildMockDb({ shipment: { ...baseShipment, branch_uid: 'BR_MAIN' }, partner: basePartner });
    await expect(previewAsn(db, viewerActor, 'sh_01', 1000)).rejects.toMatchObject({ status: 403, code: 'EDI_FORBIDDEN' });
    await expect(previewAsn(db, branchActor, 'sh_01', 1000)).rejects.toMatchObject({ status: 404, code: 'SHIPMENT_NOT_FOUND' });
  });

  it('generateAsn creates document, raw payload, increments counters and validates envelope', async () => {
    const db = buildMockDb({ shipment: baseShipment, partner: basePartner, itemMap: baseItemMap });
    const preview = await previewAsn(db, adminActor, 'sh_01', 1000);
    const res = await generateAsn(db, adminActor, { shipmentId: 'sh_01', plan_hash: preview.plan_hash }, 'key_1', 1000);
    expect(res.doc_id).toBe('OUT856_sh_01');
    expect(res.control_no).toEqual({ isa: '000000011', gs: '6', st: '0003' });
    expect(db.store.docs['OUT856_sh_01'].status).toBe('GENERATED');
    expect(db.store.shipment.edi_856.doc_id).toBe('OUT856_sh_01');
    expect(db.store.partner.counters).toEqual({ isa: 11, gs: 6, st: 3 });
    expect(validateX12Envelope(db.store.payloads['OUT856_sh_01'].text).ok).toBe(true);
  });

  it('uses usageIndicator T when partner status is TEST', async () => {
    const db = buildMockDb({ shipment: baseShipment, partner: { ...basePartner, status: 'TEST' }, itemMap: baseItemMap });
    const preview = await previewAsn(db, adminActor, 'sh_01', 1000);
    await generateAsn(db, adminActor, { shipmentId: 'sh_01', plan_hash: preview.plan_hash }, 'key_test', 1000);
    expect(db.store.payloads['OUT856_sh_01'].text).toContain('*T*>~');
  });

  it('returns cached response on same idempotency key with 0 additional writes', async () => {
    const db = buildMockDb({ shipment: baseShipment, partner: basePartner, itemMap: baseItemMap });
    const preview = await previewAsn(db, adminActor, 'sh_01', 1000);
    const firstRes = await generateAsn(db, adminActor, { shipmentId: 'sh_01', plan_hash: preview.plan_hash }, 'key_dup', 1000);
    const writesAfterFirst = db.getWritesCount();
    const secondRes = await generateAsn(db, adminActor, { shipmentId: 'sh_01', plan_hash: preview.plan_hash }, 'key_dup', 1000);
    expect(secondRes).toEqual(firstRes);
    expect(db.getWritesCount()).toBe(writesAfterFirst);
  });

  it('returns existing doc if GENERATED document already exists (counter unchanged, 0 writes)', async () => {
    const db = buildMockDb({
      shipment: baseShipment, partner: basePartner, itemMap: baseItemMap,
      docs: { OUT856_sh_01: { status: 'GENERATED', control_no: { isa: '000000010', gs: '5', st: '0002' } } },
      payloads: { OUT856_sh_01: { text: 'ISA*PREVIOUS*' } },
    });
    const preview = await previewAsn(db, adminActor, 'sh_01', 1000);
    const writesBefore = db.getWritesCount();
    const res = await generateAsn(db, adminActor, { shipmentId: 'sh_01', plan_hash: preview.plan_hash }, 'diff_key', 1000);
    expect(res.doc_id).toBe('OUT856_sh_01');
    expect(res.preview_text).toBe('ISA*PREVIOUS*');
    expect(db.store.partner.counters).toEqual({ isa: 10, gs: 5, st: 2 });
    expect(db.getWritesCount()).toBe(writesBefore);
  });

  it('rejects with 409 ASN_ALREADY_SENT if document is already SENT', async () => {
    const db = buildMockDb({
      shipment: baseShipment, partner: basePartner, itemMap: baseItemMap,
      docs: { OUT856_sh_01: { status: 'SENT' } },
    });
    const preview = await previewAsn(db, adminActor, 'sh_01', 1000);
    await expect(generateAsn(db, adminActor, { shipmentId: 'sh_01', plan_hash: preview.plan_hash }, 'k_sent', 1000))
      .rejects.toMatchObject({ status: 409, code: 'ASN_ALREADY_SENT', details: { doc_id: 'OUT856_sh_01' } });
  });

  it('rejects with 409 PREVIEW_STALE when shipment changes after preview', async () => {
    const db = buildMockDb({ shipment: baseShipment, partner: basePartner, itemMap: baseItemMap });
    await expect(generateAsn(db, adminActor, { shipmentId: 'sh_01', plan_hash: 'STALE_HASH' }, 'k_stale', 1000))
      .rejects.toMatchObject({ status: 409, code: 'PREVIEW_STALE' });
  });

  it('rejects with 409 ASN_BLOCKED when missing fields exist', async () => {
    const unmappedShipment = { ...baseShipment, carrier_code: 'UNMAPPED_C' };
    const db = buildMockDb({ shipment: unmappedShipment, partner: basePartner, itemMap: baseItemMap });
    const preview = await previewAsn(db, adminActor, 'sh_01', 1000);
    expect(preview.can_generate).toBe(false);
    await expect(generateAsn(db, adminActor, { shipmentId: 'sh_01', plan_hash: preview.plan_hash }, 'k_block', 1000))
      .rejects.toMatchObject({ status: 409, code: 'ASN_BLOCKED', details: { missing: ['CARRIER_UNMAPPED'] } });
    expect(db.getWritesCount()).toBe(0);
  });
});
