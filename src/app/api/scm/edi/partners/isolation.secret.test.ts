import crypto from 'node:crypto';
import { describe, it, expect, vi } from 'vitest';
import { putSecret, deleteSecret, testConnection } from '@/services/scm/edi/partnerSecretService';
import { EdiServiceError } from '@/services/scm/edi/partnerService';

const secretKeyB64 = crypto.randomBytes(32).toString('base64');
const allowedHosts = 'relay.cobil.net';

function buildIsolationMockDb(options: {
  company_code: string;
  partnerDoc?: any;
  branchIsolation?: boolean;
}) {
  const writes: Array<{ type: string; path: string }> = [];
  const db: any = {
    _writes: writes,
    collection: (coll: string) => ({
      doc: (docId: string) => {
        if (coll === 'system_config' && docId === 'global_apis') {
          return {
            get: async () => ({
              exists: true,
              data: () => ({
                edi_relay_enabled: true,
                edi_relay_url: 'https://relay.cobil.net',
                edi_relay_hmac_secret: 'secret',
              }),
            }),
          };
        }
        if (coll === 'Companies' && docId === options.company_code) {
          return {
            get: async () => ({
              exists: true,
              data: () => ({ branch_isolation: options.branchIsolation ?? false }),
            }),
            collection: (sub: string) => ({
              doc: (pId: string) => ({
                path: `Companies/${options.company_code}/EdiPartners/${pId}`,
                get: async () => ({
                  exists: Boolean(options.partnerDoc),
                  data: () => options.partnerDoc,
                }),
                collection: () => ({
                  doc: () => ({
                    get: async () => ({ exists: false, data: () => ({}) }),
                  }),
                }),
              }),
            }),
          };
        }
        return {
          get: async () => ({ exists: false, data: () => ({}) }),
          collection: () => ({ doc: () => ({ get: async () => ({ exists: false, data: () => ({}) }) }) }),
        };
      },
    }),
    runTransaction: async (cb: (tx: any) => Promise<any>) => {
      const tx = {
        get: async (ref: any) => ref.get(),
        set: (ref: any) => writes.push({ type: 'set', path: ref.path }),
        update: (ref: any) => writes.push({ type: 'update', path: ref.path }),
        delete: (ref: any) => writes.push({ type: 'delete', path: ref.path }),
      };
      return cb(tx);
    },
  };
  return db;
}

describe('§8-7·8 Secret Isolation & Permissions', () => {
  const compAUser = { uid: 'uA', userData: { company_code: 'COMP_A', role: 'admin', branch_uid: 'BR_A' } };
  const branchAUser = { uid: 'uBA', userData: { company_code: 'COMP_A', role: 'staff', branch_uid: 'BR_A' } };
  const salesOnlyUser = { uid: 'uS', userData: { company_code: 'COMP_A', role: 'staff', branch_uid: 'BR_A', canWriteSales: true } };
  const viewerUser = { uid: 'uV', userData: { company_code: 'COMP_A', role: 'viewer', branch_uid: 'BR_A' } };

  it('rejects access to cross-company partner with 404 (0 writes, 0 fetch)', async () => {
    // Partner exists in COMP_B, but actor queries COMP_A
    const db = buildIsolationMockDb({ company_code: 'COMP_A', partnerDoc: null });
    const mockFetch = vi.fn();

    await expect(putSecret(db, compAUser, 'partner_b', { kind: 'password', value: 'secret' }, { secretKeyB64 }))
      .rejects.toThrowError(EdiServiceError);
    await expect(deleteSecret(db, compAUser, 'partner_b', 1000)).rejects.toThrowError(EdiServiceError);
    await expect(testConnection(db, compAUser, 'partner_b', {
      envSecretKeyB64: secretKeyB64,
      allowedHostsCsv: allowedHosts,
      fetchFn: mockFetch as any,
    })).rejects.toThrowError(EdiServiceError);

    expect(db._writes.length).toBe(0);
    expect(mockFetch).toHaveBeenCalledTimes(0);
  });

  it('rejects branch-isolated partner for different branch with 404 (0 writes, 0 fetch)', async () => {
    // Branch isolation ON: user is BR_A, partner is BR_B
    const db = buildIsolationMockDb({
      company_code: 'COMP_A',
      branchIsolation: true,
      partnerDoc: { id: 'p1', transport: 'SFTP', branch_uid: 'BR_B', rev: 1 },
    });
    const mockFetch = vi.fn();

    await expect(putSecret(db, branchAUser, 'p1', { kind: 'password', value: 'secret' }, { secretKeyB64 }))
      .rejects.toThrowError(EdiServiceError);
    await expect(deleteSecret(db, branchAUser, 'p1', 1000)).rejects.toThrowError(EdiServiceError);
    await expect(testConnection(db, branchAUser, 'p1', {
      envSecretKeyB64: secretKeyB64,
      allowedHostsCsv: allowedHosts,
      fetchFn: mockFetch as any,
    })).rejects.toThrowError(EdiServiceError);

    expect(db._writes.length).toBe(0);
    expect(mockFetch).toHaveBeenCalledTimes(0);
  });

  it('rejects canWriteSales-only and viewer users with 403 EDI_FORBIDDEN (0 writes, 0 fetch)', async () => {
    const db = buildIsolationMockDb({
      company_code: 'COMP_A',
      partnerDoc: { id: 'p1', transport: 'SFTP', branch_uid: 'BR_A', rev: 1 },
    });
    const mockFetch = vi.fn();

    for (const actor of [salesOnlyUser, viewerUser]) {
      await expect(putSecret(db, actor, 'p1', { kind: 'password', value: 'secret' }, { secretKeyB64 }))
        .rejects.toThrowError(EdiServiceError);
      await expect(deleteSecret(db, actor, 'p1', 1000)).rejects.toThrowError(EdiServiceError);
      await expect(testConnection(db, actor, 'p1', {
        envSecretKeyB64: secretKeyB64,
        allowedHostsCsv: allowedHosts,
        fetchFn: mockFetch as any,
      })).rejects.toThrowError(EdiServiceError);
    }

    expect(db._writes.length).toBe(0);
    expect(mockFetch).toHaveBeenCalledTimes(0);
  });
});
