import { describe, it, expect, vi } from 'vitest';
import { trackKoreaPostShipment } from './koreaPost';
import { trackDhlShipment } from './dhl';
import { trackFedexShipment } from './fedex';
import { GET } from '@/app/api/logistics/carriers/route';
import { NextRequest } from 'next/server';

vi.mock('@/lib/api-auth', () => ({
  verifyUser: vi.fn().mockResolvedValue({
    status: 200,
    uid: 'user_honest',
    userData: { company_code: 'COMP_HONEST', role: 'admin' },
  }),
}));
vi.mock('@/lib/firebase-admin', () => ({
  getAdminDb: vi.fn(() => ({})),
}));
vi.mock('@/lib/scm/carriers/config', () => ({
  getTenantCarrierKey: vi.fn().mockResolvedValue(null),
}));

describe('HONEST1: 운송사 연동 정직 상태 검증', () => {
  it('1. CJ·우체국: 키 미연동 시 NOT_CONNECTED 반환 및 OUT_FOR_DELIVERY·대전 HUB 고정 응답 부재', async () => {
    const cj = await trackKoreaPostShipment('CJ', '12345678');
    expect(cj.status).toBe('NOT_CONNECTED');
    expect(cj.status).not.toBe('OUT_FOR_DELIVERY');
    expect(JSON.stringify(cj)).not.toContain('대전 HUB');
    expect(cj.location).toBe('');

    const epost = await trackKoreaPostShipment('EPOST', '87654321');
    expect(epost.status).toBe('NOT_CONNECTED');
    expect(epost.status).not.toBe('OUT_FOR_DELIVERY');
    expect(JSON.stringify(epost)).not.toContain('동서울 물류센터');
    expect(epost.location).toBe('');
  });

  it('2. 두 송장번호에 대해 동일한 가짜 배송 진행 상태(OUT_FOR_DELIVERY)를 돌려주지 않음', async () => {
    const res1 = await trackKoreaPostShipment('CJ', 'INV_AAA');
    const res2 = await trackKoreaPostShipment('CJ', 'INV_BBB');
    expect(res1.trackingNumber).toBe('INV_AAA');
    expect(res2.trackingNumber).toBe('INV_BBB');
    expect(res1.status).not.toBe('OUT_FOR_DELIVERY');
    expect(res2.status).not.toBe('OUT_FOR_DELIVERY');
    expect(res1.status).toBe('NOT_CONNECTED');
    expect(res2.status).toBe('NOT_CONNECTED');
  });

  it('3. DHL·FedEx 키 없음: NOT_CONNECTED 반환 및 (시뮬레이션) 문자열 없음', async () => {
    const dhl = await trackDhlShipment('DHL_NO_KEY');
    expect(dhl.status).toBe('NOT_CONNECTED');
    expect(JSON.stringify(dhl)).not.toContain('(시뮬레이션)');
    expect(dhl.location).toBe('');

    const fedex = await trackFedexShipment('FEDEX_NO_KEY');
    expect(fedex.status).toBe('NOT_CONNECTED');
    expect(JSON.stringify(fedex)).not.toContain('(시뮬레이션)');
    expect(fedex.location).toBe('');
  });

  it('4. DHL·FedEx 키 있음: 기존 실호출(fetch) 경로 정상 응답', async () => {
    const origFetch = global.fetch;
    try {
      global.fetch = vi.fn().mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          shipments: [{
            status: {
              status: 'DELIVERED',
              description: 'Delivered',
              location: { address: { addressLocality: 'Seoul' } },
            },
          }],
        }),
      } as any);
      const dhl = await trackDhlShipment('DHL_LIVE_123', 'LIVE_KEY');
      expect(dhl.status).toBe('DELIVERED');
      expect(dhl.location).toBe('Seoul');

      global.fetch = vi.fn().mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          output: {
            completeTrackResults: [{
              trackResults: [{
                latestStatusDetail: { code: 'DL', description: '배송 완료', scanLocation: { city: 'Incheon' } },
              }],
            }],
          },
        }),
      } as any);
      const fedex = await trackFedexShipment('FEDEX_LIVE_123', 'LIVE_KEY');
      expect(fedex.status).toBe('DELIVERED');
      expect(fedex.location).toBe('Incheon');
    } finally {
      global.fetch = origFetch;
    }
  });

  it('5. carriers route 응답 connected: false(미연동) / true(연동)', async () => {
    const reqCj = new NextRequest('http://localhost/api/logistics/carriers?carrier=CJ&tracking_number=111');
    const resCj = await GET(reqCj);
    const bodyCj = await resCj.json();
    expect(bodyCj.success).toBe(true);
    expect(bodyCj.connected).toBe(false);
    expect(bodyCj.tracking.status).toBe('NOT_CONNECTED');

    const reqDhlNoKey = new NextRequest('http://localhost/api/logistics/carriers?carrier=DHL&tracking_number=222');
    const resDhlNoKey = await GET(reqDhlNoKey);
    const bodyDhlNoKey = await resDhlNoKey.json();
    expect(bodyDhlNoKey.success).toBe(true);
    expect(bodyDhlNoKey.manualMode).toBe(true);
    expect(bodyDhlNoKey.connected).toBe(false);

    process.env.DHL_API_KEY = 'REAL_DHL_KEY';
    const origFetch = global.fetch;
    try {
      global.fetch = vi.fn().mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          shipments: [{
            status: { status: 'DELIVERED', description: 'Delivered' },
            location: { address: { addressLocality: 'Tokyo' } },
          }],
        }),
      } as any);
      const reqDhlKey = new NextRequest('http://localhost/api/logistics/carriers?carrier=DHL&tracking_number=333');
      const resDhlKey = await GET(reqDhlKey);
      const bodyDhlKey = await resDhlKey.json();
      expect(bodyDhlKey.success).toBe(true);
      expect(bodyDhlKey.connected).toBe(true);
      expect(bodyDhlKey.tracking.status).toBe('DELIVERED');
    } finally {
      delete process.env.DHL_API_KEY;
      global.fetch = origFetch;
    }
  });
});
