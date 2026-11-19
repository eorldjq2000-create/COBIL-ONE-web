import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { AuthChangeEvent, Session } from '@supabase/supabase-js';

const mocks = vi.hoisted(() => ({
  replace: vi.fn(), signOut: vi.fn(), getSession: vi.fn(), unsubscribe: vi.fn(),
  fetchProfile: vi.fn(),
  authChange: null as null | ((event: AuthChangeEvent, session: Session | null) => void),
  path: '/ko/hr/contracts',
}));
vi.mock('next/navigation', () => ({ usePathname: () => mocks.path, useRouter: () => ({ replace: mocks.replace }) }));
vi.mock('@/contexts/LanguageContext', () => ({ useLanguage: () => ({ lang: 'ko', t: (key: string) => key }) }));
vi.mock('@/lib/v2/supabase', () => ({ getSupabaseClient: () => ({ auth: {
  getSession: mocks.getSession, signOut: mocks.signOut,
  onAuthStateChange: (callback: typeof mocks.authChange) => {
    mocks.authChange = callback;
    return { data: { subscription: { unsubscribe: mocks.unsubscribe } } };
  },
  mfa: {
    listFactors: vi.fn(async () => ({ data: { totp: [{ id: 'factor', status: 'verified' }] }, error: null })),
    challenge: vi.fn(async () => ({ data: { id: 'challenge' }, error: null })),
    verify: vi.fn(async () => ({ data: {}, error: null })),
    getAuthenticatorAssuranceLevel: vi.fn(async () => ({ data: { currentLevel: 'aal2' }, error: null })),
  },
} }) }));

import { AuthProvider, useAuth } from '@/contexts/AuthContext';
import { resolveCompanyHeader } from '@/lib/v2/requestCompany';

const companyId = 'c0000000-0000-4000-a000-000000000001';
const memberId = 'e1000000-0000-4000-a000-000000000001';
const user_id = 'a1000000-0000-4000-a000-000000000001';
const branchId = 'b0000000-0000-4000-a000-000000000001';
const session = { access_token: 'local-session', user: { id: user_id, email: 'fixture@example.test', email_confirmed_at: '2026-01-01', factors: [] } } as unknown as Session;
const profile = {
  authUserId: user_id, isPlatformOperator: false, operatorMfaOk: false, aal: 'aal2', requiresMfa: true,
  currentCompanyId: companyId, companies: [{ id: companyId, code: 'CO_TEST', name: '테스트회사', memberId }],
  memberships: [{ companyId, memberId, membershipId: memberId, status: 'ACTIVE', validFrom: '2026-01-01', validTo: null }],
  profile: {
    company: { id: companyId, code: 'CO_TEST', name: '테스트회사', status: 'ACTIVE' },
    member: { id: memberId, name: '담당자', status: 'ACTIVE' }, grade: { code: 'LEAD', name: '지점장', rank: 80 },
    employee: { id: memberId, code: 'EMP001', branchId }, companyWide: true,
    branches: [{ id: branchId, code: 'A', name: '지점 A' }],
    permissions: [{ action: '*', resource: '*', scope: 'COMPANY', scopeId: null }],
    subscription: { id: memberId, status: 'ACTIVE', planCode: 'COMPANY_10', startsOn: '2026-01-01', endsOn: '2030-01-01', paymentStatus: 'PAID', maxStaff: 10, maxLists: 500, modules: { hr: { status: 'ACTIVE', expiresAt: '2030-01-01T00:00:00Z' } } },
    aiTokenBalance: 1400, settings: {},
  },
};

function Consumer() {
  const { currentUser, appUser, loading } = useAuth();
  return <div data-testid="consumer">{JSON.stringify({ id: currentUser?.id, appUser, loading })}</div>;
}

