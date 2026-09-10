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
      vendorName: '주식회사 코빌파트너스',
      bizNo: '123-86-45678',
      totalAmount: 154000,
      taxAmount: 14000,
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

  it('c: returns normal response schema when authenticated and within rate limit', async () => {
    const res = await POST(makeReq({ imageBase64: 'sample-image-data' }));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.documentType).toBe('RECEIPT');
    expect(body.totalAmount).toBe(154000);
    expect(mocks.executeResilientApiCall).toHaveBeenCalledTimes(1);
  });

  it('d: verifies rate limit key contains caller uid', async () => {
    await POST(makeReq({ imageBase64: 'sample-image-data' }));
    expect(mocks.checkRateLimit).toHaveBeenCalledWith('extapi_ocr_user-1', 30, 3600);
  });

  it('e: ignores forged body.companyCode and records server userData.company_code in metrics', async () => {
    const res = await POST(
      makeReq({
        imageBase64: 'sample-image-data',
        // eslint-disable-next-line no-restricted-syntax -- testing forged client parameter
        companyCode: 'FORGED_ATTACKER_CORP',
      })
    );
    expect(res.status).toBe(200);
    expect(mocks.logOcrMetric).toHaveBeenCalledWith(
      expect.objectContaining({
        // eslint-disable-next-line no-restricted-syntax -- OcrMetricLog interface field
        companyCode: 'COMP_A',
      })
    );
    expect(mocks.logOcrMetric).not.toHaveBeenCalledWith(
      expect.objectContaining({
        // eslint-disable-next-line no-restricted-syntax -- OcrMetricLog interface field
        companyCode: 'FORGED_ATTACKER_CORP',
      })
    );
  });
});
