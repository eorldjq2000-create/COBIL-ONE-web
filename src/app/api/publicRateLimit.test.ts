import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  checkRateLimit: vi.fn(),
  getAdminDb: vi.fn(),
  verifyFirebaseIdToken: vi.fn(),
  runTransaction: vi.fn(),
}));

vi.mock('@/lib/rateLimit', () => ({
  checkRateLimit: mocks.checkRateLimit,
}));

vi.mock('@/lib/firebase-admin', () => ({
  getAdminDb: mocks.getAdminDb,
}));

vi.mock('@/lib/verify-firebase-token', () => ({
  verifyFirebaseIdToken: mocks.verifyFirebaseIdToken,
}));

vi.mock('firebase-admin/firestore', () => ({
  FieldValue: { serverTimestamp: vi.fn(() => 'server-timestamp') },
}));

vi.mock('@/lib/geo/reverseGeocode', () => ({
  reverseGeocodeKo: vi.fn().mockResolvedValue('서울특별시 중구'),
}));

import { GET as searchGET } from './search/route';
import { GET as addressGET } from './external-apis/address/route';
import { GET as customsGET } from './external-apis/customs/route';
import { GET as exchangeRateGET } from './external-apis/exchange-rate/route';
import { GET as holidaysGET } from './external-apis/holidays/route';
import { GET as extWeatherGET } from './external-apis/weather/route';
import { GET as currencySnapshotGET } from './finance/currency/snapshot/route';
import { GET as finWeatherGET } from './finance/weather/route';
import { POST as registerMasterPOST } from './auth/register-master/route';

const publicRoutes = [
  {
    name: 'search',
    handler: searchGET,
    req: () => new NextRequest('http://localhost:3000/api/search?q=test'),
  },
  {
    name: 'external-apis/address',
    handler: addressGET,
    req: () => new NextRequest('http://localhost:3000/api/external-apis/address?keyword=테헤란로'),
  },
  {
    name: 'external-apis/customs',
    handler: customsGET,
    req: () => new NextRequest('http://localhost:3000/api/external-apis/customs?cargNo=12345678'),
  },
  {
    name: 'external-apis/exchange-rate',
    handler: exchangeRateGET,
    req: () => new NextRequest('http://localhost:3000/api/external-apis/exchange-rate'),
  },
  {
    name: 'external-apis/holidays',
    handler: holidaysGET,
    req: () => new NextRequest('http://localhost:3000/api/external-apis/holidays?solYear=2026&solMonth=10'),
  },
  {
    name: 'external-apis/weather',
    handler: extWeatherGET,
    req: () => new NextRequest('http://localhost:3000/api/external-apis/weather?location=화성공장'),
  },
  {
    name: 'finance/currency/snapshot',
    handler: currencySnapshotGET,
    req: () => new NextRequest('http://localhost:3000/api/finance/currency/snapshot?currency=USD'),
  },
  {
    name: 'finance/weather',
    handler: finWeatherGET,
    req: () => new NextRequest('http://localhost:3000/api/finance/weather?lat=37.5665&lon=126.9780'),
  },
];

describe('Public API Route Rate Limiting (8 routes)', () => {
  let fetchSpy: any;

  beforeEach(() => {
    vi.clearAllMocks();
    fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ rates: { KRW: 1380 }, response: { body: { items: { item: [] } } }, current: {} }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })
    );

    mocks.getAdminDb.mockReturnValue({
      collection: vi.fn(() => ({
        doc: vi.fn(() => ({
          get: vi.fn().mockResolvedValue({
            exists: true,
            data: () => ({ weather_key: 'DUMMY_KEY', weather_enabled: true }),
          }),
        })),
      })),
      runTransaction: mocks.runTransaction,
    });
  });

  afterEach(() => {
    fetchSpy?.mockRestore();
  });

  publicRoutes.forEach(({ name, handler, req }) => {
    describe(name, () => {
      it('checkRateLimit false -> 429, Retry-After: 60, fetch 호출 0회', async () => {
        mocks.checkRateLimit.mockResolvedValue({ success: false });

        const res = await handler(req());

        expect(res.status).toBe(429);
        expect(res.headers.get('Retry-After')).toBe('60');
        const body = await res.json();
        expect(body.error).toBe('RATE_LIMITED');
        expect(fetchSpy).toHaveBeenCalledTimes(0);
      });

      it('checkRateLimit true -> 기존 흐름 진입 (429 아님)', async () => {
        mocks.checkRateLimit.mockResolvedValue({ success: true });

        const res = await handler(req());

        expect(res.status).not.toBe(429);
      });
    });
  });
});

describe('POST /api/auth/register-master rate limit', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.verifyFirebaseIdToken.mockResolvedValue({
      uid: 'master-rate-uid',
      email: 'master@test.com',
    });
    mocks.runTransaction.mockResolvedValue('COMP1234');
    mocks.getAdminDb.mockReturnValue({
      runTransaction: mocks.runTransaction,
    });
  });

  it('uid 한도 초과 시 429 및 runTransaction 0회', async () => {
    mocks.checkRateLimit.mockImplementation(async (key: string) => {
      if (key.startsWith('register_master_uid_')) {
        return { success: false };
      }
      return { success: true };
    });

    const req = new NextRequest('http://localhost:3000/api/auth/register-master', {
      method: 'POST',
      headers: { Authorization: 'Bearer valid-token', 'Content-Type': 'application/json' },
      body: JSON.stringify({
        companyName: 'Rate Limit Corp',
        userName: 'CEO Kim',
        agreeTerms: true,
        agreePrivacy: true,
        agreeDpa: true,
      }),
    });

    const res = await registerMasterPOST(req);

    expect(res.status).toBe(429);
    expect(res.headers.get('Retry-After')).toBe('3600');
    const data = await res.json();
    expect(data.error).toBe('RATE_LIMITED');
    expect(mocks.runTransaction).toHaveBeenCalledTimes(0);
  });
});
