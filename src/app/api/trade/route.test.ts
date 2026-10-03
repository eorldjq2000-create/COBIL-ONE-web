import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  getAdminDb: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: mocks.getAdminDb }));

import { POST } from './route';

const authedSession = {
  status: 200,
  uid: 'USR_01',
  userData: {
    company_code: 'COMP_A',
    role: 'trade_manager',
  },
};

describe('POST /api/trade', () => {
  let queriedCompanyPath = '';

  beforeEach(() => {
    vi.clearAllMocks();
    queriedCompanyPath = '';
    mocks.verifyUser.mockResolvedValue(authedSession);

    const fakeDb = {
      collection: (col: string) => ({
        doc: (id: string) => {
          queriedCompanyPath = `${col}/${id}`;
          return { id, path: queriedCompanyPath };
        },
      }),
    };
    mocks.getAdminDb.mockReturnValue(fakeDb);
  });

  const createReq = (body: any) =>
    new NextRequest('http://localhost:3000/api/trade', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });

  it('미인증 사용자는 401을 반환한다', async () => {
    mocks.verifyUser.mockResolvedValue({ status: 401, error: 'Unauthorized' });

    const req = createReq({ action: 'PARSE_SWIFT_LC', payload: { swiftText: ':20:LC123' } });
    const res = await POST(req);

    expect(res.status).toBe(401);
  });

  it.skip('BUG: verifyUser가 200이어도 company_code 누락 시 401 대신 400 반환 (src/app/api/trade/route.ts:18-20)', async () => {
    // 기대: 인증된 세션이라도 company_code가 없으면 401 Unauthorized를 반환해야 함.
    // 실제: route.ts 18-20행에서 400을 반환함.
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'USR_01',
      userData: {},
    });

    const req = createReq({ action: 'PARSE_SWIFT_LC', payload: { swiftText: ':20:LC123' } });
    const res = await POST(req);

    expect(res.status).toBe(401);
  });

  it('지원되지 않는 action 요청 시 400을 반환한다', async () => {
    const req = createReq({ action: 'INVALID_TRADE_ACTION', payload: {} });
    const res = await POST(req);

    expect(res.status).toBe(400);
    const json = await res.json();
    expect(json.error).toBe('Unsupported Trade action');
  });

  it('정상 경로 1: PARSE_SWIFT_LC 전문을 정상 파싱하고 은행 및 수수료 분석 결과를 반환한다', async () => {
    const sampleSwift = `:20:LC20261004001\n:31D:261231KOREA\n:44C:261130\n:48:21 DAYS\n:71B:BEN\n:57A:BKCHKRSE`;
    const req = createReq({
      action: 'PARSE_SWIFT_LC',
      payload: { swiftText: sampleSwift },
    });
    const res = await POST(req);

    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.success).toBe(true);
    expect(json.parsedData.lcNumber).toBe('LC20261004001');
    expect(json.parsedData.chargesRule).toBe('BEN');
    expect(json.feeRiskAlert).toBeDefined();
  });

  it('정상 경로 2: VERIFY_CIF_INSURANCE 110% 이상 부보율 및 선적일 이전 효력 개시 검증 성공 시 200을 반환한다', async () => {
    const req = createReq({
      action: 'VERIFY_CIF_INSURANCE',
      payload: {
        invoiceAmount: 100000,
        insuranceAmount: 115000, // 115% (110% 초과)
        onboardDate: '2026-11-15',
        coverEffectiveDate: '2026-11-10', // 선적일 이전
      },
    });
    const res = await POST(req);

    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.success).toBe(true);
    expect(json.isRatioValid).toBe(true);
    expect(json.isDateValid).toBe(true);
    expect(json.errorMsg).toBe('');
  });

  it.skip('BUG: IEEE 754 부동소수점 오차로 인해 정확히 110% 부보(100,000 / 110,000) 시 100000 * 1.1 = 110000.00000000001이 되어 기각됨 (src/app/api/trade/route.ts:72-73)', async () => {
    // 기대: 인보이스 100,000에 대해 정확히 110%인 110,000 부보 시 isRatioValid가 true여야 함.
    // 실제: 100000 * 1.1 연산 시 110000.00000000001이 되어 ins >= requiredIns가 false가 됨.
    const req = createReq({
      action: 'VERIFY_CIF_INSURANCE',
      payload: {
        invoiceAmount: 100000,
        insuranceAmount: 110000,
        onboardDate: '2026-11-15',
        coverEffectiveDate: '2026-11-10',
      },
    });
    const res = await POST(req);
    const json = await res.json();
    expect(json.isRatioValid).toBe(true);
  });

  it('VERIFY_CIF_INSURANCE: 부보율이 110% 미달이면 실패 결과를 반환한다', async () => {
    const req = createReq({
      action: 'VERIFY_CIF_INSURANCE',
      payload: {
        invoiceAmount: 100000,
        insuranceAmount: 105000, // 105% (110% 미달)
        onboardDate: '2026-11-15',
        coverEffectiveDate: '2026-11-10',
      },
    });
    const res = await POST(req);

    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.success).toBe(false);
    expect(json.isRatioValid).toBe(false);
    expect(json.errorMsg).toContain('보험 금액 미달');
  });

  it('VERIFY_CIF_INSURANCE: 보험 개시일이 선적일보다 늦으면 실패 결과를 반환한다', async () => {
    const req = createReq({
      action: 'VERIFY_CIF_INSURANCE',
      payload: {
        invoiceAmount: 100000,
        insuranceAmount: 120000, // 120% 만족
        onboardDate: '2026-11-10',
        coverEffectiveDate: '2026-11-12', // 선적일보다 2일 늦음
      },
    });
    const res = await POST(req);

    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.success).toBe(false);
    expect(json.isDateValid).toBe(false);
    expect(json.errorMsg).toContain('보험 효력 역전');
  });

  it('테넌트 격리: companyRef는 세션의 company_code를 사용한다', async () => {
    const req = createReq({
      action: 'PARSE_SWIFT_LC',
      payload: { swiftText: ':20:TEST' },
      company_code: 'MALICIOUS_COMP',
    });
    await POST(req);

    expect(queriedCompanyPath).toBe('Companies/COMP_A');
  });
});
