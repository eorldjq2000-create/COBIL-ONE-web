// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { apiFetch } from '@/lib/apiClient';
import { setAuthProviderForTest } from './auth';
import { fakeAuth, jsonResponse } from './__tests__/fixtures';

describe('v1 클라이언트의 Supabase 세션 전환', () => {
  let restore: () => void;
  let auth: ReturnType<typeof fakeAuth>;
  beforeEach(() => { auth = fakeAuth(); restore = setAuthProviderForTest(auth.provider); });
  afterEach(() => { restore(); vi.unstubAllGlobals(); });
  it('Supabase 토큰만 사용하고 v1의 401은 한 번 반환하며 이전 안내 이벤트를 보낸다', async () => {
    const fetcher = vi.fn<typeof fetch>(async () => jsonResponse({ error: 'MFA_REQUIRED' }, 401));
    const notice = vi.fn();
    const redirect = vi.fn();
    window.addEventListener('cobil:legacy-api-unavailable', notice);
    window.addEventListener('cobil:mfa-required', redirect);
    vi.stubGlobal('fetch', fetcher);
    const response = await apiFetch('/api/orders', { headers: { Authorization: 'obsolete' } });
    expect(response.status).toBe(401);
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(new Headers(fetcher.mock.calls[0][1]?.headers).get('authorization')).toBe('Bearer fake-access-token');
    expect(notice).toHaveBeenCalledTimes(1);
    expect(redirect).not.toHaveBeenCalled();
    expect(auth.methods.signOut).not.toHaveBeenCalled();
    window.removeEventListener('cobil:legacy-api-unavailable', notice);
    window.removeEventListener('cobil:mfa-required', redirect);
  });
  it.each(['https://other.example.test/api/orders', '//other.example.test/api/orders', '/api/../outside'])('인증 정보의 외부 전송 경로 %s를 거부한다', async path => {
    const fetcher = vi.fn(); vi.stubGlobal('fetch', fetcher);
    await expect(apiFetch(path)).rejects.toThrow('INVALID_API_PATH');
    expect(fetcher).not.toHaveBeenCalled();
  });
  it('세션 조회 오류가 나면 무인증 요청으로 폴백하지 않는다', async () => {
    auth.methods.getSession.mockRejectedValueOnce(new Error('Unavailable'));
    const fetcher = vi.fn(); vi.stubGlobal('fetch', fetcher);
    await expect(apiFetch('/api/orders')).rejects.toThrow('Unavailable');
    expect(fetcher).not.toHaveBeenCalled();
  });
});
