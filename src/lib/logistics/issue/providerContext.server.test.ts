import { describe, expect, it } from 'vitest';
import { encryptCarrierKey } from '@/lib/scm/carriers/config';
import { buildProviderContext } from './providerContext.server';

const mockDb = (globalApisData: Record<string, any> | null) => ({
  collection: (name: string) => ({
    doc: (id: string) => ({
      get: async () => ({
        exists: globalApisData !== null,
        data: () => globalApisData,
      }),
    }),
  }),
});

const sampleContract = {
  carrier_code: 'EPOST',
  issuer: 'epost',
  biz_reg_no: '1234567890',
  contract_code: 'CTR-001',
  customer_no: 'CUST-001',
  sender: {
    name: '발송인',
    phone: '01012345678',
    zip: '06000',
    address: '서울시 강남구',
  },
  default_fare_type: 'CREDIT',
};

describe('providerContext.server: buildProviderContext', () => {
  it('production + 키 없음 → mode: off, ctx: null', async () => {
    const db = mockDb({});
    const res = await buildProviderContext(db, 'COMP_A', sampleContract, {
      env: { VERCEL_ENV: 'production' },
    });
    expect(res.mode).toBe('off');
    expect(res.ctx).toBeNull();
  });

  it('preview + 키 없음 → mode: mock, ctx 유효 (mock)', async () => {
    const db = mockDb({});
    const res = await buildProviderContext(db, 'COMP_A', sampleContract, {
      env: { VERCEL_ENV: 'preview' },
    });
    expect(res.mode).toBe('mock');
    expect(res.ctx).not.toBeNull();
    expect(res.ctx?.mode).toBe('mock');
    expect(res.ctx?.contract.carrier_code).toBe('EPOST');
    expect(res.ctx?.timeoutMs).toBe(10000);
    expect(res.ctx?.companySecret).toBeUndefined();
  });

  it('secret_enc 보유 시 strict 복호화 성공', async () => {
    const testSecret = 'master-secret-for-carrier-encryption';
    process.env.CARRIER_ENCRYPTION_SECRET = testSecret;
    const plain = 'company_private_carrier_secret';
    const encrypted = encryptCarrierKey(plain);

    const contractWithSecret = {
      ...sampleContract,
      secret_enc: encrypted,
    };

    const db = mockDb({
      epost_service_key: 'EPOST_API_KEY_123',
      parcel_mode: 'live',
    });

    const res = await buildProviderContext(db, 'COMP_A', contractWithSecret, {
      env: {
        VERCEL_ENV: 'production',
        CARRIER_ENCRYPTION_SECRET: testSecret,
      },
    });

    expect(res.mode).toBe('live');
    expect(res.ctx).not.toBeNull();
    expect(res.ctx?.serviceKey).toBe('EPOST_API_KEY_123');
    expect(res.ctx?.companySecret).toBe(plain);
  });

  it('secret_enc 변조 시 예외 발생', async () => {
    const testSecret = 'master-secret-for-carrier-encryption';
    process.env.CARRIER_ENCRYPTION_SECRET = testSecret;

    const contractWithBadSecret = {
      ...sampleContract,
      secret_enc: 'bad_tampered_secret_format',
    };

    const db = mockDb({
      epost_service_key: 'EPOST_API_KEY_123',
      parcel_mode: 'live',
    });

    await expect(
      buildProviderContext(db, 'COMP_A', contractWithBadSecret, {
        env: {
          VERCEL_ENV: 'production',
          CARRIER_ENCRYPTION_SECRET: testSecret,
        },
      })
    ).rejects.toThrow();
  });
});
