import { describe, it, expect } from 'vitest';
import { encryptSecret } from './taxCrypto';
import { buildTaxProvider } from './providerFactory.server';

function createMockDb(docData: Record<string, unknown> | null) {
  let readCount = 0;
  return {
    get readCount() { return readCount; },
    collection: (_n: string) => ({
      doc: (_id: string) => ({
        get: async () => {
          readCount++;
          return docData === null ? { exists: false, data: () => undefined } : { exists: true, data: () => docData };
        },
      }),
    }),
  };
}

describe('providerFactory.server', () => {
  const secretA = 'a'.repeat(32);
  const secretC = 'c'.repeat(32);
  const baseEnv = { POPBILL_KEY_ENCRYPTION_VERSION: '1', POPBILL_KEY_ENCRYPTION_SECRET: secretA };
  const testSecretPlain = 'TEST_POPBILL_SECRET_KEY';
  const envelopeV1 = encryptSecret(testSecretPlain, baseEnv);

  it('development and preview return mock with 0 DB reads and 0 popbill calls', async () => {
    for (const vEnv of ['development', 'preview', '', undefined]) {
      const db = createMockDb({ popbill_id: 'link01', popbill_auth_key_enc: envelopeV1, popbill_mode: 'live' });
      let popbillCalls = 0;
      const res = await buildTaxProvider({
        db,
        env: { ...baseEnv, VERCEL_ENV: vEnv },
        createPopbill: () => { popbillCalls++; return {} as any; },
      });
      expect(res.ok && res.mode === 'mock' && res.provider.id === 'mock').toBe(true);
      expect(db.readCount).toBe(0);
      expect(popbillCalls).toBe(0);
    }
  });

  it('unexpected VERCEL_ENV returns PROVIDER_OFF with 0 DB reads', async () => {
    for (const vEnv of ['staging', 'PRODUCTION', 'local', 'prod']) {
      const db = createMockDb({ popbill_id: 'link01', popbill_auth_key_enc: envelopeV1 });
      const res = await buildTaxProvider({ db, env: { ...baseEnv, VERCEL_ENV: vEnv }, createPopbill: () => ({} as any) });
      expect(res).toEqual({ ok: false, code: 'PROVIDER_OFF' });
      expect(db.readCount).toBe(0);
    }
  });

  it('production: doc not found returns PROVIDER_OFF', async () => {
    const db = createMockDb(null);
    const res = await buildTaxProvider({ db, env: { ...baseEnv, VERCEL_ENV: 'production' }, createPopbill: () => ({} as any) });
    expect(res).toEqual({ ok: false, code: 'PROVIDER_OFF' });
    expect(db.readCount).toBe(1);
  });

  it('production: keys present with no mode defaults to test, popbill_mode:live returns live', async () => {
    const calledArgs: any[] = [];
    const createPopbill = (args: any) => { calledArgs.push(args); return { id: 'popbill' } as any; };

    // Mode undefined -> defaults to test
    const dbTest = createMockDb({ popbill_id: '  corp_link_id  ', popbill_auth_key_enc: envelopeV1 });
    const resTest = await buildTaxProvider({ db: dbTest, env: { ...baseEnv, VERCEL_ENV: 'production' }, createPopbill });
    expect(resTest.ok && resTest.mode === 'test').toBe(true);
    expect(calledArgs[0]).toEqual({ env: 'test', linkId: 'corp_link_id', secretKey: testSecretPlain });

    // Mode live -> live
    const dbLive = createMockDb({ popbill_id: 'corp_link_id', popbill_auth_key_enc: envelopeV1, popbill_mode: 'live' });
    const resLive = await buildTaxProvider({ db: dbLive, env: { ...baseEnv, VERCEL_ENV: 'production' }, createPopbill });
    expect(resLive.ok && resLive.mode === 'live').toBe(true);

    // Unknown modes treated as test
    for (const weird of ['mock', 'off', 'LIVE', 123, null]) {
      const dbWeird = createMockDb({ popbill_id: 'corp_link_id', popbill_auth_key_enc: envelopeV1, popbill_mode: weird });
      const resWeird = await buildTaxProvider({ db: dbWeird, env: { ...baseEnv, VERCEL_ENV: 'production' }, createPopbill });
      expect(resWeird.ok && resWeird.mode === 'test').toBe(true);
    }
  });

  it('production: decrypt failure variations return proper error code and no leaks', async () => {
    const testCases = [
      { doc: { popbill_id: 'id1', popbill_auth_key_enc: 12345 }, env: baseEnv, expected: 'POPBILL_KEY_INVALID' },
      { doc: { popbill_id: 'id1', popbill_auth_key_enc: '' }, env: baseEnv, expected: 'POPBILL_KEY_INVALID' },
      { doc: { popbill_id: 'id1', popbill_auth_key_enc: 'v1.part1.part2' }, env: baseEnv, expected: 'POPBILL_KEY_INVALID' },
      { doc: { popbill_id: 'id1', popbill_auth_key_enc: envelopeV1 + 'x' }, env: baseEnv, expected: 'POPBILL_KEY_INVALID' },
      { doc: { popbill_id: 'id1', popbill_auth_key_enc: 'v9.aaaa.bbbb.cccc' }, env: baseEnv, expected: 'POPBILL_KEY_INVALID' },
      { doc: { popbill_id: 'id1', popbill_auth_key_enc: envelopeV1 }, env: { POPBILL_KEY_ENCRYPTION_SECRET: secretA }, expected: 'POPBILL_KEY_NOT_CONFIGURED' },
      { doc: { popbill_id: 'id1', popbill_auth_key_enc: envelopeV1 }, env: { POPBILL_KEY_ENCRYPTION_VERSION: '1', POPBILL_KEY_ENCRYPTION_SECRET: 'short' }, expected: 'POPBILL_KEY_NOT_CONFIGURED' },
    ];

    for (const tc of testCases) {
      let popbillCalls = 0;
      const res = await buildTaxProvider({
        db: createMockDb(tc.doc),
        env: { ...tc.env, VERCEL_ENV: 'production' },
        createPopbill: () => { popbillCalls++; return {} as any; },
      });
      expect(res).toEqual({ ok: false, code: tc.expected });
      expect(popbillCalls).toBe(0);
      const str = JSON.stringify(res);
      expect(str).not.toContain(testSecretPlain);
      expect(str).not.toContain(envelopeV1);
    }
  });

  it('handles key rotation and unconfigured / plain keys', async () => {
    // Rotation env: v2, current is secretC, prev is secretA
    const rotateEnv = { POPBILL_KEY_ENCRYPTION_VERSION: '2', POPBILL_KEY_ENCRYPTION_SECRET: secretC, POPBILL_KEY_ENCRYPTION_SECRET_PREV: secretA, VERCEL_ENV: 'production' };
    const resRot = await buildTaxProvider({
      db: createMockDb({ popbill_id: 'link01', popbill_auth_key_enc: envelopeV1 }),
      env: rotateEnv,
      createPopbill: (args) => { expect(args.secretKey).toBe(testSecretPlain); return { id: 'popbill' } as any; },
    });
    expect(resRot.ok).toBe(true);

    // Missing prev secret -> POPBILL_KEY_INVALID
    const resNoPrev = await buildTaxProvider({
      db: createMockDb({ popbill_id: 'link01', popbill_auth_key_enc: envelopeV1 }),
      env: { POPBILL_KEY_ENCRYPTION_VERSION: '2', POPBILL_KEY_ENCRYPTION_SECRET: secretC, VERCEL_ENV: 'production' },
      createPopbill: () => ({} as any),
    });
    expect(resNoPrev).toEqual({ ok: false, code: 'POPBILL_KEY_INVALID' });

    // Plaintext popbill_auth_key only -> PROVIDER_OFF
    const resPlain = await buildTaxProvider({
      db: createMockDb({ popbill_id: 'link01', popbill_auth_key: 'plain_secret_123' }),
      env: { ...baseEnv, VERCEL_ENV: 'production' },
      createPopbill: () => ({} as any),
    });
    expect(resPlain).toEqual({ ok: false, code: 'PROVIDER_OFF' });

    // Id only without enc -> PROVIDER_OFF
    const resIdOnly = await buildTaxProvider({
      db: createMockDb({ popbill_id: 'link01' }),
      env: { ...baseEnv, VERCEL_ENV: 'production' },
      createPopbill: () => ({} as any),
    });
    expect(resIdOnly).toEqual({ ok: false, code: 'PROVIDER_OFF' });

    // popbill_mode:live without enc -> POPBILL_NOT_CONFIGURED
    const resLiveNoEnc = await buildTaxProvider({
      db: createMockDb({ popbill_id: 'link01', popbill_mode: 'live' }),
      env: { ...baseEnv, VERCEL_ENV: 'production' },
      createPopbill: () => ({} as any),
    });
    expect(resLiveNoEnc).toEqual({ ok: false, code: 'POPBILL_NOT_CONFIGURED' });

    // Re-throws if createPopbill throws
    await expect(
      buildTaxProvider({
        db: createMockDb({ popbill_id: 'link01', popbill_auth_key_enc: envelopeV1 }),
        env: { ...baseEnv, VERCEL_ENV: 'production' },
        createPopbill: () => { throw new Error('POPBILL_CONSTRUCTOR_FAILED'); },
      })
    ).rejects.toThrow('POPBILL_CONSTRUCTOR_FAILED');
  });
});
