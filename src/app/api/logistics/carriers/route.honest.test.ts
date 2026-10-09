import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mockCarrierDoc = vi.fn();

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  getTenantCarrierKey: vi.fn(),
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

import { GET } from './route';

describe('HONEST-ROUTE: 라우트 국내 택배(CJ·우체국) 정직 상태 검증', () => {
  beforeEach(() => {
    vi.clearAllMocks();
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

  it('1. CJ·우체국: 계약 미연동 시 NOT_CONNECTED 반환 및 OUT_FOR_DELIVERY·대전 HUB·동서울 물류센터 부재', async () => {
    const resCJ = await GET(getReq('carrier=CJ&tracking_number=12345678'));
    expect(resCJ.status).toBe(200);
    const bodyCJ = await resCJ.json();
    expect(bodyCJ.tracking.status).toBe('NOT_CONNECTED');
    expect(bodyCJ.tracking.status).not.toBe('OUT_FOR_DELIVERY');
    expect(bodyCJ.tracking.location).toBe('');
    expect(JSON.stringify(bodyCJ)).not.toContain('대전 HUB');

    const resEpost = await GET(getReq('carrier=EPOST&tracking_number=87654321'));
    expect(resEpost.status).toBe(200);
    const bodyEpost = await resEpost.json();
    expect(bodyEpost.tracking.status).toBe('NOT_CONNECTED');
    expect(bodyEpost.tracking.status).not.toBe('OUT_FOR_DELIVERY');
    expect(bodyEpost.tracking.location).toBe('');
    expect(JSON.stringify(bodyEpost)).not.toContain('동서울 물류센터');
  });

  it('2. 두 송장번호에 대해 동일한 가짜 배송 진행 상태(OUT_FOR_DELIVERY)를 돌려주지 않음 (미연동)', async () => {
    const res1 = await GET(getReq('carrier=CJ&tracking_number=INV_AAA'));
    const body1 = await res1.json();
    const res2 = await GET(getReq('carrier=CJ&tracking_number=INV_BBB'));
    const body2 = await res2.json();

    expect(body1.tracking.trackingNumber).toBe('INV_AAA');
    expect(body2.tracking.trackingNumber).toBe('INV_BBB');
    expect(body1.tracking.status).not.toBe('OUT_FOR_DELIVERY');
    expect(body2.tracking.status).not.toBe('OUT_FOR_DELIVERY');
    expect(body1.tracking.status).toBe('NOT_CONNECTED');
    expect(body2.tracking.status).toBe('NOT_CONNECTED');
  });

  it('3. 계약 승인(APPROVED) 상태에서도 정직성 단언 성립 (상태는 NOT_CONNECTED 유지, 가짜 지명 없음)', async () => {
    mockCarrierDoc.mockReturnValue({
      get: vi.fn().mockResolvedValue({
        exists: true,
        data: () => ({ active: true, approval: 'APPROVED' }),
      }),
    });

    const resCJ = await GET(getReq('carrier=CJ&tracking_number=12345678'));
    const bodyCJ = await resCJ.json();
    expect(bodyCJ.tracking.status).toBe('NOT_CONNECTED');
    expect(bodyCJ.tracking.status).not.toBe('OUT_FOR_DELIVERY');
    expect(bodyCJ.tracking.location).toBe('');
    expect(JSON.stringify(bodyCJ)).not.toContain('대전 HUB');
    expect(bodyCJ.tracking.statusText).toContain('송장 발행이 연결되었습니다');

    const resEpost = await GET(getReq('carrier=EPOST&tracking_number=87654321'));
    const bodyEpost = await resEpost.json();
    expect(bodyEpost.tracking.status).toBe('NOT_CONNECTED');
    expect(bodyEpost.tracking.status).not.toBe('OUT_FOR_DELIVERY');
    expect(bodyEpost.tracking.location).toBe('');
    expect(JSON.stringify(bodyEpost)).not.toContain('동서울 물류센터');
    expect(bodyEpost.tracking.statusText).toContain('송장 발행이 연결되었습니다');

    const res1 = await GET(getReq('carrier=CJ&tracking_number=INV_AAA'));
    const body1 = await res1.json();
    const res2 = await GET(getReq('carrier=CJ&tracking_number=INV_BBB'));
    const body2 = await res2.json();

    expect(body1.tracking.trackingNumber).toBe('INV_AAA');
    expect(body2.tracking.trackingNumber).toBe('INV_BBB');
    expect(body1.tracking.status).not.toBe('OUT_FOR_DELIVERY');
    expect(body2.tracking.status).not.toBe('OUT_FOR_DELIVERY');
    expect(body1.tracking.status).toBe('NOT_CONNECTED');
    expect(body2.tracking.status).toBe('NOT_CONNECTED');
  });
});
