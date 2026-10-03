import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  getTenantCarrierKey: vi.fn(),
  trackDhlShipment: vi.fn(),
  trackFedexShipment: vi.fn(),
  trackKoreaPostShipment: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: vi.fn(() => ({})) }));
vi.mock('@/lib/scm/carriers/config', () => ({ getTenantCarrierKey: mocks.getTenantCarrierKey }));
vi.mock('@/lib/scm/carriers/dhl', () => ({ trackDhlShipment: mocks.trackDhlShipment }));
vi.mock('@/lib/scm/carriers/fedex', () => ({ trackFedexShipment: mocks.trackFedexShipment }));
vi.mock('@/lib/scm/carriers/koreaPost', () => ({ trackKoreaPostShipment: mocks.trackKoreaPostShipment }));

import { GET } from './route';

describe('GET /api/logistics/carriers', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    delete process.env.DHL_API_KEY;
    delete process.env.FEDEX_API_KEY;
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'user_logis',
      userData: { company_code: 'COMP_A', role: 'staff' },
    });
    mocks.getTenantCarrierKey.mockResolvedValue(null);
  });

  const getReq = (query: string) =>
    new NextRequest(`http://localhost/api/logistics/carriers?${query}`, { method: 'GET' });

  it('미인증 401·외부 API 호출 0', async () => {
    mocks.verifyUser.mockResolvedValue({ status: 401, error: 'Unauthorized' });
    const res = await GET(getReq('carrier=CJ&tracking_number=123456'));
    expect(res.status).toBe(401);
    expect(mocks.trackKoreaPostShipment).not.toHaveBeenCalled();
  });

  it.skip('BUG: verifyUser 가 200이나 company_code 누락 시 401 대신 403 반환 (logistics/carriers/route.ts:18)', async () => {
    mocks.verifyUser.mockResolvedValue({ status: 200, uid: 'user_logis', userData: { role: 'staff' } });
    const res = await GET(getReq('carrier=CJ&tracking_number=123456'));
    expect(res.status).toBe(401);
  });

  it('tracking_number 누락 시 400', async () => {
    const res = await GET(getReq('carrier=CJ'));
    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe('tracking_number is required');
  });

  it('CJ / 우체국 국내 택배 조회 200 및 목 연동', async () => {
    mocks.trackKoreaPostShipment.mockResolvedValue({ status: 'DELIVERED', location: '서울' });
    const res = await GET(getReq('carrier=CJ&tracking_number=654321'));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.tracking.status).toBe('DELIVERED');
    expect(mocks.trackKoreaPostShipment).toHaveBeenCalledWith('CJ', '654321');
  });

  it('DHL 키 없을 때 매뉴얼 모드 200', async () => {
    const res = await GET(getReq('carrier=DHL&tracking_number=DHL123'));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.manualMode).toBe(true);
    expect(mocks.trackDhlShipment).not.toHaveBeenCalled();
  });

  it('FEDEX 테넌트 키 보유 시 정상 조회 200', async () => {
    mocks.getTenantCarrierKey.mockResolvedValue('TENANT_FEDEX_KEY');
    mocks.trackFedexShipment.mockResolvedValue({ status: 'IN_TRANSIT', carrier: 'FEDEX' });
    const res = await GET(getReq('carrier=FEDEX&tracking_number=FDX999'));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.tracking.status).toBe('IN_TRANSIT');
    expect(mocks.trackFedexShipment).toHaveBeenCalledWith('FDX999', 'TENANT_FEDEX_KEY');
  });
});
