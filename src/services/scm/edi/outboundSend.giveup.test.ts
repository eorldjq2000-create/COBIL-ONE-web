import { describe, it, expect, vi } from 'vitest';
import crypto from 'node:crypto';
import { createStrictTx } from '@/lib/billing/testing/strictTx';
import { encryptEdiSecret } from '@/lib/scm/edi/ediSecret';
import { sendAsn } from './outboundSend';

const TEST_KEY = crypto.randomBytes(32).toString('base64');
const SECRET_RAW = 'super-secret-sftp-pass';

function createStrictCommitMockDb(init: { doc?: any; shipment?: any; partner?: any }) {
  const store: Record<string, any> = {
    doc: init.doc ? { ...init.doc } : null,
    shipment: init.shipment ? { ...init.shipment } : { id: 's1', edi_856: { status: 'GENERATED' } },
    partner: init.partner ? { ...init.partner } : { id: 'p1', transport: 'VAN', receiver_id: 'RCV01', status: 'TEST' },
    raw: 'ISA*00*...~ST*856*0001~...',
    secret: { enc: encryptEdiSecret(TEST_KEY, SECRET_RAW), kind: 'password' },
    relayEnabled: true,
  };

  const committedWrites: Array<{ ref: any; data: any }> = [];

  const db: any = {
    getCommittedWrites: () => committedWrites,
    getStore: () => store,
    collection: vi.fn((col: string) => ({
      doc: vi.fn((id: string) => {
        if (col === 'system_config') {
          return {
            id,
            get: vi.fn(async () => ({
              exists: true,
              data: () => ({ edi_relay_enabled: store.relayEnabled, edi_relay_url: 'https://relay.example.com', edi_relay_hmac_secret: 'hmac-sec' }),
            })),
          };
        }
        return {
          get: vi.fn(async () => ({ exists: true, data: () => ({ branch_switch: false }) })),
          collection: vi.fn((sub: string) => ({
            doc: vi.fn((docId: string) => ({
              id: docId,
              get: vi.fn(async () => {
                const map: Record<string, any> = { EdiDocuments: store.doc, Shipments: store.shipment, EdiPartners: store.partner };
                const cur = map[sub];
                return { exists: Boolean(cur && cur.id === docId), data: () => cur || {} };
              }),
              collection: vi.fn((inner: string) => ({
                doc: vi.fn((innerId?: string) => ({
                  id: innerId || (inner === 'Payload' ? 'raw' : 'sftp'),
                  get: vi.fn(async () => {
                    if (inner === 'Payload') return { exists: Boolean(store.raw), data: () => ({ text: store.raw }) };
                    return { exists: Boolean(store.secret), data: () => store.secret || {} };
                  }),
                })),
              })),
            })),
          })),
        };
      }),
    })),
    runTransaction: vi.fn(async (cb: any) => {
      const stagedWrites: Array<{ ref: any; data: any }> = [];
      const underlying = {
        get: vi.fn(async (ref: any) => {
          if (ref.id === 'global_apis') return { exists: true, data: () => ({ edi_relay_enabled: store.relayEnabled, edi_relay_url: 'https://relay.example.com', edi_relay_hmac_secret: 'hmac-sec' }) };
          if (ref.id === 'raw') return { exists: Boolean(store.raw), data: () => ({ text: store.raw }) };
          if (ref.id === 'sftp') return { exists: Boolean(store.secret), data: () => store.secret };
          const item = (store.doc && ref.id === store.doc.id) ? store.doc : (store.partner && ref.id === store.partner.id) ? store.partner : (store.shipment && ref.id === store.shipment.id) ? store.shipment : null;
          return { exists: Boolean(item), data: () => item || {} };
        }),
        update: vi.fn((ref: any, data: any) => {
          stagedWrites.push({ ref, data });
        }),
      };
      const result = await cb(createStrictTx(underlying));
      for (const w of stagedWrites) {
        committedWrites.push(w);
        if (store.doc && w.ref.id === store.doc.id) {
          store.doc = { ...store.doc, ...w.data };
        }
        if (store.shipment && w.ref.id === store.shipment.id) {
          store.shipment = { ...store.shipment, ...w.data };
          if (w.data['edi_856.status']) {
            store.shipment.edi_856 = { ...(store.shipment.edi_856 || {}), status: w.data['edi_856.status'] };
          }
        }
      }
      return result;
    }),
  };
  return db;
}

const actor = { uid: 'u1', userData: { company_code: 'COMP1', role: 'admin' } };
const partner = { id: 'p1', transport: 'VAN', receiver_id: 'RCV01', status: 'TEST' };

describe('outboundSend GIVE_UP handling', () => {
  it('attempts >= 10 commits GIVE_UP to doc and shipment, then throws 409 GIVE_UP outside tx', async () => {
    const doc = {
      id: 'OUT856_s1', direction: 'OUT', doc_type: '856', status: 'FAILED',
      partner_id: 'p1', shipment_id: 's1', attempts: 10, control_no: { isa: '1' },
    };
    const db = createStrictCommitMockDb({ doc, partner });

    await expect(sendAsn(db, actor, 'OUT856_s1')).rejects.toMatchObject({
      status: 409,
      code: 'GIVE_UP',
    });

    // Verify committed writes:
    const writes = db.getCommittedWrites();
    expect(writes.length).toBeGreaterThan(0);
    const store = db.getStore();
    expect(store.doc.status).toBe('GIVE_UP');
    expect(store.shipment.edi_856.status).toBe('GIVE_UP');
  });

  it('re-sending an already GIVE_UP doc throws 409 GIVE_UP with 0 writes', async () => {
    const doc = {
      id: 'OUT856_s1', direction: 'OUT', doc_type: '856', status: 'GIVE_UP',
      partner_id: 'p1', shipment_id: 's1', attempts: 10, control_no: { isa: '1' },
    };
    const db = createStrictCommitMockDb({ doc, partner });

    await expect(sendAsn(db, actor, 'OUT856_s1')).rejects.toMatchObject({
      status: 409,
      code: 'GIVE_UP',
    });

    expect(db.getCommittedWrites()).toHaveLength(0);
  });

  it('attempts = 9 proceeds normally without giveUp, advancing attempts to 10 and setting SENDING', async () => {
    const doc = {
      id: 'OUT856_s1', direction: 'OUT', doc_type: '856', status: 'FAILED',
      partner_id: 'p1', shipment_id: 's1', attempts: 9, control_no: { isa: '1' },
    };
    const db = createStrictCommitMockDb({ doc, partner });

    const result = await sendAsn(db, actor, 'OUT856_s1');
    expect(result.status).toBe('SENT');
    expect(result.attempts).toBe(10);

    const store = db.getStore();
    expect(store.doc.status).toBe('SENT');
    expect(store.doc.attempts).toBe(10);
  });
});
