import { describe, it, expect, vi } from 'vitest';
import { encryptSecret } from './taxCrypto';
import { buildTaxProvider } from './providerFactory.server';

function createMockDb(docData: Record<string, unknown> | null) {
  return {
    collection: (_name: string) => ({
      doc: (_id: string) => ({
        get: async () => {
          if (docData === null) return { exists: false, data: () => undefined };
          return { exists: true, data: () => docData };
        },
      }),
    }),
  };
}

describe('noKeyLeak test', () => {
  const secretKeyPlain = 'S3cretKey-for-tests-0123456789';
  const secretA = 'a'.repeat(32);
  const baseEnv = {
    POPBILL_KEY_ENCRYPTION_VERSION: '1',
    POPBILL_KEY_ENCRYPTION_SECRET: secretA,
  };
  const envelope = encryptSecret(secretKeyPlain, baseEnv);
  const plainAuthKey = 'PLAINTEXT_AUTH_KEY_LEAK_TARGET';

  it('ensures zero console calls and no secret/envelope in return values or errors', async () => {
    const spies = [
      vi.spyOn(console, 'log'),
      vi.spyOn(console, 'info'),
      vi.spyOn(console, 'warn'),
      vi.spyOn(console, 'error'),
      vi.spyOn(console, 'debug'),
    ];

    const testScenarios = [
      // Normal production success
      {
        db: createMockDb({ popbill_id: 'link1', popbill_auth_key_enc: envelope }),
        env: { ...baseEnv, VERCEL_ENV: 'production' },
      },
      // Decrypt failure variations
      {
        db: createMockDb({ popbill_id: 'link1', popbill_auth_key_enc: 9999 }),
        env: { ...baseEnv, VERCEL_ENV: 'production' },
      },
      {
        db: createMockDb({ popbill_id: 'link1', popbill_auth_key_enc: '' }),
        env: { ...baseEnv, VERCEL_ENV: 'production' },
      },
      {
        db: createMockDb({ popbill_id: 'link1', popbill_auth_key_enc: 'v1.inv.part' }),
        env: { ...baseEnv, VERCEL_ENV: 'production' },
      },
      {
        db: createMockDb({ popbill_id: 'link1', popbill_auth_key_enc: envelope + 'z' }),
        env: { ...baseEnv, VERCEL_ENV: 'production' },
      },
      {
        db: createMockDb({ popbill_id: 'link1', popbill_auth_key_enc: 'v9.iv.tag.ct' }),
        env: { ...baseEnv, VERCEL_ENV: 'production' },
      },
      {
        db: createMockDb({ popbill_id: 'link1', popbill_auth_key_enc: envelope }),
        env: { POPBILL_KEY_ENCRYPTION_SECRET: secretA, VERCEL_ENV: 'production' },
      },
      {
        db: createMockDb({ popbill_id: 'link1', popbill_auth_key_enc: envelope }),
        env: { POPBILL_KEY_ENCRYPTION_VERSION: '1', POPBILL_KEY_ENCRYPTION_SECRET: 'short', VERCEL_ENV: 'production' },
      },
      // Plaintext key present
      {
        db: createMockDb({ popbill_id: 'link1', popbill_auth_key: plainAuthKey }),
        env: { ...baseEnv, VERCEL_ENV: 'production' },
      },
    ];

    for (const sc of testScenarios) {
      let createdSecret: string | null = null;
      try {
        const res = await buildTaxProvider({
          db: sc.db,
          env: sc.env,
          createPopbill: (args) => {
            createdSecret = args.secretKey;
            return { id: 'popbill' } as any;
          },
        });

        // 1. Check return value serialization
        const serialized = JSON.stringify(res);
        expect(serialized).not.toContain(secretKeyPlain);
        expect(serialized).not.toContain(envelope);
        expect(serialized).not.toContain(plainAuthKey);

        // createPopbill is only allowed place to receive secretKey
        if (createdSecret !== null) {
          expect(createdSecret).toBe(secretKeyPlain);
        }
      } catch (err: unknown) {
        // Check thrown error stringification
        const errStr = String(err);
        expect(errStr).not.toContain(secretKeyPlain);
        expect(errStr).not.toContain(envelope);
        expect(errStr).not.toContain(plainAuthKey);
      }
    }

    // 2. Verify all console spies were NEVER called
    for (const spy of spies) {
      expect(spy).not.toHaveBeenCalled();
      spy.mockRestore();
    }
  });
});
