import { describe, expect, it, vi } from 'vitest';
import { buildHometaxProvider } from './hometaxProviderFactory.server';
import { encryptSecret } from './taxCrypto';

describe('buildHometaxProvider', () => {
  const secretA = 'a'.repeat(32);
  const baseEnv = {
    POPBILL_KEY_ENCRYPTION_VERSION: '1',
    POPBILL_KEY_ENCRYPTION_SECRET: secretA,
  };

  it('returns mock provider when VERCEL_ENV is not production', async () => {
    const res = await buildHometaxProvider({
      db: { collection: vi.fn() as any },
      env: { VERCEL_ENV: 'development' },
    });
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.mode).toBe('mock');
      expect(res.provider.id).toBe('mock');
    }
  });

  it('returns mock provider when forceMock is true', async () => {
    const res = await buildHometaxProvider({
      db: { collection: vi.fn() as any },
      env: { VERCEL_ENV: 'production' },
      forceMock: true,
    });
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.mode).toBe('mock');
    }
  });

  it('returns PROVIDER_NOT_CONFIGURED if system_config missing in production', async () => {
    const res = await buildHometaxProvider({
      db: {
        collection: () => ({
          doc: () => ({
            get: async () => ({ exists: false, data: () => undefined }),
          }),
        }),
      } as any,
      env: { VERCEL_ENV: 'production' },
    });
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.code).toBe('PROVIDER_NOT_CONFIGURED');
    }
  });

  it('builds Popbill provider with valid credentials in production', async () => {
    const enc = encryptSecret('test_secret_key', baseEnv);
    const mockFetch = vi.fn().mockResolvedValue(new Response(JSON.stringify({})));

    const res = await buildHometaxProvider({
      db: {
        collection: () => ({
          doc: () => ({
            get: async () => ({
              exists: true,
              data: () => ({
                popbill_id: 'linkhub_user',
                popbill_auth_key_enc: enc,
                popbill_mode: 'test',
              }),
            }),
          }),
        }),
      } as any,
      env: {
        ...baseEnv,
        VERCEL_ENV: 'production',
      },
      fetch: mockFetch,
    });

    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.mode).toBe('test');
      expect(res.provider.id).toBe('popbill');
    }
  });
});
