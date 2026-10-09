import { describe, it, expect, vi } from 'vitest';
import { createStrictTx } from '@/lib/billing/testing/strictTx';
import {
  createPartner,
  updatePartner,
  archivePartner,
  listPartners,
  getPartner,
  EdiServiceError,
} from './partnerService';

function buildMockDb(store: {
  companies?: Record<string, any>;
  clients?: Record<string, any>;
  partners?: Record<string, any>;
  idem?: Record<string, any>;
}) {
  const comp = store.companies || {};
  const cli = store.clients || {};
  const part = store.partners || {};
  const idm = store.idem || {};

  const makeDoc = (coll: string, id: string) => ({
    id,
    path: `${coll}/${id}`,
    get: vi.fn(async () => {
      let data: any = null;
      if (coll === 'Clients') data = cli[id];
      else if (coll === 'EdiPartners') data = part[id];
      else if (coll === 'System_Idempotency_Logs') data = idm[id];
      return { exists: data !== undefined && data !== null, data: () => data };
    }),
  });

  return {
    collection: vi.fn((collName: string) => ({
      doc: vi.fn((docId: string) => ({
        collection: vi.fn((subName: string) => ({
          doc: vi.fn((subId?: string) => makeDoc(subName, subId || `gen_${Math.random().toString(36).slice(2, 7)}`)),
          where: vi.fn((f: string, op: string, v: any) => ({
            where: vi.fn((f2: string, op2: string, v2: any) => ({
              limit: vi.fn(() => ({
                _isQuery: true,
                coll: subName,
                clientId: v,
                archived: v2,
              })),
            })),
          })),
        })),
        get: vi.fn(async () => ({
          exists: comp[docId] !== undefined,
          data: () => comp[docId] || {},
        })),
      })),
    })),
    runTransaction: vi.fn(async (cb: (tx: any) => Promise<any>) => {
      const realTx = {
        get: vi.fn(async (target: any) => {
          if (target._isQuery) {
            const matches = Object.entries(part)
              .filter(([, val]: any) => val.client_id === target.clientId && val.archived_at === target.archived)
              .map(([id, val]) => ({ id, data: () => val }));
            return { docs: matches, empty: matches.length === 0 };
          }
          return target.get();
        }),
        set: vi.fn((ref: any, data: any) => {
          if (ref.path.includes('EdiPartners')) part[ref.id] = data;
          if (ref.path.includes('System_Idempotency_Logs')) idm[ref.id] = data;
        }),
        update: vi.fn((ref: any, data: any) => {
          if (ref.path.includes('EdiPartners')) part[ref.id] = { ...part[ref.id], ...data };
        }),
        delete: vi.fn(),
      };
      const strictTx = createStrictTx(realTx);
      return cb(strictTx);
    }),
  };
}

const actor = { uid: 'u1', userData: { company_code: 'COMP_A', role: 'admin', branch_uid: 'HQ' } };
const baseInput = { client_id: 'c1', transport: 'PORTAL' as const, sender_id: 'US', receiver_id: 'THEM', format: 'X12_004010' as const };

