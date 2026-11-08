import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, renderHook } from '@testing-library/react';
import type { FormEvent } from 'react';

const sdk = vi.hoisted(() => ({ signUp: vi.fn(), getSession: vi.fn(), refreshSession: vi.fn(),
  exchangeCodeForSession: vi.fn(), verifyOtp: vi.fn(), updateUser: vi.fn(), replace: vi.fn(), push: vi.fn() }));
vi.mock('@/lib/v2/supabase', async original => ({ ...await original<typeof import('@/lib/v2/supabase')>(),
  getSupabaseClient: () => ({ auth: sdk }) }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: sdk.push, replace: sdk.replace }) }));
vi.mock('@/contexts/LanguageContext', () => ({ useLanguage: () => ({ lang: 'ko', t: (key: string) => key }) }));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

import { useRegisterMasterForm } from '@/app/[lang]/register/hooks/useRegisterMasterForm';
import { completeEmailAction } from '@/lib/v2/auth';

beforeEach(() => {
  vi.clearAllMocks();
  sessionStorage.clear();
  sdk.signUp.mockResolvedValue({ data: { user: null, session: null }, error: null });
  sdk.exchangeCodeForSession.mockResolvedValue({ data: { session: null }, error: null });
  window.history.replaceState(null, '', '/ko/register');
});
afterEach(cleanup);

describe('W4 signup and email actions', () => {
  it('가입은 Supabase 신원만 만들고 확인 전 회사 쓰기는 하지 않는다', async () => {
    const network = vi.fn();
    vi.stubGlobal('fetch', network);
    const { result } = renderHook(useRegisterMasterForm);
    act(() => {
      result.current.setName('Owner'); result.current.setCompanyName('W4');
      result.current.setEmailId('owner'); result.current.setPassword('Valid!password12');
      result.current.setAgreeTerms(true); result.current.setAgreePrivacy(true); result.current.setAgreeDpa(true);
    });
    await act(async () => { await result.current.handleRegister({ preventDefault() {} } as FormEvent); });
    expect(sdk.signUp).toHaveBeenCalledExactlyOnceWith({ email: 'owner@gmail.com', password: 'Valid!password12',
      options: { emailRedirectTo: `${window.location.origin}/ko/auth/action?type=signup` } });
    expect(network).not.toHaveBeenCalled();
    expect(sdk.push).toHaveBeenCalledWith('/ko/verify-email');
    expect(JSON.stringify(Object.values(sessionStorage))).not.toContain('Valid!password12');
    vi.unstubAllGlobals();
  });

  it.each([
    '?code=', '?code=one&code=two', '?code=a%2Cb', '?code=one&type=unknown',
    '?code=one&type=signup&redirectTo=https%3A%2F%2Fevil.example',
    '?code=one&type=signup&type=recovery', '?token_hash=x&type=signup&code=one',
  ])('변형 action %s를 SDK 호출 전에 거부하고 URL을 지운다', async query => {
    window.history.replaceState(null, '', `/ko/auth/action${query}`);
    await expect(completeEmailAction(window.location.href)).rejects.toThrow();
    expect(sdk.exchangeCodeForSession).not.toHaveBeenCalled();
    expect(sdk.verifyOtp).not.toHaveBeenCalled();
    expect(window.location.search).toBe('');
  });

  it('확인 action은 한 번만 교환하고 재사용과 공급자 만료 오류를 거부한다', async () => {
    const url = `${window.location.origin}/ko/auth/action?code=valid-code&type=signup`;
    sdk.exchangeCodeForSession.mockResolvedValue({ data: { session: { user: { id: crypto.randomUUID() } } }, error: null });
    await expect(completeEmailAction(url)).resolves.toMatchObject({ type: 'signup', redirectTo: '/ko/join-company' });
    await expect(completeEmailAction(url)).rejects.toThrow();
    expect(sdk.exchangeCodeForSession).toHaveBeenCalledTimes(1);
    sdk.exchangeCodeForSession.mockResolvedValue({ data: { session: null }, error: new Error('expired') });
    await expect(completeEmailAction(`${window.location.origin}/ko/auth/action?code=expired-code&type=recovery`)).rejects.toThrow();
  });
});
