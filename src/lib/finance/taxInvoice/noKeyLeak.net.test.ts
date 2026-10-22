import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createPopbillTransport } from './popbillTransport';
import { createPopbillProvider } from './popbillProvider';
import { makeFakeFetch } from './popbillFakeFetch';
import { buildTaxProvider } from './providerFactory.server';
import { encryptSecret } from './taxCrypto';

function createMockDb(docData: Record<string, unknown> | null) {
  return {
    collection: (_name: string) => ({
      doc: (_id: string) => ({
        get: async () => (docData === null ? { exists: false, data: () => undefined } : { exists: true, data: () => docData }),
      }),
    }),
  };
}

describe('noKeyLeak.net - strict key & token leakage prevention', () => {
  const secretKey = Buffer.from('super-secret-key-32-bytes-long!').toString('base64');
  const linkId = 'SECRET_LINK_ID_XYZ';
  const token = 'session-token-secret-12345';
  const secretA = 'a'.repeat(32);
  const baseEnv = { POPBILL_KEY_ENCRYPTION_VERSION: '1', POPBILL_KEY_ENCRYPTION_SECRET: secretA };
  const envelope = encryptSecret(secretKey, baseEnv);
  const corp = '1234567890';
  const secrets = [secretKey, linkId, token, envelope];

  let consoleSpies: any[] = [];

  beforeEach(() => {
    consoleSpies = [
      vi.spyOn(console, 'log'),
      vi.spyOn(console, 'error'),
      vi.spyOn(console, 'warn'),
      vi.spyOn(console, 'info'),
      vi.spyOn(console, 'debug'),
    ];
  });

  afterEach(() => {
    consoleSpies.forEach((s) => s.mockRestore());
  });

  it('ensures no secrets in return values, thrown errors, console calls, or main body', async () => {
    const errorResponses = [
      { status: 400, body: JSON.stringify({ code: -11001038, message: `leak: ${secretKey} ${linkId} ${token}` }) },
      { status: 500, body: `crash: error details` },
      { status: 401, body: JSON.stringify({ code: -99010005, message: `auth: ${token}` }) },
    ];

    for (const errResp of errorResponses) {
      const { fetch, calls } = makeFakeFetch([
        { status: 200, body: JSON.stringify({ session_token: token, expiration: '2026-09-16T04:00:00Z' }) },
        errResp,
      ]);

      const transport = createPopbillTransport({ fetch, nowMs: () => 0, env: 'test', linkId, secretKey });
      const provider = createPopbillProvider({ transport });

      const res = await provider.registIssue(corp, 'KEY-1', {
        writeDate: '20261022',
        chargeDirection: 'SELL',
        issueType: '정발행',
        taxType: '과세',
        supplyCostTotal: '10000',
        taxTotal: '1000',
        totalAmount: '11000',
        invoicerCorpNum: corp,
        invoicerCorpName: '공급자',
        invoicerCEOName: '대표',
        invoicerAddr: '서울',
        invoiceeCorpNum: '9876543210',
        invoiceeCorpName: '수급자',
        invoiceeCEOName: '대표2',
        invoiceeAddr: '부산',
        itemList: [],
      });

      const resStr = JSON.stringify(res);
      for (const secret of secrets) {
        expect(resStr).not.toContain(secret);
      }

      // Check main call body
      expect(calls.length).toBe(2);
      const mainCall = calls[1];
      const mainBodyStr = mainCall.init?.body as string;
      expect(mainBodyStr).not.toContain(secretKey);
      expect(mainBodyStr).not.toContain(token);
      expect(mainBodyStr).not.toContain(envelope);
    }

    // Factory pipeline with envelope
    const { fetch: fFactory } = makeFakeFetch([
      { status: 200, body: JSON.stringify({ session_token: token, expiration: '2026-09-16T04:00:00Z' }) },
      { status: 200, body: JSON.stringify({ code: 1 }) },
    ]);
    const db = createMockDb({ popbill_id: linkId, popbill_auth_key_enc: envelope, popbill_mode: 'live' });
    const factoryRes = await buildTaxProvider({
      db,
      env: { ...baseEnv, VERCEL_ENV: 'production' },
      createPopbill: (args) => {
        const transport = createPopbillTransport({ fetch: fFactory, nowMs: () => 0, env: args.env, linkId: args.linkId, secretKey: args.secretKey });
        return createPopbillProvider({ transport });
      },
    });
    const factoryStr = JSON.stringify(factoryRes);
    for (const secret of secrets) {
      expect(factoryStr).not.toContain(secret);
    }

    // Member methods throws should not leak secrets
    const { fetch: fMember } = makeFakeFetch([]);
    const tMember = createPopbillTransport({ fetch: fMember, nowMs: () => 0, env: 'test', linkId, secretKey });
    const pMember = createPopbillProvider({ transport: tMember });

    try {
      await pMember.checkIsMember(corp);
    } catch (err: any) {
      const errStr = String(err) + JSON.stringify(err);
      for (const secret of secrets) {
        expect(errStr).not.toContain(secret);
      }
    }

    // Verify 0 console calls
    consoleSpies.forEach((s) => {
      expect(s).not.toHaveBeenCalled();
    });
  });
});
