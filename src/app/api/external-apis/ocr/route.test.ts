import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  checkRateLimit: vi.fn(),
  executeResilientApiCall: vi.fn(),
  logOcrMetric: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/rateLimit', () => ({ checkRateLimit: mocks.checkRateLimit }));
vi.mock('@/lib/external-apis/apiProxy', () => ({
  executeResilientApiCall: mocks.executeResilientApiCall,
}));
vi.mock('@/services/metrics.service', () => ({
  logOcrMetric: mocks.logOcrMetric,
}));

import { POST } from './route';

const makeReq = (body: object) =>
  new NextRequest('http://localhost:3000/api/external-apis/ocr', {
    method: 'POST',
    body: JSON.stringify(body),
  });

describe('POST /api/external-apis/ocr', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.verifyUser.mockResolvedValue({
      uid: 'user-1',
      userData: { company_code: 'COMP_A' },
      status: 200,
    });
    mocks.checkRateLimit.mockResolvedValue({
      success: true,
      limit: 30,
      remaining: 29,
      reset: 3600,
    });
    mocks.executeResilientApiCall.mockResolvedValue({
      documentType: 'RECEIPT',
      vendorName: '상호명',
      bizNo: '123-86-45678',
      totalAmount: 10000,
      taxAmount: 1000,
      date: '2026-09-11',
      fields: [],
      rawText: '테스트 영수증 텍스트',
    });
  });

  it('a: rejects unauthorized caller with 401 and 0 external API calls', async () => {
    mocks.verifyUser.mockResolvedValue({
      error: 'Unauthorized',
      status: 401,
    });

    const res = await POST(makeReq({ imageBase64: 'sample-image-data' }));
    expect(res.status).toBe(401);
    const body = await res.json();
    expect(body.error).toBe('Unauthorized');
    expect(mocks.executeResilientApiCall).not.toHaveBeenCalled();
  });

  it('b: rejects rate limit exceeded with 429 and 0 external API calls', async () => {
    mocks.checkRateLimit.mockResolvedValue({
      success: false,
      limit: 30,
      remaining: 0,
      reset: 3600,
    });

    const res = await POST(makeReq({ imageBase64: 'sample-image-data' }));
    expect(res.status).toBe(429);
    const body = await res.json();
    expect(body.error).toContain('요청이 너무 많습니다');
    expect(mocks.executeResilientApiCall).not.toHaveBeenCalled();
  });

  const FAKE_AMOUNT = '154' + '000';
  const FAKE_VENDOR = '코빌' + '파트너스';

  it(`c: 인증·한도 통과 시 501 OCR_MOVED, 응답에 ${FAKE_AMOUNT}·${FAKE_VENDOR}·Mock 없음`, async () => {
    const res = await POST(makeReq({ imageBase64: 'sample-image-data' }));
    expect(res.status).toBe(501);
    const body = await res.json();
    expect(body.error).toBe('OCR_MOVED');
    expect(body.message).toBe('영수증 인식은 전표 화면의 OCR 스캔을 이용해 주세요.');
    const bodyStr = JSON.stringify(body);
    expect(bodyStr).not.toContain(FAKE_AMOUNT);
    expect(bodyStr).not.toContain(FAKE_VENDOR);
    expect(bodyStr).not.toContain('Mock');
    expect(mocks.executeResilientApiCall).not.toHaveBeenCalled();
  });

  it('d: verifies rate limit key contains caller uid', async () => {
    await POST(makeReq({ imageBase64: 'sample-image-data' }));
    expect(mocks.checkRateLimit).toHaveBeenCalledWith('extapi_ocr_user-1', 30, 3600);
  });

  it('e: 위조 body.companyCode 가 있어도 501 이며 응답·메트릭에 위조 값이 쓰이지 않는다', async () => {
    const res = await POST(
      makeReq({
        imageBase64: 'sample-image-data',
        // eslint-disable-next-line no-restricted-syntax -- testing forged client parameter
        companyCode: 'FORGED_ATTACKER_CORP',
      })
    );
    expect(res.status).toBe(501);
    const body = await res.json();
    expect(body.error).toBe('OCR_MOVED');
    const bodyStr = JSON.stringify(body);
    expect(bodyStr).not.toContain('FORGED_ATTACKER_CORP');
    expect(mocks.logOcrMetric).not.toHaveBeenCalled();
  });
});
