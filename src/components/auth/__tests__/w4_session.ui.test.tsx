import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setAuthProviderForTest } from '@/lib/v2/auth';
import { invalidateV2Scope, v2Fetch } from '@/lib/v2/client';
import { deferred, fakeAuth, jsonResponse } from '@/lib/v2/__tests__/fixtures';
import React from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
const queue = vi.hoisted(() => ({ isOnline: false, pendingQueueCount: 2, flushQueue: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ back: vi.fn(), push: vi.fn() }), useParams: () => ({ lang: 'ko' }) }));
vi.mock('@/contexts/LanguageContext', () => ({ useLanguage: () => ({ t: (key: string) => key, setLang: vi.fn(), lang: 'ko' }) }));
vi.mock('@/hooks/settings/useAppPreferences', () => ({ useAppPreferences: () => ({ theme: 'light', setTheme: vi.fn(),
  swipeSensitivity: 'medium', handleSaveSwipeSensitivity: vi.fn() }) }));
vi.mock('@/hooks/useMobileQuickSettings', () => ({ useMobileQuickSettings: () => ({ mounted: false, actions: [], toggleAction: vi.fn() }) }));
vi.mock('@/contexts/OfflineSyncQueueContext', () => ({ useOfflineSyncQueueContext: () => queue }));
vi.mock('@/components/mobile/MobileHeaderLogo', () => ({ default: () => null }));
import MobileSettingsContent from '@/app/[lang]/mobile/settings/components/MobileSettingsContent';

