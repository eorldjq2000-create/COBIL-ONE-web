import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  checkRateLimit: vi.fn(),
  getClientIp: vi.fn(),
  fetchWithTimeout: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({
  verifyUser: mocks.verifyUser,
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
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'user-search-1',
      userData: { company_code: 'COMP_A' },
    });
  });

  it('1. 무인증 요청 시 401 반환 및 fetch 미호출', async () => {
    mocks.verifyUser.mockResolvedValue({ status: 401, error: 'Unauthorized' });
    const req = new NextRequest('http://localhost/api/search?q=코빌원');
    const res = await GET(req);
    expect(res.status).toBe(401);
    expect(mocks.fetchWithTimeout).not.toHaveBeenCalled();
  });

  it('2. IP 레이트리밋 초과 시 429 반환 및 외부 검색 fetch 미호출', async () => {
    mocks.checkRateLimit.mockImplementation(async (key: string) => {
      if (key.startsWith('pub_search_127')) return { success: false, remaining: 0 };
      return { success: true };
    });
    const req = new NextRequest('http://localhost/api/search?q=코빌원');
    const res = await GET(req);
    expect(res.status).toBe(429);
    expect(res.headers.get('Retry-After')).toBe('60');
    const data = await res.json();
    expect(data.error).toBe('RATE_LIMITED');
    expect(mocks.fetchWithTimeout).not.toHaveBeenCalled();
  });

  it('3. UID 레이트리밋 초과 시 429 반환 및 외부 검색 fetch 미호출', async () => {
    mocks.checkRateLimit.mockImplementation(async (key: string) => {
      if (key.startsWith('pub_search_uid_')) return { success: false, remaining: 0 };
      return { success: true };
    });
    const req = new NextRequest('http://localhost/api/search?q=코빌원');
    const res = await GET(req);
    expect(res.status).toBe(429);
    expect(res.headers.get('Retry-After')).toBe('60');
    expect(mocks.fetchWithTimeout).not.toHaveBeenCalled();
  });

  it('4. 검색어 q 누락 또는 공백 시 빈 배열 반환 (fetch 미호출)', async () => {
    const req = new NextRequest('http://localhost/api/search?q=   ');
    const res = await GET(req);
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.success).toBe(true);
    expect(data.results).toEqual([]);
    expect(mocks.fetchWithTimeout).not.toHaveBeenCalled();
  });

  it('5. q에 주민번호와 카드번호 포함 시 마스킹되어 DuckDuckGo URL로 전달됨', async () => {
    mocks.fetchWithTimeout.mockResolvedValue({
      ok: true,
      text: async () => '<div><a class="result__snippet" href="#">결과 스니펫</a></div>',
    });

    // 900101-1234567 (주민번호), 1234-5678-1234-5678 (카드번호)
    const rawQuery = '회원 900101-1234567 결제카드 1234-5678-1234-5678 조회';
    const req = new NextRequest(`http://localhost/api/search?q=${encodeURIComponent(rawQuery)}`);
    const res = await GET(req);
    expect(res.status).toBe(200);

    expect(mocks.fetchWithTimeout).toHaveBeenCalledTimes(1);
    const calledUrl = mocks.fetchWithTimeout.mock.calls[0][0];
    expect(calledUrl).not.toContain('900101-1234567');
    expect(calledUrl).not.toContain('1234-5678-1234-5678');
    expect(calledUrl).toContain(encodeURIComponent('900101-1******'));
    expect(calledUrl).toContain(encodeURIComponent('1234-****-****-5678'));
  });

  it('6. 정상 인증 및 토큰 보유 시 DuckDuckGo 검색 스니펫 최대 4건 반환', async () => {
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
  });

  it('7. 외부 검색 서비스 응답 실패(!res.ok) 시 success: false 및 빈 배열 반환', async () => {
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

  it('8. 검색 네트워크 예외 발생 시 500 에러 반환', async () => {
    mocks.fetchWithTimeout.mockRejectedValue(new Error('Network timeout'));

    const req = new NextRequest('http://localhost/api/search?q=test');
    const res = await GET(req);
    expect(res.status).toBe(500);
    const data = await res.json();
    expect(data.success).toBe(false);
    expect(data.error).toBe('Failed to search');
  });
});
