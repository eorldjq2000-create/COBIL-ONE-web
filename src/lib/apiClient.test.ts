import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const mocks = vi.hoisted(() => ({
  mockAuth: {
    currentUser: null as { getIdToken: () => Promise<string> } | null,
  },
}));

vi.mock('@/lib/firebase', () => ({
  auth: mocks.mockAuth,
}));

import { apiFetch, useApiClient } from './apiClient';

describe('apiClient', () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
    fetchMock.mockResolvedValue(new Response(JSON.stringify({ ok: true }), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    mocks.mockAuth.currentUser = null;
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('1. 로그인 상태(auth.currentUser 있음): Authorization Bearer 헤더 주입', async () => {
    mocks.mockAuth.currentUser = {
      getIdToken: vi.fn().mockResolvedValue('dummy-id-token'),
    };

    const res = await apiFetch('/api/test');
    expect(res.status).toBe(200);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    const [calledUrl, calledInit] = fetchMock.mock.calls[0];
    expect(calledUrl).toBe('/api/test');
    expect(calledInit.headers['Authorization']).toBe('Bearer dummy-id-token');
    expect(calledInit.headers['Content-Type']).toBe('application/json');
    expect(calledInit.credentials).toBe('include');
  });

  it('2. 비로그인(auth.currentUser 없음): Authorization 헤더 없이 요청 전송, 예외 미발생', async () => {
    mocks.mockAuth.currentUser = null;

    const res = await expect(apiFetch('/api/test')).resolves.toBeDefined();
    expect(fetchMock).toHaveBeenCalledTimes(1);

    const [calledUrl, calledInit] = fetchMock.mock.calls[0];
    expect(calledUrl).toBe('/api/test');
    expect(calledInit.headers['Authorization']).toBeUndefined();
    expect(calledInit.headers['Content-Type']).toBe('application/json');
    expect(calledInit.credentials).toBe('include');
  });

  it('3. getIdToken() 이 throw: Authorization 헤더 없이 요청 전송 및 warn 폴백 유지', async () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    mocks.mockAuth.currentUser = {
      getIdToken: vi.fn().mockRejectedValue(new Error('Token generation failed')),
    };

    const res = await apiFetch('/api/test');
    expect(res.status).toBe(200);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    const [calledUrl, calledInit] = fetchMock.mock.calls[0];
    expect(calledUrl).toBe('/api/test');
    expect(calledInit.headers['Authorization']).toBeUndefined();
    expect(calledInit.headers['Content-Type']).toBe('application/json');
    expect(warnSpy).toHaveBeenCalledWith(
      '[ApiClient] Failed to refresh Firebase token dynamically:',
      expect.any(Error)
    );
    warnSpy.mockRestore();
  });

  it('4. 기본 Content-Type 이 application/json, 호출자 지정 시 우선', async () => {
    // 4-1 default
    await apiFetch('/api/test');
    expect(fetchMock.mock.calls[0][1].headers['Content-Type']).toBe('application/json');

    // 4-2 custom override
    await apiFetch('/api/custom', {
      headers: {
        'Content-Type': 'multipart/form-data',
        'X-Custom-Header': 'custom-val',
      },
    });
    const customInit = fetchMock.mock.calls[1][1];
    expect(customInit.headers['Content-Type']).toBe('multipart/form-data');
    expect(customInit.headers['X-Custom-Header']).toBe('custom-val');
  });

  it('5. FormData 바디: Content-Type 헤더 생략 (브라우저가 boundary 주입하도록)', async () => {
    const formData = new FormData();
    formData.append('key', 'value');

    await apiFetch('/api/upload', {
      method: 'POST',
      body: formData,
    });

    const callInit = fetchMock.mock.calls[0][1];
    expect(callInit.headers['Content-Type']).toBeUndefined();
  });

  it('6. JSON 문자열 바디: Content-Type application/json 기본 적용', async () => {
    await apiFetch('/api/json', {
      method: 'POST',
      body: JSON.stringify({ message: 'hello' }),
    });

    const callInit = fetchMock.mock.calls[0][1];
    expect(callInit.headers['Content-Type']).toBe('application/json');
  });

  it('7. FormData 바디에 호출자가 Content-Type 명시 시 해당 값 유지', async () => {
    const formData = new FormData();
    await apiFetch('/api/upload-custom', {
      method: 'POST',
      headers: {
        'Content-Type': 'multipart/form-data; boundary=custom-boundary',
      },
      body: formData,
    });

    const callInit = fetchMock.mock.calls[0][1];
    expect(callInit.headers['Content-Type']).toBe('multipart/form-data; boundary=custom-boundary');
  });

  it('8. useApiClient() 가 apiFetch 와 같은 함수를 반환', () => {
    const client = useApiClient();
    expect(client).toBe(apiFetch);
  });
});
