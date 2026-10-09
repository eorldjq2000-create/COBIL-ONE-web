import crypto from 'node:crypto';
import { describe, it, expect, vi } from 'vitest';
import { createStrictTx } from '@/lib/billing/testing/strictTx';
import { nextPartnerStatus } from '@/lib/scm/edi/partnerStatus';
import { putSecret, deleteSecret, testConnection } from './partnerSecretService';
import { EdiServiceError } from './partnerService';

const secretKeyB64 = crypto.randomBytes(32).toString('base64');
const allowedHosts = 'relay.cobil.net';
const actor = { uid: 'u1', userData: { company_code: 'COMP_A', role: 'admin', branch_uid: 'HQ' } };

function buildMockDb(initial: { partner?: any; secret?: any; globalApis?: any; company?: any }) {
  let partner = initial.partner ? { ...initial.partner } : null;
  let secret = initial.secret ? { ...initial.secret } : null;
  const globalApis = initial.globalApis ?? {
    edi_relay_enabled: true,
    edi_relay_url: 'https://relay.cobil.net',
    edi_relay_hmac_secret: 'hmac-secret-123',
  };
  const company = initial.company ?? { branch_isolation: false };

  const db: any = {
    _writes: [] as Array<{ type: string; path: string; data?: any }>,
    _getPartner: () => partner,
    _getSecret: () => secret,
    collection: (c: string) => ({
      doc: (docId: string) => {
        if (c === 'system_config' && docId === 'global_apis') {
          return { get: async () => ({ exists: Boolean(globalApis), data: () => globalApis }) };
        }
        if (c === 'Companies') {
          return {
            get: async () => ({ exists: true, data: () => company }),
            collection: (sub: string) => ({
              doc: (pId: string) => ({
                id: pId,
                path: `Companies/COMP_A/EdiPartners/${pId}`,
                get: async () => ({ exists: Boolean(partner), data: () => partner }),
                collection: (sub2: string) => ({
                  doc: (sId: string) => ({
                    id: sId,
                    path: `Companies/COMP_A/EdiPartners/${pId}/Secrets/${sId}`,
                    get: async () => ({ exists: Boolean(secret), data: () => secret }),
                  }),
                }),
              }),
            }),
          };
        }
        return { get: async () => ({ exists: false, data: () => ({}) }) };
      },
    }),
    runTransaction: async (cb: (tx: any) => Promise<any>) => {
      const underlying = {
        get: async (ref: any) => ref.get(),
        set: (ref: any, data: any) => {
          db._writes.push({ type: 'set', path: ref.path, data });
          if (ref.path.includes('/Secrets/')) secret = { ...data };
          else if (ref.path.includes('/EdiPartners/')) partner = { ...data };
        },
        update: (ref: any, data: any) => {
          db._writes.push({ type: 'update', path: ref.path, data });
          if (ref.path.includes('/EdiPartners/')) partner = { ...partner, ...data };
        },
        delete: (ref: any) => {
          db._writes.push({ type: 'delete', path: ref.path });
          if (ref.path.includes('/Secrets/')) secret = null;
        },
      };
      return cb(createStrictTx(underlying));
    },
  };
  return db;
}

