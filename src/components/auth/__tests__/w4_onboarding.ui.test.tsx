import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import React from 'react';
import { act, cleanup, fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react';
import type { FormEvent } from 'react';

const sdk = vi.hoisted(() => ({ signUp: vi.fn(), getSession: vi.fn(), refreshSession: vi.fn(),
  exchangeCodeForSession: vi.fn(), verifyOtp: vi.fn(), updateUser: vi.fn(), replace: vi.fn(), push: vi.fn() }));
const authState = vi.hoisted(() => ({
  user: { id: '43000000-0000-4000-a000-000000000001', email: 'staff@example.test', emailVerified: true },
  reload: vi.fn(), select: vi.fn(),
}));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ currentUser: authState.user,
  me: { companies: [{ id: '44000000-0000-4000-a000-000000000001' }] },
  reloadProfile: authState.reload, selectCompany: authState.select }) }));
vi.mock('@/lib/v2/supabase', async original => ({ ...await original<typeof import('@/lib/v2/supabase')>(),
  getSupabaseClient: () => ({ auth: sdk }) }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: sdk.push, replace: sdk.replace }) }));
vi.mock('@/contexts/LanguageContext', () => ({ useLanguage: () => ({ lang: 'ko', t: (key: string) => key }) }));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

import { useRegisterMasterForm } from '@/app/[lang]/register/hooks/useRegisterMasterForm';
import { completeEmailAction } from '@/lib/v2/auth';
import JoinCompanyContent from '@/app/[lang]/join-company/components/JoinCompanyContent';

beforeEach(() => {
  vi.clearAllMocks();
  sessionStorage.clear();
  sdk.signUp.mockResolvedValue({ data: { user: null, session: null }, error: null });
  sdk.exchangeCodeForSession.mockResolvedValue({ data: { session: null }, error: null });
  sdk.getSession.mockResolvedValue({ data: { session: { access_token: 'fixture-session', user: authState.user } }, error: null });
  authState.reload.mockResolvedValue(undefined);
  authState.select.mockResolvedValue(undefined);
  authState.user.emailVerified = true;
  window.history.replaceState(null, '', '/ko/register');
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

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

  const consent = { agree_terms: true, agree_privacy: true, agree_marketing: false };
  function inviteDraft() {
    sessionStorage.setItem('w4:onboarding', JSON.stringify({ kind: 'join', email: authState.user.email,
      token: 'A'.repeat(43), display_name: 'Staff', ...consent }));
  }
  const joined = { ok: true, company_id: '44000000-0000-4000-a000-000000000001',
    member_id: '45000000-0000-4000-a000-000000000001', membership_id: '46000000-0000-4000-a000-000000000001' };

  it('실제 합류 폼은 초대와 동의만 보내고 프로필 재조회 뒤 회사 UUID를 선택한다', async () => {
    inviteDraft();
    const network = vi.fn(async () => Response.json(joined, { status: 201 }));
    vi.stubGlobal('fetch', network);
    const view = render(<JoinCompanyContent />);
    await screen.findByDisplayValue('Staff');
    fireEvent.submit(view.container.querySelector('form')!);
    fireEvent.submit(view.container.querySelector('form')!);
    await waitFor(() => expect(sdk.replace).toHaveBeenCalledWith('/ko/dashboard'));
    expect(network).toHaveBeenCalledTimes(1);
    const [path, init] = network.mock.calls[0] as unknown as [string, RequestInit];
    expect(path).toBe('/api/v2/onboarding/join');
    expect(init.method).toBe('POST');
    expect(Object.keys(JSON.parse(init.body as string)).sort()).toEqual([
      'agree_marketing', 'agree_privacy', 'agree_terms', 'display_name', 'token',
    ]);
    expect(JSON.parse(init.body as string).token.length === 43).toBe(true);
    expect(new Headers(init.headers).has('idempotency-key')).toBe(true);
    expect(authState.reload).toHaveBeenCalledTimes(1);
    expect(authState.select).toHaveBeenCalledWith(joined.company_id);
    expect(sessionStorage.getItem('w4:onboarding')).toBeNull();
  });

  it('실패·재마운트 뒤 같은 입력은 같은 작업 키를 쓰고 가짜 권한은 보내지 않는다', async () => {
    inviteDraft();
    const network = vi.fn(async () => Response.json({ error: { code: 'ONBOARDING_UNAVAILABLE' } }, { status: 503 }));
    vi.stubGlobal('fetch', network);
    const first = render(<JoinCompanyContent />);
    await screen.findByDisplayValue('Staff');
    fireEvent.submit(first.container.querySelector('form')!);
    await screen.findByRole('alert');
    first.unmount();
    const second = render(<JoinCompanyContent />);
    await screen.findByDisplayValue('Staff');
    fireEvent.submit(second.container.querySelector('form')!);
    await screen.findByRole('alert');
    expect(network).toHaveBeenCalledTimes(2);
    const inits = network.mock.calls.map(call => (call as unknown as [string, RequestInit])[1]);
    expect(new Headers(inits[0].headers).get('idempotency-key') === new Headers(inits[1].headers).get('idempotency-key')).toBe(true);
    expect(inits[0].body === inits[1].body).toBe(true);
    expect(Object.hasOwn(JSON.parse(inits[0].body as string), 'role')).toBe(false);
    expect(authState.select).not.toHaveBeenCalled();
  });

  it('회사코드만 있거나 이메일 미확인이면 업무 소속 쓰기를 시작하지 않는다', async () => {
    const network = vi.fn();
    vi.stubGlobal('fetch', network);
    const view = render(<JoinCompanyContent />);
    fireEvent.change(screen.getByLabelText('auth.optionalCompanyCode'), { target: { value: 'CODEONLY' } });
    fireEvent.submit(view.container.querySelector('form')!);
    await screen.findByRole('alert');
    expect(network).not.toHaveBeenCalled();
    view.unmount();
    authState.user.emailVerified = false;
    render(<JoinCompanyContent />);
    expect(screen.queryByRole('button', { name: 'auth.acceptInvite' })).toBeNull();
    expect(screen.getByRole('link', { name: 'auth.checkEmail' }).getAttribute('href')).toBe('/ko/verify-email');
  });

  it('다른 계정으로 전환하면 이전 입력·동의·초대 값을 즉시 비운다', async () => {
    inviteDraft();
    const original = authState.user;
    const view = render(<JoinCompanyContent />);
    await screen.findByDisplayValue('Staff');
    authState.user = { ...original, id: crypto.randomUUID(), email: 'other@example.test' };
    view.rerender(<JoinCompanyContent />);
    expect((screen.getByLabelText('이름 (사내 표출용)') as HTMLInputElement).value === '').toBe(true);
    expect((screen.getByLabelText('auth.inviteToken') as HTMLInputElement).value.length).toBe(0);
    expect((screen.getByLabelText('이용약관 동의 (필수)') as HTMLInputElement).checked).toBe(false);
    authState.user = original;
  });
});
