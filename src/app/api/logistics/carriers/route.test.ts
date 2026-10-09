import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mockCarrierDoc = vi.fn();

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  getTenantCarrierKey: vi.fn(),
  trackDhlShipment: vi.fn(),
  trackFedexShipment: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/firebase-admin', () => ({
  getAdminDb: vi.fn(() => ({
    collection: vi.fn(() => ({
      doc: vi.fn(() => ({
        collection: vi.fn(() => ({
          doc: mockCarrierDoc,
        })),
      })),
    })),
  })),
}));
vi.mock('@/lib/scm/carriers/config', () => ({ getTenantCarrierKey: mocks.getTenantCarrierKey }));
vi.mock('@/lib/scm/carriers/dhl', () => ({ trackDhlShipment: mocks.trackDhlShipment }));
vi.mock('@/lib/scm/carriers/fedex', () => ({ trackFedexShipment: mocks.trackFedexShipment }));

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
    mockCarrierDoc.mockReturnValue({
      get: vi.fn().mockResolvedValue({ exists: false, data: () => null }),
    });
  });

  const getReq = (query: string) =>
    new NextRequest(`http://localhost/api/logistics/carriers?${query}`, { method: 'GET' });

  it('미인증 401·외부 API 호출 0', async () => {
    mocks.verifyUser.mockResolvedValue({ status: 401, error: 'Unauthorized' });
    const res = await GET(getReq('carrier=CJ&tracking_number=123456'));
    expect(res.status).toBe(401);
    expect(mockCarrierDoc).not.toHaveBeenCalled();
  });

  it('BUG: verifyUser 가 200이나 company_code 누락 시 401 대신 403 반환 (logistics/carriers/route.ts:18)', async () => {
    mocks.verifyUser.mockResolvedValue({ status: 200, uid: 'user_logis', userData: { role: 'staff' } });
    const res = await GET(getReq('carrier=CJ&tracking_number=123456'));
    expect(res.status).toBe(401);
  });

  it('tracking_number 누락 시 400', async () => {
    const res = await GET(getReq('carrier=CJ'));
    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe('tracking_number is required');
  });

  it('CJ / 우체국 국내 택배 조회 200 및 계약 승인 여부 반영', async () => {
    // 1. 승인 계약 있는 경우: 연결 문구 및 connected: false 유지
    mockCarrierDoc.mockReturnValue({
      get: vi.fn().mockResolvedValue({
        exists: true,
        data: () => ({ active: true, approval: 'APPROVED' }),
      }),
    });
    const resApproved = await GET(getReq('carrier=CJ&tracking_number=654321'));
    expect(resApproved.status).toBe(200);
    const bodyApproved = await resApproved.json();
    expect(bodyApproved.success).toBe(true);
    expect(bodyApproved.connected).toBe(false);
    expect(bodyApproved.tracking.status).toBe('NOT_CONNECTED');
    expect(bodyApproved.tracking.statusText).toContain('송장 발행이 연결되었습니다');

    // 2. 계약 없는 경우: 기존 미연동 문구 유지
    mockCarrierDoc.mockReturnValue({
      get: vi.fn().mockResolvedValue({
        exists: false,
        data: () => null,
      }),
    });
    const resNoContract = await GET(getReq('carrier=EPOST&tracking_number=112233'));
    expect(resNoContract.status).toBe(200);
    const bodyNoContract = await resNoContract.json();
    expect(bodyNoContract.success).toBe(true);
    expect(bodyNoContract.connected).toBe(false);
    expect(bodyNoContract.tracking.status).toBe('NOT_CONNECTED');
    expect(bodyNoContract.tracking.statusText).toContain('국내 택배 실시간 조회가 연결되지 않았습니다');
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
