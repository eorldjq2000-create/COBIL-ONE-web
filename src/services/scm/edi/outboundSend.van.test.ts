import { describe, it, expect, vi, afterEach } from 'vitest';
import { createStrictTx } from '@/lib/billing/testing/strictTx';
import { sendAsn, isProductionServer } from './outboundSend';

function createMockDb(init: { doc?: any; partner?: any; shipment?: any }) {
  let writes = 0;
  const store: Record<string, any> = {
    doc: init.doc ? { ...init.doc } : null,
    partner: init.partner ? { ...init.partner } : null,
    shipment: init.shipment ? { ...init.shipment } : { id: 's1', edi_856: { status: 'GENERATED' } },
    raw: 'ISA*00*...~ST*856*0001~...',
  };

  const db: any = {
    getWritesCount: () => writes,
    getStore: () => store,
    collection: vi.fn(() => ({
      doc: vi.fn(() => ({
        get: vi.fn(async () => ({ exists: true, data: () => ({ branch_switch: false }) })),
        collection: vi.fn((sub: string) => ({
          doc: vi.fn((docId: string) => ({
            id: docId,
            get: vi.fn(async () => {
              const map: Record<string, any> = { EdiDocuments: store.doc, Shipments: store.shipment, EdiPartners: store.partner };
              const cur = map[sub];
              return { exists: Boolean(cur && cur.id === docId), data: () => cur || {} };
            }),
            collection: vi.fn(() => ({
              doc: vi.fn(() => ({
                get: vi.fn(async () => ({ exists: Boolean(store.raw), data: () => ({ text: store.raw }) })),
              })),
            })),
          })),
        })),
      })),
    })),
    runTransaction: vi.fn(async (cb: any) => {
      const underlying = {
        get: vi.fn(async (ref: any) => {
          if (ref.id === 'raw') return { exists: Boolean(store.raw), data: () => ({ text: store.raw }) };
          const item = (store.doc && ref.id === store.doc.id)
            ? store.doc
            : (store.partner && ref.id === store.partner.id)
            ? store.partner
            : (store.shipment && ref.id === store.shipment.id)
            ? store.shipment
            : null;
          return { exists: Boolean(item), data: () => item || {} };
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

const actor = { uid: 'u1', userData: { company_code: 'COMP1', role: 'admin' } };
const vanPartner = {
  id: 'p_van',
  transport: 'VAN',
  receiver_id: 'RCV01',
  status: 'TEST',
  van: { provider: 'MOCK' },
};
const baseDoc = {
  id: 'OUT856_v1',
  direction: 'OUT',
  doc_type: '856',
  status: 'GENERATED',
  partner_id: 'p_van',
  shipment_id: 's1',
  attempts: 0,
  control_no: { isa: '100' },
};

describe('outboundSend VAN production blocking vs non-production MOCK (§EDI-1)', () => {
  const origVercelEnv = process.env.VERCEL_ENV;

  afterEach(() => {
    if (origVercelEnv !== undefined) {
      process.env.VERCEL_ENV = origVercelEnv;
    } else {
      delete process.env.VERCEL_ENV;
    }
  });

  describe('isProductionServer helper', () => {
    it('detects VERCEL_ENV=production correctly', () => {
      expect(isProductionServer({ VERCEL_ENV: 'production' })).toBe(true);
      expect(isProductionServer({ VERCEL_ENV: 'preview' })).toBe(false);
      expect(isProductionServer({ VERCEL_ENV: 'development' })).toBe(false);
    });

    it('falls back to NODE_ENV when VERCEL_ENV is undefined', () => {
      expect(isProductionServer({ NODE_ENV: 'production' })).toBe(true);
      expect(isProductionServer({ NODE_ENV: 'test' })).toBe(false);
      expect(isProductionServer({ NODE_ENV: 'development' })).toBe(false);
    });
  });

  it('운영(deps.env.VERCEL_ENV=production): VAN 전송 시 409 VAN_NOT_AVAILABLE 거부 및 쓰기 0회', async () => {
    const db = createMockDb({ doc: baseDoc, partner: vanPartner });

    await expect(
      sendAsn(db, actor, 'OUT856_v1', { env: { VERCEL_ENV: 'production' } })
    ).rejects.toMatchObject({
      status: 409,
      code: 'VAN_NOT_AVAILABLE',
    });

    expect(db.getWritesCount()).toBe(0);
    expect(db.getStore().doc.status).toBe('GENERATED');
  });

  it('운영(process.env.VERCEL_ENV=production): VAN 전송 시 409 VAN_NOT_AVAILABLE 거부', async () => {
    process.env.VERCEL_ENV = 'production';
    const db = createMockDb({ doc: baseDoc, partner: vanPartner });

    await expect(sendAsn(db, actor, 'OUT856_v1')).rejects.toMatchObject({
      status: 409,
      code: 'VAN_NOT_AVAILABLE',
    });

    expect(db.getWritesCount()).toBe(0);
  });

  it('비운영(development): VAN 전송 시 VAN_MOCK 유지, SENT 및 mock: true 반환', async () => {
    const db = createMockDb({ doc: baseDoc, partner: vanPartner });

    const res = await sendAsn(db, actor, 'OUT856_v1', { env: { VERCEL_ENV: 'development' } });
    expect(res.status).toBe('SENT');
    expect(res.mock).toBe(true);

    const store = db.getStore();
    expect(store.doc.status).toBe('SENT');
    expect(store.doc.sent_via).toBe('VAN_MOCK');
    expect(store.doc.mock).toBe(true);
    expect(store.doc.mock_receipt).toBeDefined();
    expect(store.shipment.edi_856.status).toBe('SENT');
  });

  it('비운영(preview): VAN 전송 시 VAN_MOCK 유지', async () => {
    const db = createMockDb({ doc: baseDoc, partner: vanPartner });

    const res = await sendAsn(db, actor, 'OUT856_v1', { env: { VERCEL_ENV: 'preview' } });
    expect(res.status).toBe('SENT');
    expect(res.mock).toBe(true);
    expect(db.getStore().doc.sent_via).toBe('VAN_MOCK');
  });
});
