// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthProvider } from '../../../contexts/AuthContext';
import LoginPage from '../../../app/login/page';
import { getOperatorProfile, invalidateOperatorRequests, logoutOperator, signInOperator } from '../../../lib/auth/operatorClient';

const router = vi.hoisted(() => ({ replace: vi.fn(), push: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => router, usePathname: () => '/' }));
vi.mock('next/image', () => ({ default: (props: any) => <img alt={props.alt} /> }));
const uid = 'a17b793f-13f3-42af-9cbb-169dcbd9757d';
const operatorId = '75a59539-49b3-4cb1-a541-bc2920c2369d';
const companyId = '888f61e7-8048-42d6-8c24-4626adc17c84';
const profile = { authUserId: uid, operatorId, displayName: null, status: 'ACTIVE', aal: 'aal1', operatorMfaOk: false };
let host: HTMLDivElement;
let root: Root;
let calls: { path: string; body: any; signal?: AbortSignal }[];
let loggedIn: boolean;
let elevated: boolean;

async function render(node: React.ReactNode) {
  await act(async () => { root.render(node); });
}
async function input(label: string, value: string) {
  const element = Array.from(host.querySelectorAll('input')).find((item) => item.id === host.querySelector(`label[for="${item.id}"]`)?.getAttribute('for') && host.querySelector(`label[for="${item.id}"]`)?.textContent === label)!;
  expect(element, `input ${label}`).toBeTruthy();
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(element, value);
    element.dispatchEvent(new Event('input', { bubbles: true }));
  });
}
async function submit(buttonText: string) {
  const button = Array.from(host.querySelectorAll('button')).find((item) => item.textContent === buttonText)!;
  expect(button, `button ${buttonText}`).toBeTruthy();
  await act(async () => { button.click(); });
}

