import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  fetchWithTimeout: vi.fn(),
  cookieGet: vi.fn(),
}));

vi.mock('@/lib/fetchWithTimeout', () => ({
  fetchWithTimeout: mocks.fetchWithTimeout,
}));

vi.mock('next/headers', () => ({
  cookies: vi.fn(async () => ({
    get: mocks.cookieGet,
  })),
}));

import { POST } from '../[...path]/route';

describe('POST /api/proxy/[...path]', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('1. 토큰 없이 POST /api/proxy/trade + PARSE_SWIFT_LC -> 401 및 LC-TEST 없음', async () => {
    mocks.cookieGet.mockReturnValue(undefined);

    const req = new NextRequest('http://localhost:3000/api/proxy/trade', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'PARSE_SWIFT_LC',
        payload: { swiftText: ':20:MY-REAL-LC' },
      }),
    });

    const res = await POST(req, { params: Promise.resolve({ path: ['trade'] }) });

    expect(res.status).toBe(401);
    const text = await res.text();
    console.log(`[Unauthenticated /api/proxy/trade Test Result] status: ${res.status}, body: ${text}`);
    expect(text).not.toContain('lcNumber');
    expect(text).not.toContain('LC-TEST');
    expect(text).not.toContain('LC-TEST-99281');
    const data = JSON.parse(text);
    expect(data.error).toBe('Unauthorized');
  });

  it('2. 토큰 없이 POST /api/proxy/collaboration -> 401', async () => {
    mocks.cookieGet.mockReturnValue(undefined);

    const req = new NextRequest('http://localhost:3000/api/proxy/collaboration', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'GET_ASSETS' }),
    });

    const res = await POST(req, { params: Promise.resolve({ path: ['collaboration'] }) });

    expect(res.status).toBe(401);
    const data = await res.json();
    expect(data.error).toBe('Unauthorized');
  });

  it('3. 🔴 위 두 경우에 백엔드로 나가는 fetch 가 0회 (부수효과 0회 단언)', async () => {
    mocks.cookieGet.mockReturnValue(undefined);

    // trade 호출
    const reqTrade = new NextRequest('http://localhost:3000/api/proxy/trade', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'PARSE_SWIFT_LC', payload: {} }),
    });
    const resTrade = await POST(reqTrade, { params: Promise.resolve({ path: ['trade'] }) });
    expect(resTrade.status).toBe(401);

    // collaboration 호출
    const reqCollab = new NextRequest('http://localhost:3000/api/proxy/collaboration', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'TEST' }),
    });
    const resCollab = await POST(reqCollab, { params: Promise.resolve({ path: ['collaboration'] }) });
    expect(resCollab.status).toBe(401);

    // 핵심 핀: fetchWithTimeout 목의 호출 횟수가 0회여야 함
    console.log(`[Backend fetch call count on unauthenticated requests] count: ${mocks.fetchWithTimeout.mock.calls.length}`);
    expect(mocks.fetchWithTimeout).toHaveBeenCalledTimes(0);
  });

  it('4. 토큰 있음 + 백엔드 200 -> 백엔드 응답을 그대로 전달', async () => {
    mocks.cookieGet.mockReturnValue({ value: 'valid-session-token' });

    const backendPayload = { success: true, parsedData: { lcNumber: 'REAL-LC-100' } };
    mocks.fetchWithTimeout.mockResolvedValue(
      new Response(JSON.stringify(backendPayload), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })
    );

    const req = new NextRequest('http://localhost:3000/api/proxy/trade', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'PARSE_SWIFT_LC',
        payload: { swiftText: ':20:REAL-LC-100' },
      }),
    });

    const res = await POST(req, { params: Promise.resolve({ path: ['trade'] }) });

    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data).toEqual(backendPayload);

    expect(mocks.fetchWithTimeout).toHaveBeenCalledTimes(1);
    expect(mocks.fetchWithTimeout).toHaveBeenCalledWith(
      'https://api.cobilone.internal/api/trade',
      expect.objectContaining({
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer valid-session-token',
        },
        body: JSON.stringify({
          action: 'PARSE_SWIFT_LC',
          payload: { swiftText: ':20:REAL-LC-100' },
        }),
      }),
      10000
    );
  });
});
