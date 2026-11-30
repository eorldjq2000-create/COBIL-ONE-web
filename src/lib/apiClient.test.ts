import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { setAuthProviderForTest } from '@/lib/v2/auth';
import { setRequestCompany } from '@/lib/v2/requestCompany';
import { apiFetch, useApiClient } from './apiClient';

describe('apiClient', () => {
  const fetchMock = vi.fn();
  let resetAuth: () => void = () => {};

  beforeEach(() => {
    vi.clearAllMocks();
    fetchMock.mockResolvedValue(new Response(JSON.stringify({ ok: true }), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    resetAuth = setAuthProviderForTest({
      getSession: async () => ({ data: { session: null }, error: null }),
      signInWithPassword: vi.fn(),
      signInWithOAuth: vi.fn(),
      signOut: vi.fn(),
    });
  });

  afterEach(() => {
    setRequestCompany(null);
    resetAuth();
    vi.unstubAllGlobals();
  });

  it('1. 로그인 상태(Supabase 세션 있음): Authorization Bearer 헤더 주입', async () => {
    setAuthProviderForTest({
      getSession: async () => ({
        data: { session: { access_token: 'dummy-id-token' } as any },
        error: null,
      }),
      signInWithPassword: vi.fn(),
      signInWithOAuth: vi.fn(),
      signOut: vi.fn(),
    });

    const res = await apiFetch('/api/test');
    expect(res.status).toBe(200);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    const [calledUrl, calledInit] = fetchMock.mock.calls[0];
    expect(calledUrl).toBe('/api/test');
    expect(calledInit.headers['Authorization']).toBe('Bearer dummy-id-token');
    expect(calledInit.headers['Content-Type']).toBe('application/json');
    expect(calledInit.credentials).toBe('same-origin');
  });

  it('2. 비로그인(Supabase 세션 없음): Authorization 헤더 없이 요청 전송, 예외 미발생', async () => {
    setAuthProviderForTest({
      getSession: async () => ({ data: { session: null }, error: null }),
      signInWithPassword: vi.fn(),
      signInWithOAuth: vi.fn(),
      signOut: vi.fn(),
    });

    const res = await expect(apiFetch('/api/test')).resolves.toBeDefined();
    expect(fetchMock).toHaveBeenCalledTimes(1);

    const [calledUrl, calledInit] = fetchMock.mock.calls[0];
    expect(calledUrl).toBe('/api/test');
    expect(calledInit.headers['Authorization']).toBeUndefined();
    expect(calledInit.headers['Content-Type']).toBe('application/json');
    expect(calledInit.credentials).toBe('same-origin');
  });

  it('3. getAccessToken() 이 throw: 무인증 요청으로 폴백하지 않고 에러를 전파 (§보안 fail-closed)', async () => {
    setAuthProviderForTest({
      getSession: async () => { throw new Error('Token generation failed'); },
      signInWithPassword: vi.fn(),
      signInWithOAuth: vi.fn(),
      signOut: vi.fn(),
    });

    await expect(apiFetch('/api/test')).rejects.toThrow('Token generation failed');
    expect(fetchMock).not.toHaveBeenCalled();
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

  const setupAuth = () => setAuthProviderForTest({
    getSession: async () => ({ data: { session: { access_token: 'dummy-id-token' } as any }, error: null }),
    signInWithPassword: vi.fn(), signInWithOAuth: vi.fn(), signOut: vi.fn(),
  });

  it('A1: 저장 후 apiFetch(\'/api/v2/r/x\', { headers: { \'x-company-id\': \'CO_A\' } }) -> fetch에 넘어간 headers의 x-company-id가 U', async () => {
    setupAuth();
    const U = '11111111-1111-4111-8111-111111111111';
    setRequestCompany({ id: U, code: 'CO_A' });

    await apiFetch('/api/v2/r/x', { headers: { 'x-company-id': 'CO_A' } });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const calledHeaders = fetchMock.mock.calls[0][1].headers;
    expect(calledHeaders['x-company-id']).toBe(U);
    const companyKeys = Object.keys(calledHeaders).filter((k) => k.toLowerCase() === 'x-company-id');
    expect(companyKeys).toEqual(['x-company-id']);
  });

  it('A2: 헤더 없이 부르면 U 가 붙는다', async () => {
    setupAuth();
    const U = '11111111-1111-4111-8111-111111111111';
    setRequestCompany({ id: U, code: 'CO_A' });

    await apiFetch('/api/v2/r/x');
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const calledHeaders = fetchMock.mock.calls[0][1].headers;
    expect(calledHeaders['x-company-id']).toBe(U);
  });

  it('A3: \'/api/legacy/x\' 는 헤더를 추가하지 않는다', async () => {
    setupAuth();
    const U = '11111111-1111-4111-8111-111111111111';
    setRequestCompany({ id: U, code: 'CO_A' });

    await apiFetch('/api/legacy/x');
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const calledHeaders = fetchMock.mock.calls[0][1].headers;
    expect(calledHeaders['x-company-id']).toBeUndefined();
  });

  it('K2-1: v2 쓰기 요청(POST)에 Idempotency-Key 를 자동 첨부한다', async () => {
    setupAuth();
    await apiFetch('/api/v2/me/license', { method: 'POST', body: JSON.stringify({ action: 'ACTIVATE' }) });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const calledHeaders = fetchMock.mock.calls[0][1].headers;
    expect(typeof calledHeaders['Idempotency-Key']).toBe('string');
    expect(calledHeaders['Idempotency-Key'].length).toBeGreaterThan(0);
  });

  it('K2-2: 호출자가 명시한 Idempotency-Key 는 덮어쓰지 않는다', async () => {
    setupAuth();
    await apiFetch('/api/v2/me/license', {
      method: 'POST',
      headers: { 'Idempotency-Key': 'caller-fixed-key' },
      body: JSON.stringify({ action: 'ACTIVATE' }),
    });
    const calledHeaders = fetchMock.mock.calls[0][1].headers;
    expect(calledHeaders['Idempotency-Key']).toBe('caller-fixed-key');
  });

  it('K2-3: v2 GET 요청 및 레거시 POST 요청에는 Idempotency-Key 를 붙이지 않는다', async () => {
    setupAuth();
    await apiFetch('/api/v2/r/x');
    await apiFetch('/api/legacy/x', { method: 'POST', body: '{}' });
    expect(fetchMock.mock.calls[0][1].headers['Idempotency-Key']).toBeUndefined();
    expect(fetchMock.mock.calls[1][1].headers['Idempotency-Key']).toBeUndefined();
  });
});