beforeEach(() => {
  vi.clearAllMocks();
  sessionStorage.clear();
  mocks.path = '/ko/hr/contracts';
  mocks.getSession.mockResolvedValue({ data: { session }, error: null });
  mocks.signOut.mockResolvedValue({ error: null });
  mocks.fetchProfile.mockImplementation(async () => Response.json(profile));
  vi.stubGlobal('fetch', mocks.fetchProfile);
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe('PGR14 Supabase AuthProvider', () => {
  it('세션이 있으면 /me 데이터로 기존 화면 필드를 채운다', async () => {
    render(<AuthProvider><Consumer /></AuthProvider>);
    await waitFor(() => expect(screen.queryByTestId('consumer')).not.toBeNull());
    const data = JSON.parse(screen.getByTestId('consumer').textContent!);
    expect(data.id).toBe(user_id);
    expect(data.loading).toBe(false);
    expect(data.appUser).toMatchObject({ uid: user_id, company_id: companyId, company_code: 'CO_TEST', company_name: '테스트회사', user_name: '담당자', rank: '지점장', branch: '지점 A', branch_uid: branchId, permission_level: 80, ai_token_balance: 1400, maxStaff: 10, maxLists: 500, subscriptionStatus: 'ACTIVE' });
    expect(data.appUser.custom_permissions.canViewHR).toBe(true);
    expect(data.appUser.activeModules.hr.status).toBe('ACTIVE');
    expect(data.appUser.serviceCredits).toBeNull();
    expect(data.appUser.stamp_url).toBeNull();
    expect(mocks.fetchProfile).toHaveBeenCalledWith('/api/v2/me', expect.objectContaining({ headers: expect.any(Headers) }));
  });

  it('세션이 없으면 보호 화면을 마운트하지 않고 로그인으로 보낸다', async () => {
    mocks.getSession.mockResolvedValue({ data: { session: null }, error: null });
    render(<AuthProvider><Consumer /></AuthProvider>);
    await waitFor(() => expect(mocks.replace).toHaveBeenCalledWith('/ko/login'));
    expect(screen.queryByTestId('consumer')).toBeNull();
  });

  it('aal1 권한자는 보호 화면 대신 MFA 승급 화면을 본다', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => Response.json({ ...profile, aal: 'aal1' })));
    render(<AuthProvider><Consumer /></AuthProvider>);
    await waitFor(() => expect(screen.queryByRole('heading', { name: 'auth.mfa.title' })).not.toBeNull());
    expect(screen.queryByTestId('consumer')).toBeNull();
  });

  it('/me 조회가 실패하면 이전 프로필로 보호 화면을 열지 않는다', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => Response.json({}, { status: 500 })));
    render(<AuthProvider><Consumer /></AuthProvider>);
    await waitFor(() => expect(screen.queryByText('auth.profileError')).not.toBeNull());
    expect(screen.queryByTestId('consumer')).toBeNull();
  });

  it('SIGN OUT 뒤 늦은 /me 응답은 세션을 되살리지 않는다', async () => {
    let finish!: (response: Response) => void;
    vi.stubGlobal('fetch', vi.fn((path: string) => path === '/api/v2/me'
      ? new Promise<Response>(resolve => { finish = resolve; })
      : Promise.resolve(new Response(null, { status: 204 }))));
    const rendered = render(<AuthProvider><Consumer /></AuthProvider>);
    await waitFor(() => expect(fetch).toHaveBeenCalled());
    act(() => mocks.authChange!('SIGNED_OUT', null));
    await act(async () => { finish(Response.json(profile)); });
    await waitFor(() => expect(mocks.replace).toHaveBeenCalledWith('/ko/login'));
    expect(screen.queryByTestId('consumer')).toBeNull();
    rendered.unmount();
    expect(mocks.unsubscribe).toHaveBeenCalledTimes(1);
  });

  it('같은 사용자의 토큰 갱신은 입력 중인 자식을 다시 마운트하지 않는다', async () => {
    function Draft() {
      const [draft, setDraft] = React.useState('');
      return <input aria-label="draft" value={draft} onChange={event => setDraft(event.target.value)} />;
    }
    render(<AuthProvider><Draft /></AuthProvider>);
    const input = await screen.findByLabelText('draft');
    fireEvent.change(input, { target: { value: '작성 중' } });
    act(() => mocks.authChange!('TOKEN_REFRESHED', { ...session, access_token: 'refreshed-session' }));
    await waitFor(() => expect(mocks.fetchProfile.mock.calls.length).toBeGreaterThanOrEqual(2));
    expect((screen.getByLabelText('draft') as HTMLInputElement).value).toBe('작성 중');
  });

  it('설정에 존재하는 로고·도장·쓰기 등급·권한표를 비우지 않는다', async () => {
    const settings = { company_logo: 'https://files.example.test/logo.png', stamp_url: 'https://files.example.test/stamp.png',
      companyDefaultWriteRank: 40, rankPermissionMatrix: { 대표: { canWriteSales: true } } };
    mocks.fetchProfile.mockImplementation(async () => Response.json({ ...profile, profile: { ...profile.profile, settings } }));
    render(<AuthProvider><Consumer /></AuthProvider>);
    const consumer = await screen.findByTestId('consumer');
    expect(JSON.parse(consumer.textContent!).appUser).toMatchObject({ ...settings, hasPinSet: null, billingCycle: null, serviceCredits: null });
  });

  it('저장소의 변형 세션은 조회나 보호 화면 진입에 사용하지 않는다', async () => {
    mocks.getSession.mockResolvedValue({ data: { session: { access_token: 'bad-session', user: null } }, error: null });
    render(<AuthProvider><Consumer /></AuthProvider>);
    await screen.findByText('auth.profileError');
    expect(mocks.fetchProfile).not.toHaveBeenCalled();
    expect(screen.queryByTestId('consumer')).toBeNull();
  });

  it('일반 AAL1 업무와 MFA 승급 전후에 작성 중인 입력·포커스를 보존한다', async () => {
    mocks.fetchProfile.mockImplementation(async () => Response.json({ ...profile, aal: 'aal1', requiresMfa: false }));
    function Draft() {
      const [value, setValue] = React.useState('');
      return <><input aria-label="w4-draft" value={value} onChange={event => setValue(event.target.value)} />
        <button type="button" onClick={() => window.dispatchEvent(new CustomEvent('cobil:mfa-required'))}>sensitive</button></>;
    }
    render(<AuthProvider><Draft /></AuthProvider>);
    const draft = await screen.findByLabelText('w4-draft');
    fireEvent.change(draft, { target: { value: '원래 문서' } });
    const submit = screen.getByRole('button', { name: 'sensitive' });
    submit.focus(); fireEvent.click(submit);
    await screen.findByRole('dialog');
    fireEvent.change(await screen.findByLabelText('auth.mfa.code'), { target: { value: '123456' } });
    mocks.fetchProfile.mockImplementation(async () => Response.json(profile));
    fireEvent.click(screen.getByRole('button', { name: 'auth.mfa.verify' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(screen.getByLabelText('w4-draft')).toBe(draft);
    expect((draft as HTMLInputElement).value).toBe('원래 문서');
    expect(document.activeElement).toBe(submit);
  });

  it('다른 사용자로 로그인하면 /me 응답 전에 이전 회사 헤더를 비운다', async () => {
    render(<AuthProvider><Consumer /></AuthProvider>);
    await waitFor(() => expect(resolveCompanyHeader('/api/v2/r/x', null)).toBe(companyId));
    const before = mocks.fetchProfile.mock.calls.length;
    mocks.fetchProfile.mockImplementation(() => new Promise(() => {}));
    act(() => mocks.authChange!('SIGNED_IN', { ...session, access_token: 'other-session', user: { ...session.user, id: 'a2000000-0000-4000-a000-000000000002' } } as unknown as Session));
    await waitFor(() => expect(mocks.fetchProfile.mock.calls.length).toBeGreaterThan(before));
    expect(resolveCompanyHeader('/api/v2/r/x', null)).toBeNull();
  });
  it('로그아웃하면 회사 헤더를 비운다', async () => {
    render(<AuthProvider><Consumer /></AuthProvider>);
    await waitFor(() => expect(resolveCompanyHeader('/api/v2/r/x', null)).toBe(companyId));
    act(() => mocks.authChange!('SIGNED_OUT', null));
    await waitFor(() => expect(resolveCompanyHeader('/api/v2/r/x', null)).toBeNull());
  });
  it('늦게 실패한 옛 /me 재조회는 새 회사 헤더를 지우지 않는다', async () => {
    render(<AuthProvider><Consumer /></AuthProvider>);
    await waitFor(() => expect(resolveCompanyHeader('/api/v2/r/x', null)).toBe(companyId));
    let rejectFirst!: (err: unknown) => void; let calls = 0;
    mocks.fetchProfile.mockImplementation(() => (++calls === 1 ? new Promise((_, rej) => { rejectFirst = rej; }) : Promise.resolve(Response.json(profile))));
    const before = mocks.fetchProfile.mock.calls.length;
    act(() => mocks.authChange!('TOKEN_REFRESHED', { ...session, access_token: 'refresh-1' }));
    await waitFor(() => expect(mocks.fetchProfile.mock.calls.length).toBeGreaterThan(before));
    act(() => mocks.authChange!('TOKEN_REFRESHED', { ...session, access_token: 'refresh-2' }));
    await waitFor(() => { expect(calls).toBeGreaterThanOrEqual(2); expect(resolveCompanyHeader('/api/v2/r/x', null)).toBe(companyId); });
    await act(async () => { rejectFirst(new Error('late')); });
    expect(resolveCompanyHeader('/api/v2/r/x', null)).toBe(companyId);
  });
});
