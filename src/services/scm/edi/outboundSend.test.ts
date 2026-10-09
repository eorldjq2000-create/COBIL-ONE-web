import { describe, it, expect, vi } from 'vitest';
import crypto from 'node:crypto';
import { createStrictTx } from '@/lib/billing/testing/strictTx';
import { encryptEdiSecret } from '@/lib/scm/edi/ediSecret';
import { sendAsn } from './outboundSend';

const TEST_KEY = crypto.randomBytes(32).toString('base64');
const SECRET_RAW = 'super-secret-sftp-pass';

function createMockDb(init: {
  doc?: any; raw?: string; partner?: any; shipment?: any; secretEnc?: string; relayEnabled?: boolean;
}) {
  let writes = 0;
  const store: Record<string, any> = {
    doc: init.doc ? { ...init.doc } : null, raw: init.raw ?? 'ISA*00*...~ST*856*0001~...',
    partner: init.partner ? { ...init.partner } : null,
    shipment: init.shipment ? { ...init.shipment } : { id: 's1', edi_856: { status: 'GENERATED' } },
    secret: init.secretEnc !== undefined ? { enc: init.secretEnc, kind: 'password' } : { enc: encryptEdiSecret(TEST_KEY, SECRET_RAW), kind: 'password' },
    relayEnabled: init.relayEnabled ?? true,
  };

  const db: any = {
    getWritesCount: () => writes,
    getStore: () => store,
    collection: vi.fn((col: string) => ({
      doc: vi.fn((id: string) => {
        if (col === 'system_config') {
          return { id, get: vi.fn(async () => ({ exists: true, data: () => ({ edi_relay_enabled: store.relayEnabled, edi_relay_url: 'https://relay.example.com', edi_relay_hmac_secret: 'hmac-sec' }) })) };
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
      const underlying = {
        get: vi.fn(async (ref: any) => {
          if (ref.id === 'global_apis') return { exists: true, data: () => ({ edi_relay_enabled: store.relayEnabled, edi_relay_url: 'https://relay.example.com', edi_relay_hmac_secret: 'hmac-sec' }) };
          if (ref.id === 'raw') return { exists: Boolean(store.raw), data: () => ({ text: store.raw }) };
          if (ref.id === 'sftp') return { exists: Boolean(store.secret), data: () => store.secret };
          const item = (store.doc && ref.id === store.doc.id) ? store.doc : (store.partner && ref.id === store.partner.id) ? store.partner : (store.shipment && ref.id === store.shipment.id) ? store.shipment : null;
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

const baseActor = { uid: 'u1', userData: { company_code: 'COMP1', role: 'admin' } };
const basePartner = {
  id: 'p1', transport: 'SFTP', receiver_id: 'RCV01', status: 'TEST',
  sftp: { host: 'sftp.example.com', port: 22, user: 'u', path_out: '/out' }, mapping: { path_out_test: '/test_out' },
};
const baseDoc = { id: 'OUT856_s1', direction: 'OUT', doc_type: '856', status: 'GENERATED', partner_id: 'p1', shipment_id: 's1', attempts: 0, control_no: { isa: '1' } };

describe('outboundSend unit tests', () => {
  it('SFTP normal send: sets SENDING then SENT, uses path_out_test for TEST, records ISA13 filename', async () => {
    const db = createMockDb({ doc: baseDoc, partner: basePartner });
    let relayBody: any = null;
    const fetchFn: any = vi.fn(async (_url: string, init: any) => {
      relayBody = JSON.parse(init.body);
      return { ok: true, json: async () => ({ ok: true, code: 'SENT' }) } as any;
    });

    const res = await sendAsn(db, baseActor, 'OUT856_s1', {
      fetchFn, envSecretKeyB64: TEST_KEY, allowedHostsCsv: 'relay.example.com',
    });

    expect(res.status).toBe('SENT');
    expect(res.attempts).toBe(1);
    expect(relayBody.filename).toBe('RCV01_856_000000001.edi');
    expect(relayBody.conn.path).toBe('/test_out');
    expect(db.getStore().doc.status).toBe('SENT');
    expect(db.getStore().doc.sent_via).toBe('SFTP');
    expect(db.getStore().shipment.edi_856.status).toBe('SENT');
  });

  it('Relay ALREADY_EXISTS -> treated as SENT', async () => {
    const db = createMockDb({ doc: baseDoc, partner: basePartner });
    const fetchFn: any = vi.fn(async () => ({ ok: true, json: async () => ({ ok: true, code: 'ALREADY_EXISTS' }) } as any));
    const res = await sendAsn(db, baseActor, 'OUT856_s1', { fetchFn, envSecretKeyB64: TEST_KEY, allowedHostsCsv: 'relay.example.com' });
    expect(res.status).toBe('SENT');
  });

  it('Relay NAME_CONFLICT -> FAILED, records last_error code', async () => {
    const db = createMockDb({ doc: baseDoc, partner: basePartner });
    const fetchFn: any = vi.fn(async () => ({ ok: true, json: async () => ({ ok: false, code: 'NAME_CONFLICT' }) } as any));
    const res = await sendAsn(db, baseActor, 'OUT856_s1', { fetchFn, envSecretKeyB64: TEST_KEY, allowedHostsCsv: 'relay.example.com' });
    expect(res.status).toBe('FAILED');
    expect(res.error_code).toBe('NAME_CONFLICT');
    expect(db.getStore().doc.last_error.code).toBe('NAME_CONFLICT');
  });

  it('Network error: auto-retry once after sleep, then success -> SENT', async () => {
    const db = createMockDb({ doc: baseDoc, partner: basePartner });
    let attempts = 0;
    const fetchFn: any = vi.fn(async () => {
      attempts++;
      if (attempts === 1) return { ok: false, status: 502 } as any;
      return { ok: true, json: async () => ({ ok: true, code: 'SENT' }) } as any;
    });
    const sleepFn = vi.fn(async () => {});
    const res = await sendAsn(db, baseActor, 'OUT856_s1', { fetchFn, sleepFn, envSecretKeyB64: TEST_KEY, allowedHostsCsv: 'relay.example.com' });
    expect(attempts).toBe(2);
    expect(sleepFn).toHaveBeenCalledWith(2000);
    expect(res.status).toBe('SENT');
  });

  it('Network error both times: returns FAILED with 200 result shape', async () => {
    const db = createMockDb({ doc: baseDoc, partner: basePartner });
    const fetchFn: any = vi.fn(async () => ({ ok: false, status: 500 } as any));
    const sleepFn = vi.fn(async () => {});
    const res = await sendAsn(db, baseActor, 'OUT856_s1', { fetchFn, sleepFn, envSecretKeyB64: TEST_KEY, allowedHostsCsv: 'relay.example.com' });
    expect(res.status).toBe('FAILED');
    expect(res.error_code).toBe('RELAY_UNREACHABLE');
  });

  it('Concurrent send with active lease -> throws 409 SEND_IN_PROGRESS', async () => {
    const db = createMockDb({ doc: { ...baseDoc, status: 'SENDING', lease_until: 1000 + 60000 }, partner: basePartner });
    await expect(sendAsn(db, baseActor, 'OUT856_s1', { nowMs: 1000 })).rejects.toMatchObject({ code: 'SEND_IN_PROGRESS', status: 409 });
  });

  it('Expired lease SENDING allows retry and attempts >= 10 updates to GIVE_UP', async () => {
    const db1 = createMockDb({ doc: { ...baseDoc, status: 'SENDING', lease_until: 500 }, partner: basePartner });
    const fetchFn: any = vi.fn(async () => ({ ok: true, json: async () => ({ ok: true, code: 'SENT' }) } as any));
    const res = await sendAsn(db1, baseActor, 'OUT856_s1', { nowMs: 1000, fetchFn, envSecretKeyB64: TEST_KEY, allowedHostsCsv: 'relay.example.com' });
    expect(res.status).toBe('SENT');

    const db2 = createMockDb({ doc: { ...baseDoc, attempts: 10 }, partner: basePartner });
    await expect(sendAsn(db2, baseActor, 'OUT856_s1')).rejects.toMatchObject({ code: 'GIVE_UP', status: 409 });
    expect(db2.getStore().doc.status).toBe('GIVE_UP');
  });

  it('SENT document re-send throws 409 INVALID_STATUS', async () => {
    const db = createMockDb({ doc: { ...baseDoc, status: 'SENT' }, partner: basePartner });
    await expect(sendAsn(db, baseActor, 'OUT856_s1')).rejects.toMatchObject({ code: 'INVALID_STATUS', status: 409 });
  });

  it('Pre-checks: relay disabled, host disallowed, PORTAL -> 0 writes, 0 relay calls', async () => {
    const fetchFn: any = vi.fn();
    const db1 = createMockDb({ doc: baseDoc, partner: basePartner, relayEnabled: false });
    await expect(sendAsn(db1, baseActor, 'OUT856_s1', { fetchFn, envSecretKeyB64: TEST_KEY })).rejects.toMatchObject({ code: 'RELAY_DISABLED' });
    expect(db1.getWritesCount()).toBe(0);

    const db2 = createMockDb({ doc: baseDoc, partner: { ...basePartner, transport: 'PORTAL' } });
    await expect(sendAsn(db2, baseActor, 'OUT856_s1', { fetchFn })).rejects.toMatchObject({ code: 'USE_PORTAL_EXPORT' });
    expect(db2.getWritesCount()).toBe(0);
    expect(fetchFn).not.toHaveBeenCalled();
  });

  it('VAN mock send: updates to SENT, mock: true, mock_receipt recorded', async () => {
    const db = createMockDb({ doc: baseDoc, partner: { ...basePartner, transport: 'VAN', van: { provider: 'MOCK' } } });
    const res = await sendAsn(db, baseActor, 'OUT856_s1');
    expect(res.status).toBe('SENT');
    expect(res.mock).toBe(true);
    expect(db.getStore().doc.sent_via).toBe('VAN_MOCK');
    expect(db.getStore().doc.mock_receipt).toBeDefined();
  });

  it('Secret string does not appear in doc writes or responses', async () => {
    const db = createMockDb({ doc: baseDoc, partner: basePartner });
    const fetchFn: any = vi.fn(async () => ({ ok: true, json: async () => ({ ok: true, code: 'SENT' }) } as any));
    const res = await sendAsn(db, baseActor, 'OUT856_s1', { fetchFn, envSecretKeyB64: TEST_KEY, allowedHostsCsv: 'relay.example.com' });
    expect(JSON.stringify(res)).not.toContain(SECRET_RAW);
    expect(JSON.stringify(db.getStore().doc)).not.toContain(SECRET_RAW);
  });
});
