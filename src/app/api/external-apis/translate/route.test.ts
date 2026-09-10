import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  checkRateLimit: vi.fn(),
  executeResilientApiCall: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/rateLimit', () => ({ checkRateLimit: mocks.checkRateLimit }));
vi.mock('@/lib/external-apis/apiProxy', () => ({
  executeResilientApiCall: mocks.executeResilientApiCall,
}));

import { POST } from './route';

const makeReq = (body: object) =>
  new NextRequest('http://localhost:3000/api/external-apis/translate', {
    method: 'POST',
    body: JSON.stringify(body),
  });

describe('POST /api/external-apis/translate', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.verifyUser.mockResolvedValue({
      uid: 'user-1',
      userData: { company_code: 'COMP_A' },
      status: 200,
    });
    mocks.checkRateLimit.mockResolvedValue({
      success: true,
      limit: 200,
      remaining: 199,
      reset: 3600,
    });
    mocks.executeResilientApiCall.mockResolvedValue({
      originalText: '안녕하세요',
      translatedText: 'Hello',
      sourceLang: 'ko',
      targetLang: 'en',
      engine: 'DeepL Pro API',
    });
  });

  it('a: rejects unauthorized caller with 401 and 0 external API calls', async () => {
    mocks.verifyUser.mockResolvedValue({
      error: 'Unauthorized',
      status: 401,
    });

    const res = await POST(makeReq({ text: '안녕하세요' }));
    expect(res.status).toBe(401);
    const body = await res.json();
    expect(body.error).toBe('Unauthorized');
    expect(mocks.executeResilientApiCall).not.toHaveBeenCalled();
  });

  it('b: rejects rate limit exceeded with 429 and 0 external API calls', async () => {
    mocks.checkRateLimit.mockResolvedValue({
      success: false,
      limit: 200,
      remaining: 0,
      reset: 3600,
    });

    const res = await POST(makeReq({ text: '안녕하세요' }));
    expect(res.status).toBe(429);
    const body = await res.json();
    expect(body.error).toContain('요청이 너무 많습니다');
    expect(mocks.executeResilientApiCall).not.toHaveBeenCalled();
  });

  it('c: returns normal response schema when authenticated and within rate limit', async () => {
    const res = await POST(makeReq({ text: '안녕하세요' }));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.originalText).toBe('안녕하세요');
    expect(body.translatedText).toBe('Hello');
    expect(body.sourceLang).toBe('ko');
    expect(body.targetLang).toBe('en');
    expect(body.engine).toBe('DeepL Pro API');
    expect(mocks.executeResilientApiCall).toHaveBeenCalledTimes(1);
  });

  it('d: verifies rate limit key contains caller uid', async () => {
    await POST(makeReq({ text: '안녕하세요' }));
    expect(mocks.checkRateLimit).toHaveBeenCalledWith('extapi_translate_user-1', 200, 3600);
  });
});