beforeEach(() => {
  (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
  calls = [];
  loggedIn = false;
  elevated = false;
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  vi.stubGlobal('fetch', vi.fn(async (path: string, init?: RequestInit) => {
    const body = init?.body ? JSON.parse(String(init.body)) : null;
    calls.push({ path, body, signal: init?.signal as AbortSignal });
    if (path === '/api/auth/logout') {
      loggedIn = false;
      elevated = false;
      return Response.json({ message: '로그아웃 되었습니다.' });
    }
    if (path === '/api/v2/operator/me' && init?.method === 'POST') {
      if (body.action === 'signin') loggedIn = true;
      return loggedIn ? Response.json({ ...profile, aal: elevated ? 'aal2' : 'aal1', operatorMfaOk: elevated }) : Response.json({ error: 'AUTH_MISSING' }, { status: 401 });
    }
    if (path === '/api/v2/operator/me') {
      return loggedIn ? Response.json({ ...profile, aal: elevated ? 'aal2' : 'aal1', operatorMfaOk: elevated }) : Response.json({ error: 'AUTH_MISSING' }, { status: 401 });
    }
    if (path === '/api/admin/mfa/status') return Response.json({ enrolled: true, outcome: elevated ? 'ok' : 'challenge', aal: elevated ? 'aal2' : 'aal1', factors: [{ id: operatorId }] });
    if (path === '/api/admin/mfa/verify') {
      elevated = body.code === '123456';
      return elevated ? Response.json({ operatorMfaOk: true, aal: 'aal2' }) : Response.json({ error: 'INVALID_CODE' }, { status: 400 });
    }
    if (path.startsWith('/api/v2/operator/context?')) return Response.json({ companyId, company: { id: companyId, code: 'TEST', name: '시험 회사', status: 'ACTIVE', secret: 'must-not-render' } });
    throw new Error('UNEXPECTED_TEST_REQUEST');
  }));
});

afterEach(async () => {
  await act(async () => { root.unmount(); });
  invalidateOperatorRequests();
  host.remove();
  vi.unstubAllGlobals();
});

describe('W4 operator actual UI', () => {
  it('renders login and rejects forged unapproved profile fields', async () => {
    await render(<AuthProvider><LoginPage /></AuthProvider>);
    expect(host.textContent).toContain('로그인');
    expect(host.textContent).not.toContain('join-company');
    expect(host.querySelector('input[type="password"]')?.getAttribute('autocomplete')).toBe('current-password');
  });

  it('login → wrong TOTP → AAL2 → company selection → reload → logout', async () => {
    await render(<AuthProvider><div data-testid="protected">보호 업무</div></AuthProvider>);
    expect(host.querySelector('[data-testid="protected"]')).toBeNull();
    await input('이메일', 'operator@example.test');
    await input('비밀번호', 'test-password');
    await submit('로그인');
    await input('2차 인증 코드', '000000');
    await submit('인증하기');
    expect(host.querySelector('[role="alert"]')).not.toBeNull();
    expect(host.querySelector('[data-testid="protected"]')).toBeNull();
    await input('2차 인증 코드', '123456');
    await submit('인증하기');
    await input('회사 UUID', companyId);
    await submit('회사 선택');
    expect(host.querySelector('[data-testid="protected"]')).not.toBeNull();
    expect(host.textContent).not.toContain('must-not-render');
    expect(calls.filter((call) => call.path.startsWith('/api/v2/operator/context?'))).toHaveLength(1);
    await submit('회사 다시 선택');
    expect(host.querySelector('[data-testid="protected"]')).toBeNull();
    await input('회사 UUID', companyId);
    await submit('회사 선택');
    expect(calls.filter((call) => call.path.startsWith('/api/v2/operator/context?'))).toHaveLength(2);
    await submit('로그아웃');
    expect(host.querySelector('[data-testid="protected"]')).toBeNull();
    expect(host.textContent).toContain('로그인');
  });
});

describe('operator session races', () => {
  it('keeps the company form mounted and explains a failed context lookup', async () => {
    await signInOperator('operator@example.test', 'test-password');
    elevated = true;
    await render(<AuthProvider><div data-testid="protected">protected</div></AuthProvider>);
    const original = globalThis.fetch;
    vi.stubGlobal('fetch', vi.fn(async (path: string, init?: RequestInit) => path.startsWith('/api/v2/operator/context?')
      ? Response.json({ code: 'AUTH_UNAVAILABLE' }, { status: 503 }) : original(path, init)));
    await input('회사 UUID', companyId);
    await submit('회사 선택');
    expect(host.querySelector('[role="alert"]')?.textContent).toContain('회사를 확인할 수 없습니다.');
    expect(host.querySelector<HTMLInputElement>('[name="companyId"]')?.value).toBe(companyId);
    expect(host.querySelector('[data-testid="protected"]')).toBeNull();
    expect(document.activeElement).toBe(host.querySelector('[name="companyId"]'));
  });

  it('deduplicates concurrent identity refreshes, including the refresh-token request', async () => {
    await signInOperator('operator@example.test', 'test-password');
    calls = [];
    const original = globalThis.fetch;
    vi.stubGlobal('fetch', vi.fn(async (path: string, init?: RequestInit) => {
      if (path === '/api/v2/operator/me' && !init?.method) {
        calls.push({ path, body: null });
        return Response.json({ code: 'AUTH_INVALID' }, { status: 401 });
      }
      return original(path, init);
    }));
    const [one, two] = await Promise.all([getOperatorProfile(), getOperatorProfile()]);
    expect(one).toEqual(two);
    expect(one.operatorId).toBe(operatorId);
    expect(calls.filter((call) => call.body?.action === 'refresh')).toHaveLength(1);
    expect(calls.filter((call) => call.body === null)).toHaveLength(1);
  });

  it('discards a late account response and never reopens a logged-out session after a network failure', async () => {
    await signInOperator('operator@example.test', 'test-password');
    let resolveProfile!: (value: Response) => void;
    const delayed = new Promise<Response>((resolve) => { resolveProfile = resolve; });
    const fetcher = vi.fn((path: string) => path === '/api/auth/logout'
      ? Promise.reject(new Error('network unavailable')) : delayed);
    vi.stubGlobal('fetch', fetcher);
    const pending = getOperatorProfile();
    const stale = expect(pending).rejects.toMatchObject({ name: 'AbortError' });
    await expect(logoutOperator()).rejects.toThrow('network unavailable');
    resolveProfile(Response.json({ ...profile, aal: 'aal2', operatorMfaOk: true }));
    await stale;
    await expect(getOperatorProfile()).rejects.toMatchObject({ status: 401 });
    expect(fetcher).toHaveBeenCalledTimes(2);
  });

  it('unmounts protected children on identity lookup failure', async () => {
    await signInOperator('operator@example.test', 'test-password');
    elevated = true;
    await render(<AuthProvider><div data-testid="protected">protected</div></AuthProvider>);
    await input('회사 UUID', companyId);
    await submit('회사 선택');
    expect(host.querySelector('[data-testid="protected"]')).not.toBeNull();
    vi.stubGlobal('fetch', vi.fn(async () => Response.json({ code: 'AUTH_UNAVAILABLE' }, { status: 503 })));
    await act(async () => { window.dispatchEvent(new Event('focus')); });
    expect(host.querySelector('[data-testid="protected"]')).toBeNull();
    expect(host.querySelector('[role="alert"]')).not.toBeNull();
  });
});