describe('partnerSecretService', () => {
  it('putSecret rejects missing key (503) and invalid format (400) with 0 writes', async () => {
    const db = buildMockDb({ partner: { id: 'p1', rev: 1, branch_uid: 'HQ' } });
    await expect(putSecret(db, actor, 'p1', { kind: 'password', value: 'secret' }, { secretKeyB64: '' }))
      .rejects.toThrowError(EdiServiceError);
    await expect(putSecret(db, actor, 'p1', { kind: 'password', value: '' }, { secretKeyB64 }))
      .rejects.toThrowError(EdiServiceError);
    await expect(putSecret(db, actor, 'p1', { kind: 'private_key', value: 'bad_key' }, { secretKeyB64 }))
      .rejects.toThrowError(EdiServiceError);
    expect(db._writes.length).toBe(0);
  });

  it('putSecret saves encrypted envelope, increments rev, and omits secret value', async () => {
    const db = buildMockDb({ partner: { id: 'p1', rev: 1, branch_uid: 'HQ' } });
    const res = await putSecret(db, actor, 'p1', { kind: 'password', value: 'plain-secret-123' }, { secretKeyB64, nowMs: 1000 });

    expect(res).toEqual({ has_secret: true, secret_set_at: 1000 });
    expect((res as any).value).toBeUndefined();

    const storedSecret = db._getSecret();
    expect(storedSecret.enc).toBeTruthy();
    expect(storedSecret.enc).not.toContain('plain-secret-123');

    const updatedPartner = db._getPartner();
    expect(updatedPartner.has_secret).toBe(true);
    expect(updatedPartner.rev).toBe(2);
  });

  it('deleteSecret deletes secret doc and pauses LIVE partner', async () => {
    const dbLive = buildMockDb({
      partner: { id: 'p1', rev: 2, status: 'LIVE', has_secret: true, branch_uid: 'HQ' },
      secret: { enc: 'encrypted', kv: 1 },
    });
    const resLive = await deleteSecret(dbLive, actor, 'p1', 2000);
    expect(resLive).toEqual({ has_secret: false, paused: true });
    expect(dbLive._getSecret()).toBeNull();
    expect(dbLive._getPartner().status).toBe('PAUSED');
    expect(dbLive._getPartner().rev).toBe(3);

    const dbTest = buildMockDb({
      partner: { id: 'p2', rev: 1, status: 'TEST', has_secret: true, branch_uid: 'HQ' },
      secret: { enc: 'encrypted', kv: 1 },
    });
    const resTest = await deleteSecret(dbTest, actor, 'p2', 2000);
    expect(resTest).toEqual({ has_secret: false, paused: false });
    expect(dbTest._getPartner().status).toBe('TEST');
  });

  it('testConnection validates prerequisites before calling relay', async () => {
    const dbNotSftp = buildMockDb({ partner: { id: 'p1', transport: 'PORTAL', branch_uid: 'HQ' } });
    await expect(testConnection(dbNotSftp, actor, 'p1')).rejects.toThrowError(EdiServiceError);

    const dbNoRelay = buildMockDb({
      partner: { id: 'p1', transport: 'SFTP', branch_uid: 'HQ' },
      globalApis: { edi_relay_enabled: false },
    });
    await expect(testConnection(dbNoRelay, actor, 'p1')).rejects.toThrowError(EdiServiceError);

    const dbNoSecret = buildMockDb({
      partner: { id: 'p1', transport: 'SFTP', branch_uid: 'HQ' },
    });
    await expect(testConnection(dbNoSecret, actor, 'p1')).rejects.toThrowError(EdiServiceError);
  });

  it('testConnection performs roundtrip decryption, records last_test, and enables TO_TEST', async () => {
    const db = buildMockDb({
      partner: {
        id: 'p1', transport: 'SFTP', status: 'SETUP', rev: 3, branch_uid: 'HQ',
        sftp: { host: 'sftp.client.com', port: 22, user: 'testuser' },
      },
    });
    await putSecret(db, actor, 'p1', { kind: 'password', value: 'sftp-pass-xyz' }, { secretKeyB64, nowMs: 1000 });

    let receivedConnSecret: string | undefined;
    const mockFetch = vi.fn(async (_url: string, init?: RequestInit) => {
      const body = JSON.parse(init?.body as string);
      receivedConnSecret = body.conn.secret;
      return new Response(JSON.stringify({ ok: true, code: 'OK' }), { status: 200 });
    });

    const testRes = await testConnection(db, actor, 'p1', {
      envSecretKeyB64: secretKeyB64,
      allowedHostsCsv: allowedHosts,
      fetchFn: mockFetch as any,
      nowMs: 3000,
    });

    expect(testRes).toEqual({ ok: true, code: 'OK' });
    expect(receivedConnSecret).toBe('sftp-pass-xyz');

    const updatedPartner = db._getPartner();
    expect(updatedPartner.last_test).toEqual({ at: 3000, ok: true, code: 'OK' });
    expect(updatedPartner.rev).toBe(4);
    expect(nextPartnerStatus(updatedPartner, 'TO_TEST')).toBe('TEST');
  });

  it('testConnection handles relay failure with 502 without modifying last_test', async () => {
    const db = buildMockDb({
      partner: { id: 'p1', transport: 'SFTP', rev: 1, branch_uid: 'HQ' },
    });
    await putSecret(db, actor, 'p1', { kind: 'password', value: 'pass' }, { secretKeyB64 });

    const mockFetch500 = vi.fn(async () => new Response('error', { status: 500 }));
    await expect(testConnection(db, actor, 'p1', {
      envSecretKeyB64: secretKeyB64,
      allowedHostsCsv: allowedHosts,
      fetchFn: mockFetch500 as any,
    })).rejects.toThrowError(EdiServiceError);

    expect(db._getPartner().last_test).toBeUndefined();
  });
});
