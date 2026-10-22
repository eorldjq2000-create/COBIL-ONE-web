import { describe, it, expect } from 'vitest';
import { createHash, createHmac } from 'node:crypto';
import { encryptSecret } from './taxCrypto';
import { buildTaxProvider } from './providerFactory.server';
import { makeCreatePopbill } from './popbillProvider';
import { makeFakeFetch } from './popbillFakeFetch';

function createMockDb(docData: Record<string, unknown> | null) {
  return {
    collection: (_n: string) => ({
      doc: (_id: string) => ({
        get: async () => (docData === null ? { exists: false, data: () => undefined } : { exists: true, data: () => docData }),
      }),
    }),
  };
}

function calcSignature(secretKeyB64: string, stringToSign: string): string {
  const key = Buffer.from(secretKeyB64, 'base64');
  return createHmac('sha256', key).update(stringToSign).digest('base64');
}

describe('providerFactory with real makeCreatePopbill', () => {
  const secretA = 'a'.repeat(32);
  const baseEnv = { POPBILL_KEY_ENCRYPTION_VERSION: '1', POPBILL_KEY_ENCRYPTION_SECRET: secretA };
  const plainSecretKey = Buffer.from('my-production-secret-key-32b!!').toString('base64');
  const envelopeV1 = encryptSecret(plainSecretKey, baseEnv);
  const corp = '1234567890';
  const now = Date.UTC(2026, 8, 16, 3, 0, 0);

  it('in production, decrypts secret and creates token request signature matching independent calculation', async () => {
    const { fetch, calls } = makeFakeFetch([
      { status: 200, body: JSON.stringify({ session_token: 'tok-real', expiration: '2026-09-16T04:00:00Z' }) },
      { status: 200, body: JSON.stringify({ code: 1, ntsConfirmNum: '20261022-41000000-12345678' }) },
    ]);

    const db = createMockDb({ popbill_id: 'link01', popbill_auth_key_enc: envelopeV1, popbill_mode: 'live' });
    const createPopbill = makeCreatePopbill({ fetch, nowMs: () => now });

    const built = await buildTaxProvider({
      db,
      env: { ...baseEnv, VERCEL_ENV: 'production' },
      createPopbill,
    });

    expect(built.ok && built.mode === 'live').toBe(true);
    if (!built.ok) return;

    await built.provider.registIssue(corp, 'MGT-01', {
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

    expect(calls.length).toBe(2);
    const tokenCall = calls[0];
    const headers = tokenCall.init?.headers as Record<string, string>;
    const bodyStr = tokenCall.init?.body as string;
    const bodyDigest = createHash('sha256').update(bodyStr, 'utf8').digest('base64');
    const xDate = headers?.['X-LH-Date'];
    const stringToSign = ['POST', bodyDigest, xDate, '*', '2.0', '/POPBILL/Token'].join('\n');
    const expectedSig = calcSignature(plainSecretKey, stringToSign);

    const authHeader = headers?.['Authorization'];
    expect(authHeader).toBe(`LINKHUB link01 ${expectedSig}`);
  });

  it('two built providers do not share token cache', async () => {
    const { fetch, calls } = makeFakeFetch([
      { status: 200, body: JSON.stringify({ session_token: 'tok-p1', expiration: '2026-09-16T04:00:00Z' }) },
      { status: 200, body: JSON.stringify({ code: 1 }) },
      { status: 200, body: JSON.stringify({ session_token: 'tok-p2', expiration: '2026-09-16T04:00:00Z' }) },
      { status: 200, body: JSON.stringify({ code: 1 }) },
    ]);

    const db = createMockDb({ popbill_id: 'link01', popbill_auth_key_enc: envelopeV1 });
    const createPopbill = makeCreatePopbill({ fetch, nowMs: () => now });

    const b1 = await buildTaxProvider({ db, env: { ...baseEnv, VERCEL_ENV: 'production' }, createPopbill });
    const b2 = await buildTaxProvider({ db, env: { ...baseEnv, VERCEL_ENV: 'production' }, createPopbill });
    expect(b1.ok && b2.ok).toBe(true);
    if (!b1.ok || !b2.ok) return;

    await b1.provider.getInfo(corp, 'SELL', 'KEY-1');
    await b2.provider.getInfo(corp, 'SELL', 'KEY-1');
    expect(calls.length).toBe(4); // 2 token calls + 2 getInfo calls
  });

  it('non-production returns mock with 0 fetch calls', async () => {
    const { fetch, calls } = makeFakeFetch([]);
    const db = createMockDb({ popbill_id: 'link01', popbill_auth_key_enc: envelopeV1 });
    const createPopbill = makeCreatePopbill({ fetch, nowMs: () => now });

    const b = await buildTaxProvider({ db, env: { ...baseEnv, VERCEL_ENV: 'preview' }, createPopbill });
    expect(b.ok && b.mode === 'mock').toBe(true);
    if (b.ok) {
      await b.provider.getInfo(corp, 'SELL', 'KEY-1');
    }
    expect(calls.length).toBe(0);
  });
});
