import { afterEach, describe, expect, it, vi } from 'vitest';

const { apiFetchMock } = vi.hoisted(() => ({
  apiFetchMock: vi.fn<(...args: unknown[]) => Promise<Response>>(async () => {
    throw new Error('NETWORK_FORBIDDEN_IN_TEST');
  }),
}));
vi.mock('@/lib/apiClient', () => ({ apiFetch: apiFetchMock }));

import { fetchExternalContext } from './fetchExternalContext';

describe('fetchExternalContext', () => {
  afterEach(() => {
    delete process.env.NEXT_PUBLIC_COBIL_LOCAL_MODE;
    vi.unstubAllGlobals();
    apiFetchMock.mockClear();
  });

  it('로컬 설치판에서는 외부 문맥을 부르지 않고 빈 문자열을 돌려준다', async () => {
    process.env.NEXT_PUBLIC_COBIL_LOCAL_MODE = 'true';
    const fetchSpy = vi.fn(async () => {
      throw new Error('NETWORK_FORBIDDEN_IN_TEST');
    });
    vi.stubGlobal('fetch', fetchSpy);
    await expect(fetchExternalContext('서울 날씨')).resolves.toBe('');
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(apiFetchMock).not.toHaveBeenCalled();
  });

  it('클라우드 모드에서는 환율 응답을 문맥에 넣는다', async () => {
    const fetchSpy = vi.fn(async (input: RequestInfo | URL) => {
      if (String(input).startsWith('https://open.er-api.com/')) {
        return new Response(JSON.stringify({ rates: { KRW: 1400 } }), { status: 200 });
      }
      return new Response('{}', { status: 500 });
    });
    vi.stubGlobal('fetch', fetchSpy);
    apiFetchMock.mockResolvedValueOnce(new Response('{}', { status: 500 }));
    const text = await fetchExternalContext('서울 날씨');
    expect(text).toContain('1달러 = 1400.00원');
    expect(fetchSpy.mock.calls[0]?.[0]).toBe('https://open.er-api.com/v6/latest/USD');
  });
});
