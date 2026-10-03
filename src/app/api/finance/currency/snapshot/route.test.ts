import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  checkRateLimit: vi.fn(),
  getClientIp: vi.fn(),
  executeResilientApiCall: vi.fn(),
}));

vi.mock('@/lib/rateLimit', () => ({
  checkRateLimit: mocks.checkRateLimit,
}));

vi.mock('@/lib/http/clientIp', () => ({
  getClientIp: mocks.getClientIp,
}));

vi.mock('@/lib/external-apis/apiProxy', () => ({
  executeResilientApiCall: mocks.executeResilientApiCall,
}));

import { GET } from './route';

describe('GET /api/finance/currency/snapshot', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getClientIp.mockReturnValue('127.0.0.1');
    mocks.checkRateLimit.mockResolvedValue({ success: true, remaining: 59 });
    mocks.executeResilientApiCall.mockResolvedValue({
      data: {
        USD: 1390.5,
        EUR: 1510.2,
        JPY: 920.1,
      },
      isFallback: false,
    });
  });

  it('IP 레이트리밋 초과 시 429 반환 및 외부 환율 API 미호출 (0건)', async () => {
    mocks.checkRateLimit.mockResolvedValue({ success: false, remaining: 0 });
    const req = new NextRequest('http://localhost/api/finance/currency/snapshot?currency=USD');
    const res = await GET(req);
    expect(res.status).toBe(429);
    expect(res.headers.get('Retry-After')).toBe('60');
    const data = await res.json();
    expect(data.error).toBe('RATE_LIMITED');
    expect(mocks.executeResilientApiCall).not.toHaveBeenCalled();
  });

  it('KRW(원화) 요청 시 외부 API 호출 없이 rate: 1 기준통화 스냅샷 반환 (200 OK)', async () => {
    const req = new NextRequest('http://localhost/api/finance/currency/snapshot?currency=KRW');
    const res = await GET(req);
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.success).toBe(true);
    expect(data.snapshot.currency).toBe('KRW');
    expect(data.snapshot.rate).toBe(1);
    expect(data.snapshot.base_currency).toBe('KRW');
    expect(mocks.executeResilientApiCall).not.toHaveBeenCalled();
  });

  it('외화(USD) 요청 시 실시간 환율 스냅샷 반환 (200 OK)', async () => {
    const req = new NextRequest('http://localhost/api/finance/currency/snapshot?currency=USD');
    const res = await GET(req);
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.success).toBe(true);
    expect(data.snapshot.currency).toBe('USD');
    expect(data.snapshot.rate).toBe(1390.5);
    expect(data.snapshot.source).toContain('live');
    expect(mocks.executeResilientApiCall).toHaveBeenCalledTimes(1);
  });

  it('외부 API 장애로 폴백 발생 시 fallback 소스 표기 및 대체 환율 반환', async () => {
    mocks.executeResilientApiCall.mockResolvedValue({
      data: { EUR: 1502.1 },
      isFallback: true,
    });

    const req = new NextRequest('http://localhost/api/finance/currency/snapshot?currency=EUR');
    const res = await GET(req);
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.success).toBe(true);
    expect(data.snapshot.currency).toBe('EUR');
    expect(data.snapshot.rate).toBe(1502.1);
    expect(data.snapshot.source).toContain('fallback');
  });

  it('예외 발생 시 500 에러 반환', async () => {
    mocks.executeResilientApiCall.mockRejectedValue(new Error('Proxy failure'));

    const req = new NextRequest('http://localhost/api/finance/currency/snapshot?currency=JPY');
    const res = await GET(req);
    expect(res.status).toBe(500);
    const data = await res.json();
    expect(data.error).toBe('환율 스냅샷 획득 실패');
  });
});