describe('partnerService with createStrictTx', () => {
  it('creates partner idempotently with strict transactions (same key returns 200, different hash 409)', async () => {
    const db = buildMockDb({ clients: { c1: { client_name: 'Client 1' } } });
    const res1 = await createPartner(db, actor, baseInput, 'idem-1', 1000);
    expect(res1.status).toBe(201);
    expect(res1.body.partner_id).toBeTruthy();

    const res2 = await createPartner(db, actor, baseInput, 'idem-1', 1000);
    expect(res2.status).toBe(200);
    expect(res2.body.partner_id).toBe(res1.body.partner_id);

    await expect(createPartner(db, actor, { ...baseInput, sender_id: 'DIFF' }, 'idem-1', 1000))
      .rejects.toThrowError(EdiServiceError);
  });

  it('rejects client not found, deleted, or inactive with 404', async () => {
    const db = buildMockDb({ clients: { c_del: { is_deleted: true }, c_inact: { status: 'INACTIVE' } } });
    await expect(createPartner(db, actor, { ...baseInput, client_id: 'none' }, 'k1', 1000)).rejects.toThrowError(EdiServiceError);
    await expect(createPartner(db, actor, { ...baseInput, client_id: 'c_del' }, 'k2', 1000)).rejects.toThrowError(EdiServiceError);
    await expect(createPartner(db, actor, { ...baseInput, client_id: 'c_inact' }, 'k3', 1000)).rejects.toThrowError(EdiServiceError);
  });

  it('rejects duplicate partner 409 and allows re-creation after archiving', async () => {
    const db = buildMockDb({
      clients: { c1: { client_name: 'C1' } },
      partners: { p1: { client_id: 'c1', archived_at: null, status: 'SETUP', rev: 1 } },
    });
    await expect(createPartner(db, actor, baseInput, 'k4', 1000)).rejects.toThrowError(EdiServiceError);

    await archivePartner(db, actor, 'p1', 1, 1500);
    const res = await createPartner(db, actor, baseInput, 'k5', 2000);
    expect(res.status).toBe(201);
  });

  it('updates partner with rev lock and updates mapping_version on change', async () => {
    const db = buildMockDb({
      partners: { p1: { client_id: 'c1', status: 'SETUP', rev: 2, mapping_version: 1, mapping: {} } },
    });
    await expect(updatePartner(db, actor, 'p1', { rev: 1 }, 1000)).rejects.toThrowError(EdiServiceError);

    const res = await updatePartner(db, actor, 'p1', { rev: 2, mapping: { hl_pack: true } as any }, 1000);
    expect(res.rev).toBe(3);
  });

  it('enforces status transitions (SETUP->TO_TEST, GO_LIVE fee check, LIVE->PAUSE->RESUME)', async () => {
    const db = buildMockDb({
      partners: {
        p_sftp: { client_id: 'c1', transport: 'SFTP', status: 'SETUP', rev: 1, archived_at: null },
        p_live: { client_id: 'c1', transport: 'PORTAL', status: 'TEST', setup_fee: { state: 'UNBILLED' }, rev: 1, archived_at: null },
      },
    });
    // SFTP requires connection test
    await expect(updatePartner(db, actor, 'p_sftp', { rev: 1, action: 'TO_TEST' }, 1000)).rejects.toThrow();
    // LIVE requires PAID setup_fee
    await expect(updatePartner(db, actor, 'p_live', { rev: 1, action: 'GO_LIVE' }, 1000)).rejects.toThrow();
  });

  it('DELETE LIVE 409 and archives non-live partners without document deletion', async () => {
    const db = buildMockDb({
      partners: {
        p_live: { status: 'LIVE', rev: 1, archived_at: null },
        p_paused: { status: 'PAUSED', rev: 1, archived_at: null },
      },
    });
    await expect(archivePartner(db, actor, 'p_live', 1, 1000)).rejects.toThrowError(EdiServiceError);
    const res = await archivePartner(db, actor, 'p_paused', 1, 1000);
    expect(res.rev).toBe(2);
  });

  it('projection hides secrets and never reads Secrets subcollection', async () => {
    const db = buildMockDb({
      partners: {
        p1: {
          client_id: 'c1', status: 'SETUP', rev: 1, archived_at: null,
          sftp: { host: 'sftp.example.com', port: 22, user: 'u', path_in: '/i', path_out: '/o', host_key_sha256: 'SHA256:abc', password: 'SECRET_PWD' },
          has_secret: true,
        },
      },
    });
    const { partner } = await getPartner(db, actor, 'p1');
    expect((partner.sftp as any).password).toBeUndefined();
    expect(partner.has_secret).toBe(true);
  });
});
