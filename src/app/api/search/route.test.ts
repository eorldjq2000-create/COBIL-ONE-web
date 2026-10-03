import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  checkRateLimit: vi.fn(),
  getClientIp: vi.fn(),
  fetchWithTimeout: vi.fn(),
}));

vi.mock('@/lib/rateLimit', () => ({
  checkRateLimit: mocks.checkRateLimit,
}));

vi.mock('@/lib/http/clientIp', () => ({
  getClientIp: mocks.getClientIp,
}));

vi.mock('@/lib/fetchWithTimeout', () => ({
  fetchWithTimeout: mocks.fetchWithTimeout,
}));

import { GET } from './route';

describe('GET /api/search', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getClientIp.mockReturnValue('127.0.0.1');
    mocks.checkRateLimit.mockResolvedValue({ success: true, remaining: 59 });
  });

  it('IP 레이트리밋 초과 시 429 반환 및 외부 검색 fetch 미호출 (0건)', async () => {
    mocks.checkRateLimit.mockResolvedValue({ success: false, remaining: 0 });
    const req = new NextRequest('http://localhost/api/search?q=코빌원');
    const res = await GET(req);
    expect(res.status).toBe(429);
    expect(res.headers.get('Retry-After')).toBe('60');
    const data = await res.json();
    expect(data.error).toBe('RATE_LIMITED');
    expect(mocks.fetchWithTimeout).not.toHaveBeenCalled();
  });

  it('검색어 q 파라미터 누락 또는 공백 시 빈 배열 반환 (fetch 미호출)', async () => {
    const req = new NextRequest('http://localhost/api/search?q=   ');
    const res = await GET(req);
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.success).toBe(true);
    expect(data.results).toEqual([]);
    expect(mocks.fetchWithTimeout).not.toHaveBeenCalled();
  });

  it('정상 검색 요청 시 DuckDuckGo 요약 스니펫 정제 및 최대 4건 반환 (200 OK)', async () => {
    const sampleHtml = `
      <div>
        <a class="result__snippet" href="#">코빌원 <b>ERP</b> 솔루션 &amp; 재고관리</a>
        <a class="result__snippet" href="#">제조 <i>MES</i> 파이프라인 &quot;클라우드&quot;</a>
      </div>
    `;
    mocks.fetchWithTimeout.mockResolvedValue({
      ok: true,
      text: async () => sampleHtml,
    });

    const req = new NextRequest('http://localhost/api/search?q=코빌원+ERP');
    const res = await GET(req);
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.success).toBe(true);
    expect(data.results).toHaveLength(2);
    expect(data.results[0]).toBe('코빌원 ERP 솔루션 & 재고관리');
    expect(data.results[1]).toBe('제조 MES 파이프라인 "클라우드"');
    expect(mocks.fetchWithTimeout).toHaveBeenCalledTimes(1);
  });

  it('외부 검색 서비스 응답 실패(!res.ok) 시 success: false 및 빈 배열 반환', async () => {
    mocks.fetchWithTimeout.mockResolvedValue({
      ok: false,
      status: 503,
    });

    const req = new NextRequest('http://localhost/api/search?q=test');
    const res = await GET(req);
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.success).toBe(false);
    expect(data.results).toEqual([]);
  });

  it('검색 네트워크 예외 발생 시 500 에러 반환', async () => {
    mocks.fetchWithTimeout.mockRejectedValue(new Error('Network timeout'));

    const req = new NextRequest('http://localhost/api/search?q=test');
    const res = await GET(req);
    expect(res.status).toBe(500);
    const data = await res.json();
    expect(data.success).toBe(false);
    expect(data.error).toBe('Failed to search');
  });
});