describe('W4 session refresh', () => {
  let sdk: ReturnType<typeof fakeAuth>;
  let restore: () => void;
  const network = vi.fn<typeof fetch>();
  beforeEach(() => {
    sdk = fakeAuth();
    restore = setAuthProviderForTest(sdk.provider);
    vi.stubGlobal('fetch', network.mockReset());
  });
  afterEach(() => { cleanup(); restore(); vi.unstubAllGlobals(); });

  it('동시 401은 갱신 한 번과 동일 본문·범위·작업 키로 한 번만 재시도한다', async () => {
    const pending = deferred<Awaited<ReturnType<typeof sdk.methods.refreshSession>>>();
    sdk.methods.refreshSession.mockReturnValue(pending.promise);
    const calls: RequestInit[] = [];
    network.mockImplementation(async (_url, init) => {
      calls.push(init!);
      return new Headers(init?.headers).get('authorization') === 'Bearer renewed'
        ? jsonResponse({ ok: true }) : jsonResponse({ error: { code: 'UNAUTHORIZED' } }, 401);
    });
    const signal = new AbortController().signal;
    const input = { method: 'POST', body: JSON.stringify({ note: '작성 중' }), signal,
      companyId: crypto.randomUUID(), branchId: crypto.randomUUID(),
      headers: { 'Idempotency-Key': crypto.randomUUID(), 'X-Request-Tag': 'w4' } };
    const work = Promise.all([v2Fetch('/api/v2/d/purchase-orders', input), v2Fetch('/api/v2/d/purchase-orders', input)]);
    await vi.waitFor(() => expect(sdk.methods.refreshSession).toHaveBeenCalledTimes(1));
    const current = await sdk.methods.getSession();
    const renewed = { ...current.data.session!, access_token: 'renewed' };
    sdk.methods.getSession.mockResolvedValue({ data: { session: renewed }, error: null });
    pending.resolve({ data: { session: renewed, user: renewed.user }, error: null });
    expect(await work).toEqual([{ ok: true }, { ok: true }]);
    expect(calls).toHaveLength(4);
    for (const call of calls) {
      expect(call.body).toBe(input.body);
      expect(call.signal).toBe(signal);
      expect(new Headers(call.headers).get('idempotency-key')).toBe(input.headers['Idempotency-Key']);
      expect(new Headers(call.headers).get('x-company-id')).toBe(input.companyId);
      expect(new Headers(call.headers).get('x-branch-id')).toBe(input.branchId);
      expect(new Headers(call.headers).get('x-request-tag')).toBe('w4');
    }
    expect(sdk.methods.signOut).not.toHaveBeenCalled();
  });

  it('갱신 실패 여러 건은 로그아웃과 로그인 이동을 한 번만 수행한다', async () => {
    network.mockResolvedValue(jsonResponse({}, 401));
    const navigate = vi.fn();
    const result = await Promise.allSettled(Array.from({ length: 4 }, () => v2Fetch('/api/v2/me', { navigate })));
    expect(result.every(value => value.status === 'rejected')).toBe(true);
    expect(sdk.methods.refreshSession).toHaveBeenCalledTimes(1);
    expect(sdk.methods.signOut).toHaveBeenCalledTimes(1);
    expect(navigate).toHaveBeenCalledTimes(1);
  });

  it('대기 중 다른 계정으로 바뀌면 요청 재전송·새 계정 로그아웃을 하지 않는다', async () => {
    const reply = deferred<Response>();
    network.mockReturnValueOnce(reply.promise);
    const work = v2Fetch('/api/v2/me');
    await vi.waitFor(() => expect(network).toHaveBeenCalledTimes(1));
    const current = await sdk.methods.getSession();
    sdk.methods.getSession.mockResolvedValue({ data: { session: {
      ...current.data.session!, access_token: 'other-session', user: { id: crypto.randomUUID() },
    } }, error: null });
    reply.resolve(jsonResponse({}, 401));
    await expect(work).rejects.toMatchObject({ code: 'SESSION_CHANGED' });
    expect(network).toHaveBeenCalledTimes(1);
    expect(sdk.methods.refreshSession).not.toHaveBeenCalled();
    expect(sdk.methods.signOut).not.toHaveBeenCalled();
  });

  it('늦은 이전 계정의 성공 응답도 폐기한다', async () => {
    const reply = deferred<Response>();
    network.mockReturnValueOnce(reply.promise);
    const work = v2Fetch('/api/v2/me');
    await vi.waitFor(() => expect(network).toHaveBeenCalledTimes(1));
    sdk.methods.getSession.mockResolvedValue({ data: { session: null }, error: null });
    reply.resolve(jsonResponse({ ok: true }));
    await expect(work).rejects.toMatchObject({ code: 'SESSION_CHANGED' });
  });

  it.each(['MFA_REQUIRED', 'FORBIDDEN', 'V1_AUTH_REMOVED'])('403 %s는 갱신하지 않는다', async code => {
    network.mockResolvedValue(jsonResponse({ error: { code } }, 403));
    await expect(v2Fetch('/api/v2/me')).rejects.toMatchObject({ status: 403, code });
    expect(sdk.methods.refreshSession).not.toHaveBeenCalled();
    expect(sdk.methods.signOut).not.toHaveBeenCalled();
  });

  it('회사 전환 전 시작한 성공 응답은 새 회사 상태에 반영하지 않는다', async () => {
    const reply = deferred<Response>();
    network.mockReturnValueOnce(reply.promise);
    const work = v2Fetch('/api/v2/r/items', { companyId: crypto.randomUUID() });
    await vi.waitFor(() => expect(network).toHaveBeenCalledTimes(1));
    invalidateV2Scope();
    reply.resolve(jsonResponse({ rows: [] }));
    await expect(work).rejects.toMatchObject({ code: 'SCOPE_CHANGED' });
  });

  it('늦은 401은 완료된 옛 갱신 결과 대신 현재 세션 토큰으로 재시도한다', async () => {
    const late = deferred<Response>();
    const current = (await sdk.methods.getSession()).data.session!;
    network.mockReturnValueOnce(late.promise);
    const original = v2Fetch('/api/v2/me');
    await vi.waitFor(() => expect(network).toHaveBeenCalledTimes(1));
    const renewed = { ...current, access_token: 'renewed' };
    sdk.methods.refreshSession.mockImplementation(async () => {
      sdk.methods.getSession.mockResolvedValue({ data: { session: renewed }, error: null });
      return { data: { session: renewed, user: renewed.user }, error: null };
    });
    network.mockResolvedValueOnce(jsonResponse({}, 401)).mockResolvedValueOnce(jsonResponse({ ok: true }));
    await v2Fetch('/api/v2/me');
    sdk.methods.getSession.mockResolvedValue({ data: { session: { ...current, access_token: 'latest' } }, error: null });
    network.mockResolvedValueOnce(jsonResponse({ ok: true }));
    late.resolve(jsonResponse({}, 401));
    await original;
    expect(new Headers(network.mock.calls.at(-1)![1]?.headers).get('authorization') === 'Bearer latest').toBe(true);
    expect(sdk.methods.refreshSession).toHaveBeenCalledTimes(1);
    expect(sdk.methods.signOut).not.toHaveBeenCalled();
  });

  it.each(['V1_AUTH_REMOVED', 'MFA_REQUIRED'])('401 %s는 세션 만료로 처리하지 않는다', async code => {
    network.mockResolvedValue(jsonResponse({ error: { code } }, 401));
    await expect(v2Fetch('/api/v2/me')).rejects.toMatchObject({ status: 401, code });
    expect(sdk.methods.refreshSession).not.toHaveBeenCalled();
    expect(sdk.methods.signOut).not.toHaveBeenCalled();
  });

  it('모바일 설정은 공용 큐의 연결·대기 상태를 표시하고 오프라인 전송을 막는다', async () => {
    queue.isOnline = false; queue.pendingQueueCount = 2; queue.flushQueue.mockReset().mockResolvedValue(undefined);
    const view = render(<MobileSettingsContent />);
    const sync = screen.getByRole('button', { name: '수동 동기화' });
    expect((sync as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(sync);
    expect(queue.flushQueue).not.toHaveBeenCalled();
    queue.isOnline = true;
    view.rerender(<MobileSettingsContent />);
    fireEvent.click(screen.getByRole('button', { name: '수동 동기화' }));
    await vi.waitFor(() => expect(queue.flushQueue).toHaveBeenCalledTimes(1));
    expect(screen.queryByText('오프라인 큐 수동 동기화가 완료되었습니다.')).toBeNull();
    expect(screen.getByRole('status').textContent?.trim()).toBe('2 auth.queuePending');
    queue.pendingQueueCount = 0;
    view.rerender(<MobileSettingsContent />);
    expect(screen.getByRole('status').textContent?.trim()).toBe('0 auth.queueEmpty');
    expect(screen.queryByText('99')).toBeNull();
  });
});
