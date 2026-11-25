---
intent: "C-LIC2 — 코빌원 로컬판 라이선스 배선. 지금은 로그인해도 라이선스 티켓이 발급되지 않고(티켓 쿠키를 만드는 곳이 없음), 쓰기 API 는 라이선스와 무관하게 열려 있으며, 배너는 me/license 응답 필드 이름이 달라 활성 라이선스도 남은 일 0·날짜 '-' 로 보인다. 고친 뒤: 로그인·온보딩 뒤 Worker 티켓 쿠키 발급, 로그아웃 때 삭제, 로컬 모드 쓰기 API 는 티켓 없음·다른 사용자·읽기 전용·다른 PC 로그인이면 막힘(내보내기·코드 등록은 열어 둠), 배너가 daysRemaining·licenseExpiresAt 을 읽고 409 면 로그아웃, 좌석 이관은 운영자 티켓으로, 활성화 회사 이름·기기 지문은 서버가 정한다."
risk: high
manual: contract-v1
bundle: 라이선스 배선 묶음(로그인·쓰기 차단·배너·온보딩), C-LIC1 의 도우미를 쓴다
owns:
  - src/server/local/licenseWriteGuard.ts
  - src/server/local/licenseClient.ts
  - src/server/http/defineRoute.ts
  - src/server/auth/browserSessionCookie.ts
  - src/app/api/v2/local-auth/route.ts
  - src/app/api/v2/me/license/route.ts
  - src/components/local/LicenseStatusBanner.tsx
  - src/lib/v2/localAuthClient.ts
  - src/app/[lang]/register/hooks/useRegisterMasterForm.ts
  - src/app/api/v2/local-auth/__tests__/localAuthLicense.test.ts
  - src/components/local/__tests__/LicenseStatusBanner.license.ui.test.tsx
  - src/server/local/__tests__/licenseWriteGuard.test.ts
  - src/lib/v2/__tests__/localLicenseLogin.test.ts
  - PLAN.md
  - REPORT_C-LIC2.md
owns_source: git ls-files src/server/local/licenseClient.ts src/server/http/defineRoute.ts src/server/auth/browserSessionCookie.ts src/app/api/v2/local-auth/route.ts src/app/api/v2/me/license/route.ts src/components/local/LicenseStatusBanner.tsx src/lib/v2/localAuthClient.ts src/app/[lang]/register/hooks/useRegisterMasterForm.ts
impact_source: grep -rln -e transferLicenseSeat -e clearBrowserSession -e LicenseStatusBanner -e useRegisterMasterForm -e getLocalAuthClient src
tests_checked: grep -rln -e LicenseStatusBanner -e useRegisterMasterForm -e clearBrowserSession -e getLocalAuthClient src/components src/lib src/server src/app
verify: "node scripts/harness/modal-portal-guard.mjs && node scripts/harness/view-inline-guard.mjs && npx tsc --noEmit && npx vitest run src/app/api/v2/local-auth/__tests__/localAuthLicense.test.ts src/server/local/__tests__/licenseWriteGuard.test.ts src/lib/v2/__tests__/localLicenseLogin.test.ts src/server/local/__tests__/localRuntime.test.ts src/server/local/__tests__/licenseClientContract.test.ts src/server/local/__tests__/licenseSession.test.ts src/server/local/__tests__/licenseUpdates.test.ts src/server/onboarding/__tests__/localOnboardingLicense.test.ts src/lib/v2/requestCompany.test.ts && npx vitest run -c vitest.ui.config.mts src/components/local/__tests__/LicenseStatusBanner.license.ui.test.tsx src/components/local/__tests__/LicenseStatusBanner.ui.test.tsx src/components/auth/__tests__/w4_onboarding.ui.test.tsx"
attempt: 1
open:
  - "쓰기 차단은 defineRoute 한 곳에만 건다. defineRoute 를 안 쓰는 쓰기 라우트(onboarding·billing webhook·files upload·invites accept·local-ai)는 이 계약 밖 — 보고서 남은 막음 표. 클로드 결정."
  - "배너의 옛 필드 이름(remainingDays·expiresAt)은 기존 시험 LicenseStatusBanner.ui.test.tsx 가 쓰므로 지우지 않고 새 이름을 먼저 읽는다. 클로드 결정."
  - "companyHint·deviceFingerprint 요청 필드는 옛 화면 호환으로 스키마에 남기되 쓰지 않는다(위조 방지). 클로드 결정."
---

# C-LIC2 — 라이선스 배선: 로그인 티켓·쓰기 차단·배너·온보딩

## 할 일 (순서대로)

### 0. 먼저 한 줄로 답하라: 이 작업이 파일 편집 + CLI 만으로 가능한가 yes/no

### 1. 실패하는 시험 먼저 — 새 파일 두 개(글자 그대로)

(1-a) 새 파일 src/app/api/v2/local-auth/__tests__/localAuthLicense.test.ts
```ts
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const queryMock = vi.fn();
vi.mock('@/server/db/pool', () => ({ getPool: () => ({ query: queryMock }) }));

import { POST } from '@/app/api/v2/local-auth/route';
import { hashLocalPassword, signLocalAccessToken } from '@/server/auth/localAuthToken';

const USER_ID = '11111111-1111-4111-8111-111111111111';
const EMAIL = 'owner@example.test';
const PASSWORD = 'pw-license-123';
const ENV_KEYS = ['COBIL_LOCAL_MODE', 'LOCAL_SESSION_SECRET', 'LICENSE_SERVER_URL'] as const;
const saved: Record<string, string | undefined> = {};

function post(body: unknown, bearer?: string): Request {
  const headers: Record<string, string> = { 'content-type': 'application/json' };
  if (bearer) headers.authorization = `Bearer ${bearer}`;
  return new Request('http://localhost/api/v2/local-auth', { method: 'POST', headers, body: JSON.stringify(body) });
}

function workerLogin(ticket: string) {
  return vi.fn(async (_url: string, _init?: RequestInit) => Response.json({
    ok: true, data: { ticket, sessionVersion: 2, expiresAt: 1, licenseExpiresAt: 2, daysRemaining: 30, plan: 'LICENSE_3Y' },
  }));
}

beforeEach(() => {
  for (const k of ENV_KEYS) saved[k] = process.env[k];
  process.env.COBIL_LOCAL_MODE = 'true';
  process.env.LOCAL_SESSION_SECRET = 'f'.repeat(64);
  process.env.LICENSE_SERVER_URL = 'https://license.example.test';
  queryMock.mockReset();
});
afterEach(() => {
  for (const k of ENV_KEYS) { if (saved[k] === undefined) delete process.env[k]; else process.env[k] = saved[k]; }
  vi.unstubAllGlobals();
});

describe('C-LIC2 local-auth license ticket', () => {
  it('local-auth logout clears the license ticket cookie', async () => {
    const res = await POST(post({ action: 'logout' }));
    expect(res.status).toBe(200);
    const cleared = res.headers.getSetCookie().find((c) => c.startsWith('cobil_license_ticket='));
    expect(cleared).toBeDefined();
    expect(cleared).toContain('Max-Age=0');
  });

  it('local-auth login issues an HttpOnly SameSite=Strict license ticket cookie from the worker login', async () => {
    queryMock.mockResolvedValueOnce({ rows: [{ id: USER_ID, email: EMAIL, password_hash: hashLocalPassword(PASSWORD) }] });
    const fetchMock = workerLogin('ticket-abc');
    vi.stubGlobal('fetch', fetchMock);
    const res = await POST(post({ action: 'login', email: EMAIL, password: PASSWORD }));
    expect(res.status).toBe(200);
    const ticket = res.headers.getSetCookie().find((c) => c.startsWith('cobil_license_ticket='));
    expect(ticket).toBeDefined();
    expect(ticket).toContain('cobil_license_ticket=ticket-abc');
    expect(ticket).toContain('HttpOnly');
    expect(ticket).toContain('SameSite=Strict');
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('https://license.example.test/api/v1/auth/login');
    const sent = JSON.parse(String(init?.body));
    expect(sent.userId).toBe(USER_ID);
    expect(sent.deviceFingerprint).toMatch(/^[0-9a-f]{64}$/);
  });

  it('local-auth login still succeeds without a ticket when the license server is down', async () => {
    queryMock.mockResolvedValueOnce({ rows: [{ id: USER_ID, email: EMAIL, password_hash: hashLocalPassword(PASSWORD) }] });
    vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('offline'); }));
    const res = await POST(post({ action: 'login', email: EMAIL, password: PASSWORD }));
    expect(res.status).toBe(200);
    expect(res.headers.getSetCookie().some((c) => c.startsWith('cobil_license_ticket='))).toBe(false);
    expect(res.headers.getSetCookie().some((c) => c.startsWith('cobil_auth_token='))).toBe(true);
  });

  it('license_login sends consents with the bearer user and answers licensed true', async () => {
    const signed = await signLocalAccessToken({ id: USER_ID, email: EMAIL });
    const fetchMock = workerLogin('ticket-xyz');
    vi.stubGlobal('fetch', fetchMock);
    const consents = [{ type: 'TERMS', version: '2026-10-04' }, { type: 'PRIVACY', version: '2026-10-04' }];
    const res = await POST(post({ action: 'license_login', consents }, signed.token));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, licensed: true });
    expect(res.headers.getSetCookie().some((c) => c.startsWith('cobil_license_ticket=ticket-xyz'))).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const sent = JSON.parse(String(fetchMock.mock.calls[0][1]?.body));
    expect(sent.userId).toBe(USER_ID);
    expect(sent.consents).toEqual(consents);
  });

  it('license_login rejects malformed consents and a missing bearer token', async () => {
    const signed = await signLocalAccessToken({ id: USER_ID, email: EMAIL });
    const bad = await POST(post({ action: 'license_login', consents: [{ type: 'terms', version: '1' }] }, signed.token));
    expect(bad.status).toBe(400);
    const anon = await POST(post({ action: 'license_login' }));
    expect(anon.status).toBe(401);
  });
});
```

(1-b) 새 파일 src/components/local/__tests__/LicenseStatusBanner.license.ui.test.tsx
```tsx
// @vitest-environment jsdom
import React from 'react';
import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setAuthProviderForTest } from '@/lib/v2/auth';
import { fakeAuth, jsonResponse } from '@/lib/v2/__tests__/fixtures';
import LicenseStatusBanner from '@/components/local/LicenseStatusBanner';

vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ me: { currentCompanyId: 'comp-1' }, loading: false }) }));
vi.mock('@/contexts/LanguageContext', () => ({ useLanguage: () => ({ lang: 'KO', routeLang: 'ko', t: (k: string) => k }) }));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() } }));

describe('C-LIC2 license banner reads the me/license contract', () => {
  const fetchMock = vi.fn<typeof fetch>();
  let auth: ReturnType<typeof fakeAuth>;
  let restoreAuth: () => void;

  beforeEach(() => {
    auth = fakeAuth();
    restoreAuth = setAuthProviderForTest(auth.provider);
    vi.stubGlobal('fetch', fetchMock.mockReset());
  });
  afterEach(() => {
    cleanup();
    restoreAuth();
    vi.unstubAllGlobals();
  });

  it('shows daysRemaining and licenseExpiresAt from GET /api/v2/me/license', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse({
      active: true, valid: true, source: 'ONLINE', daysRemaining: 40, dDayLabel: 'D-40',
      licenseExpiresAt: '2027-01-05T00:00:00.000Z', readOnly: false, alertStage: 'NONE',
    }));
    await act(async () => { render(<LicenseStatusBanner />); });
    await waitFor(() => expect(screen.getByText('D-40')).toBeTruthy());
    expect(screen.getByText(/2027-01-05/)).toBeTruthy();
    expect(screen.getByTestId('license-status-banner').getAttribute('data-alert-tier')).toBe('ok');
  });

  it('signs out when another PC took the license session (409 SESSION_SUPERSEDED)', async () => {
    fetchMock.mockImplementation(async (input) => (String(input).includes('/api/v2/me/license')
      ? jsonResponse({ error: { code: 'SESSION_SUPERSEDED', message: 'x' } }, 409)
      : new Response(null, { status: 204 })));
    await act(async () => { render(<LicenseStatusBanner />); });
    await waitFor(() => expect(auth.methods.signOut).toHaveBeenCalledTimes(1));
    expect(screen.queryByTestId('license-status-banner')).toBeNull();
  });
});
```

### 2. src/server/auth/browserSessionCookie.ts:21 (clearBrowserSession 안)
지금 글자 `  for (const name of ['cobil_auth_token', 'session', 'session_token', 'next-auth.session-token']) {` 를 아래 한 줄로 바꾼다(목록 끝에 이름 하나 추가, 나머지 줄은 그대로).
```ts
  for (const name of ['cobil_auth_token', 'session', 'session_token', 'next-auth.session-token', 'cobil_license_ticket']) {
```

### 3. src/app/api/v2/local-auth/route.ts — 파일 전체를 아래로 바꾼다(글자 그대로)
바뀌는 곳: import 1줄(:10 뒤), licenseLoginSchema(:33 뒤), union 1줄, login 블록 끝(:118 티켓 쿠키), license_login 분기(:130 뒤). signup·logout·update_password 는 글자 그대로.
```ts
import { z } from 'zod';
import { getPool } from '@/server/db/pool';
import { formatErrorResponse } from '@/server/http/errors';
import { attachBrowserSession, clearBrowserSession } from '@/server/auth/browserSessionCookie';
import { verifyAccessToken } from '@/server/auth/verifyAccessToken';
import {
  hashLocalPassword,
  verifyLocalPassword,
  signLocalAccessToken,
} from '@/server/auth/localAuthToken';
import { issueLicenseTicketCookie, licenseConsentsSchema } from '@/server/local/licenseSession';

export const runtime = 'nodejs';

const signupSchema = z.object({
  action: z.literal('signup'),
  email: z.string().trim().email().max(254),
  password: z.string().min(8).max(128),
  display_name: z.string().trim().max(100).optional(),
}).strict();

const loginSchema = z.object({
  action: z.literal('login'),
  email: z.string().trim().email().max(254),
  password: z.string().min(1).max(4096),
}).strict();

const updatePasswordSchema = z.object({
  action: z.literal('update_password'),
  current_password: z.string().min(1).max(4096),
  password: z.string().min(8).max(128),
}).strict();

const logoutSchema = z.object({ action: z.literal('logout') }).strict();
// 온보딩(라이선스 활성화) 뒤 티켓을 받는다. 약관 동의 기록은 Worker 로그인에 함께 보낸다.
const licenseLoginSchema = z.object({
  action: z.literal('license_login'),
  consents: licenseConsentsSchema.optional(),
}).strict();
const payloadSchema = z.discriminatedUnion('action', [
  signupSchema,
  loginSchema,
  logoutSchema,
  updatePasswordSchema,
  licenseLoginSchema,
]);

function buildSessionPayload(
  account: { id: string; email: string },
  signed: { token: string; expiresAt: number; expiresIn: number },
) {
  return {
    access_token: signed.token,
    token_type: 'bearer',
    expires_at: signed.expiresAt,
    expires_in: signed.expiresIn,
    refresh_token: '',
    user: {
      id: account.id,
      email: account.email,
      email_confirmed_at: new Date().toISOString(),
      app_metadata: { provider: 'local' },
      user_metadata: {},
    },
  };
}

export async function POST(req: Request): Promise<Response> {
  if (process.env.COBIL_LOCAL_MODE !== 'true') {
    return formatErrorResponse(404, 'NOT_FOUND', '로컬 인증 API가 비활성화되어 있습니다');
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return formatErrorResponse(400, 'INVALID_JSON', '올바른 JSON 요청이 아닙니다');
  }

  const parsed = payloadSchema.safeParse(body);
  if (!parsed.success) {
    return formatErrorResponse(400, 'VALIDATION_ERROR', '입력 형식이 올바르지 않습니다');
  }

  const data = parsed.data;
  if (data.action === 'logout') {
    return clearBrowserSession(Response.json({ ok: true }), req);
  }

  if (data.action === 'signup') {
    const email = data.email.toLowerCase();
    const passwordHash = hashLocalPassword(data.password);
    try {
      const res = await getPool().query<{ id: string; email: string }>(
        `INSERT INTO app.local_auth_account (email, password_hash, display_name)
         VALUES ($1, $2, $3) RETURNING id, email`,
        [email, passwordHash, data.display_name ?? null],
      );
      const account = res.rows[0];
      const signed = await signLocalAccessToken(account);
      const session = buildSessionPayload(account, signed);
      const authUser = { id: account.id, email: account.email, role: 'authenticated', payload: { exp: signed.expiresAt } };
      return attachBrowserSession(Response.json({ session }), req, signed.token, authUser);
    } catch (err) {
      if ((err as { code?: string })?.code === '23505') {
        return formatErrorResponse(409, 'USER_ALREADY_EXISTS', '이미 등록된 이메일 계정입니다');
      }
      return formatErrorResponse(500, 'LOCAL_SIGNUP_FAILED', '로컬 회원가입에 실패했습니다');
    }
  }

  if (data.action === 'login') {
    const email = data.email.toLowerCase();
    const res = await getPool().query<{ id: string; email: string; password_hash: string }>(
      'SELECT id, email, password_hash FROM app.local_auth_account WHERE email = $1 LIMIT 1',
      [email],
    );
    const account = res.rows[0];
    if (!account || !verifyLocalPassword(data.password, account.password_hash)) {
      return formatErrorResponse(401, 'INVALID_CREDENTIALS', '이메일 또는 비밀번호가 올바르지 않습니다');
    }
    const signed = await signLocalAccessToken({ id: account.id, email: account.email });
    const session = buildSessionPayload({ id: account.id, email: account.email }, signed);
    const authUser = { id: account.id, email: account.email, role: 'authenticated', payload: { exp: signed.expiresAt } };
    const response = attachBrowserSession(Response.json({ session }), req, signed.token, authUser);
    // 라이선스 서버가 안 되면 티켓 없이 로그인만 된다 — 쓰기는 licenseWriteGuard 가 막는다.
    const ticketCookie = await issueLicenseTicketCookie(req, account.id);
    if (ticketCookie) response.headers.append('Set-Cookie', ticketCookie);
    return response;
  }

  const authHeader = req.headers.get('authorization');
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return formatErrorResponse(401, 'UNAUTHORIZED', '인증 토큰이 누락되었습니다');
  }
  let authUser;
  try {
    authUser = await verifyAccessToken(authHeader.slice(7).trim());
  } catch {
    return formatErrorResponse(401, 'UNAUTHORIZED', '유효하지 않거나 만료된 토큰입니다');
  }

  if (data.action === 'license_login') {
    const ticketCookie = await issueLicenseTicketCookie(req, authUser.id, data.consents);
    const response = Response.json({ ok: true, licensed: ticketCookie !== null });
    if (ticketCookie) response.headers.append('Set-Cookie', ticketCookie);
    return response;
  }

  const found = await getPool().query<{ id: string; password_hash: string }>(
    'SELECT id, password_hash FROM app.local_auth_account WHERE id = $1::uuid LIMIT 1',
    [authUser.id],
  );
  const existing = found.rows[0];
  if (!existing || !verifyLocalPassword(data.current_password, existing.password_hash)) {
    return formatErrorResponse(401, 'INVALID_CREDENTIALS', '현재 비밀번호가 올바르지 않습니다');
  }
  const nextHash = hashLocalPassword(data.password);
  await getPool().query(
    'UPDATE app.local_auth_account SET password_hash = $2, updated_at = clock_timestamp() WHERE id = $1::uuid',
    [authUser.id, nextHash],
  );
  return Response.json({ ok: true });
}
```

### 4. src/components/local/LicenseStatusBanner.tsx — 줄 바꾸기 5곳(나머지 줄은 그대로, 결과 194줄)
(4-a) 8번 줄 `import { apiFetch } from '@/lib/apiClient';` 바로 아래에 한 줄 넣는다:
```ts
import { signOut } from '@/lib/v2/auth';
```
(4-b) 19번 줄 `  expires_at?: string | number | null;` 바로 아래에 한 줄 넣는다:
```ts
  daysRemaining?: number; licenseExpiresAt?: string | null;
```
(4-c) 38번 줄 `  const rawExp = raw.expiresAt ?? raw.expires_at ?? null;` 를 아래 한 줄로 바꾼다:
```ts
  const rawExp = raw.licenseExpiresAt ?? raw.expiresAt ?? raw.expires_at ?? null;
```
(4-d) 42번 줄 `  const rawDays = typeof raw.remainingDays === 'number'` 를 아래 한 줄로 바꾼다(다음 줄 `    ? raw.remainingDays` 부터는 그대로 — 새 앞부분이 옛 조건 앞에 붙는 모양):
```ts
  const rawDays = typeof raw.daysRemaining === 'number' ? raw.daysRemaining : typeof raw.remainingDays === 'number'
```
(4-e) loadLicense 안 99번 줄 `      if (!res.ok) {` 바로 위에 아래 세 줄을 넣고, 108번 줄 `  }, [authLoading, companyId]);` 를 `  }, [authLoading, companyId, routeLang]);` 로 바꾼다:
```ts
      if (res.status === 409) {
        setLicense(null); await signOut().catch(() => undefined); window.location.assign(`/${routeLang}/login`); return;
      }
```

### 5. 새 파일 src/server/local/licenseWriteGuard.ts (글자 그대로)
```ts
import { createHash } from 'node:crypto';
import { HttpError } from '@/server/http/errors';
import { getLicenseStatus, LicenseClientError, type LicenseStatusResult } from './licenseClient';
import { computeDeviceFingerprint, readLicenseTicket } from './licenseSession';

const WRITE_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);
const CACHE_MS = 5 * 60 * 1000;
// 라이선스가 막혀도 열어 둘 쓰기: 코드 등록·좌석 이관, 자기 자료 내보내기(읽기 전용 기간 포함).
const EXEMPT_PREFIXES = ['/api/v2/me/license', '/api/v2/exports', '/api/v2/analytics/export', '/api/v2/documents/hwp/export'];
// ponytail: 프로세스 메모리 캐시(쓸 수 있음 결과만 5분). 서버 프로세스가 여럿이 되면 공유 저장소로 옮긴다.
const writableCache = new Map<string, { userId: string; until: number }>();

type StatusFn = (params: { ticket?: string; deviceFingerprint?: string; nowMs?: number }) => Promise<LicenseStatusResult>;

export function clearLicenseWriteGuardCache(): void {
  writableCache.clear();
}

function isExempt(pathname: string): boolean {
  return EXEMPT_PREFIXES.some((p) => pathname === p || pathname.startsWith(`${p}/`));
}

export async function assertLocalLicenseWritable(
  req: Request,
  userId: string,
  deps: { nowMs?: number; getStatus?: StatusFn } = {},
): Promise<void> {
  if (process.env.COBIL_LOCAL_MODE !== 'true' || !WRITE_METHODS.has(req.method)) return;
  if (isExempt(new URL(req.url).pathname)) return;
  const ticket = readLicenseTicket(req);
  if (!ticket) throw new HttpError(403, 'LICENSE_TICKET_REQUIRED', '라이선스 로그인이 필요합니다. 다시 로그인해 주세요');
  const nowMs = deps.nowMs ?? Date.now();
  const key = createHash('sha256').update(ticket).digest('hex');
  const hit = writableCache.get(key);
  if (hit && hit.until > nowMs && hit.userId === userId) return;
  let status: LicenseStatusResult;
  try {
    status = await (deps.getStatus ?? getLicenseStatus)({ ticket, deviceFingerprint: computeDeviceFingerprint(), nowMs });
  } catch (err) {
    writableCache.delete(key);
    if (err instanceof LicenseClientError) throw new HttpError(err.statusCode, err.code, err.publicMessage);
    throw new HttpError(403, 'LICENSE_INVALID', '라이선스를 확인할 수 없습니다');
  }
  if (status.user_id !== userId) throw new HttpError(403, 'LICENSE_USER_MISMATCH', '로그인한 사용자의 라이선스가 아닙니다');
  if (status.readOnly || !status.active) throw new HttpError(403, 'LICENSE_READ_ONLY', '라이선스가 만료되어 읽기 전용입니다');
  writableCache.set(key, { userId, until: nowMs + CACHE_MS });
}
```

### 6. 새 파일 src/server/local/__tests__/licenseWriteGuard.test.ts (글자 그대로)
```ts
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { assertLocalLicenseWritable, clearLicenseWriteGuardCache } from '@/server/local/licenseWriteGuard';
import { LicenseClientError, type LicenseStatusResult } from '@/server/local/licenseClient';

type StatusParams = { ticket?: string; deviceFingerprint?: string; nowMs?: number };
const USER = 'user-1';
const NOW = Date.parse('2026-11-26T00:00:00.000Z');

function req(method: string, path: string, ticket?: string): Request {
  const headers: Record<string, string> = {};
  if (ticket) headers.cookie = `cobil_license_ticket=${encodeURIComponent(ticket)}`;
  return new Request(`http://localhost${path}`, { method, headers });
}

function status(over: Partial<LicenseStatusResult> = {}): LicenseStatusResult {
  return { active: true, valid: true, source: 'ONLINE', user_id: USER, daysRemaining: 100, dDayLabel: 'D-100', readOnly: false, alertStage: 'NONE', ...over };
}

let prevLocal: string | undefined;
beforeEach(() => {
  prevLocal = process.env.COBIL_LOCAL_MODE;
  process.env.COBIL_LOCAL_MODE = 'true';
  clearLicenseWriteGuardCache();
});
afterEach(() => {
  if (prevLocal === undefined) delete process.env.COBIL_LOCAL_MODE;
  else process.env.COBIL_LOCAL_MODE = prevLocal;
});

describe('C-LIC2 local license write guard', () => {
  it('does nothing outside local mode, for reads, and for exempt export/license paths', async () => {
    const getStatus = vi.fn(async (_p: StatusParams) => status());
    delete process.env.COBIL_LOCAL_MODE;
    await expect(assertLocalLicenseWritable(req('POST', '/api/v2/sales'), USER, { getStatus })).resolves.toBeUndefined();
    process.env.COBIL_LOCAL_MODE = 'true';
    await expect(assertLocalLicenseWritable(req('GET', '/api/v2/sales'), USER, { getStatus })).resolves.toBeUndefined();
    for (const p of ['/api/v2/me/license', '/api/v2/exports', '/api/v2/exports/abc/download', '/api/v2/analytics/export', '/api/v2/documents/hwp/export']) {
      await expect(assertLocalLicenseWritable(req('POST', p), USER, { getStatus })).resolves.toBeUndefined();
    }
    expect(getStatus).not.toHaveBeenCalled();
  });

  it('blocks writes without a ticket, for another user, and when read-only', async () => {
    await expect(assertLocalLicenseWritable(req('POST', '/api/v2/sales'), USER, { getStatus: vi.fn(async (_p: StatusParams) => status()) }))
      .rejects.toMatchObject({ status: 403, code: 'LICENSE_TICKET_REQUIRED' });
    await expect(assertLocalLicenseWritable(req('POST', '/api/v2/sales', 't1'), USER, { nowMs: NOW, getStatus: vi.fn(async (_p: StatusParams) => status({ user_id: 'someone-else' })) }))
      .rejects.toMatchObject({ status: 403, code: 'LICENSE_USER_MISMATCH' });
    await expect(assertLocalLicenseWritable(req('PATCH', '/api/v2/sales', 't2'), USER, { nowMs: NOW, getStatus: vi.fn(async (_p: StatusParams) => status({ readOnly: true, active: false })) }))
      .rejects.toMatchObject({ status: 403, code: 'LICENSE_READ_ONLY' });
  });

  it('turns a superseded session into 409 SESSION_SUPERSEDED', async () => {
    const getStatus = vi.fn(async (_p: StatusParams): Promise<LicenseStatusResult> => {
      throw new LicenseClientError('SESSION_SUPERSEDED', 409, '다른 PC에서 로그인되었습니다');
    });
    await expect(assertLocalLicenseWritable(req('DELETE', '/api/v2/sales/1', 't3'), USER, { nowMs: NOW, getStatus }))
      .rejects.toMatchObject({ status: 409, code: 'SESSION_SUPERSEDED' });
  });

  it('checks with the server device fingerprint and caches a writable answer for five minutes', async () => {
    const getStatus = vi.fn(async (_p: StatusParams) => status());
    await assertLocalLicenseWritable(req('POST', '/api/v2/sales', 't4'), USER, { nowMs: NOW, getStatus });
    await assertLocalLicenseWritable(req('POST', '/api/v2/sales', 't4'), USER, { nowMs: NOW + 4 * 60_000, getStatus });
    expect(getStatus).toHaveBeenCalledTimes(1);
    expect(getStatus.mock.calls[0][0].ticket).toBe('t4');
    expect(String(getStatus.mock.calls[0][0].deviceFingerprint)).toMatch(/^[0-9a-f]{64}$/);
    await assertLocalLicenseWritable(req('POST', '/api/v2/sales', 't4'), USER, { nowMs: NOW + 6 * 60_000, getStatus });
    expect(getStatus).toHaveBeenCalledTimes(2);
  });
});
```

### 7. src/server/http/defineRoute.ts — 두 곳(나머지 줄은 그대로)
(7-a) 17번 줄 `import type { ProfilePermission } from '@/lib/v2/profile';` 바로 아래에 한 줄:
```ts
import { assertLocalLicenseWritable } from '../local/licenseWriteGuard';
```
(7-b) 75번 줄 `      const isWrite = ['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method);` 바로 아래에 한 줄:
```ts
      if (isWrite) await assertLocalLicenseWritable(req, authUser.id);
```

### 8. src/server/local/licenseClient.ts:195 — transferLicenseSeat 입력(Worker transferSchema 와 같게)
지금 글자 `export const transferLicenseSeat = (input: { fromUserId: string; toUserId: string; reason: string; operatorId: string; companyHint?: string }, f?: typeof fetch) =>` 를 아래 한 줄로 바꾼다. 다음 줄(196) `  postLicenseServer('/api/v1/license/transfer-seat', input, f);` 은 그대로.
```ts
export const transferLicenseSeat = (input: { token: string; fromUserId: string; toUserId: string; reason: string }, f?: typeof fetch) =>
```

### 9. src/app/api/v2/me/license/route.ts — 파일 전체를 아래로 바꾼다(글자 그대로)
바뀌는 곳: licenseSession import, readCookieValue(:30-37) 삭제(대체: readLicenseTicket, 쓰던 곳은 GET :79 하나), readCompanyLegalName 추가, GET(:77-82)의 티켓·서버 지문, ACTIVATE(:100-101)의 회사 이름·서버 지문, TRANSFER(:105-111)의 운영자 티켓. assertOwnerOrAdmin·rethrowLicenseError·스키마는 글자 그대로.
```ts
import type { PoolClient } from 'pg';
import { z } from 'zod';
import { defineRoute } from '@/server/http/defineRoute';
import { HttpError } from '@/server/http/errors';
import {
  activateLicenseCode,
  getLicenseStatus,
  LicenseClientError,
  transferLicenseSeat,
} from '@/server/local/licenseClient';
import { computeDeviceFingerprint, readLicenseTicket } from '@/server/local/licenseSession';

export const runtime = 'nodejs';

// companyHint·deviceFingerprint 는 옛 화면 호환으로 받기만 한다 — 회사 이름·기기 지문은 서버가 정한다(위조 방지).
const postLicenseSchema = z.discriminatedUnion('action', [
  z.object({
    action: z.literal('ACTIVATE'),
    code: z.string().min(4).max(64),
    deviceFingerprint: z.string().min(1).max(256).optional(),
    companyHint: z.string().min(1).max(128).optional(),
  }),
  z.object({
    action: z.literal('TRANSFER_SEAT'),
    fromUserId: z.string().min(1).max(128),
    toUserId: z.string().min(1).max(128),
    reason: z.string().min(1).max(500),
    companyHint: z.string().min(1).max(128).optional(),
  }),
]);

// 온보딩도 같은 값(company_name = legal_name)을 Worker 에 넘긴다 — 좌석 이관 권한이 이 값을 대조한다.
async function readCompanyLegalName(client: PoolClient, companyId: string): Promise<string> {
  const res = await client.query<{ legal_name: string | null }>('SELECT legal_name FROM app.company WHERE id = $1', [companyId]);
  const name = res.rows[0]?.legal_name?.trim();
  if (!name) throw new HttpError(404, 'COMPANY_NOT_FOUND', '회사 정보를 찾을 수 없습니다');
  return name;
}

async function assertOwnerOrAdmin(
  client: PoolClient,
  companyId: string,
  memberId: string,
): Promise<void> {
  const res = await client.query<{ is_admin: boolean }>(
    `SELECT EXISTS (
       SELECT 1 FROM app.permission_grant p
       LEFT JOIN app.role_grade g ON g.id = p.role_grade_id AND g.company_id = p.company_id AND g.cancelled_at IS NULL
       WHERE p.company_id = $1 AND p.member_id = $2
         AND p.cancelled_at IS NULL AND p.valid_from <= clock_timestamp()
         AND (p.valid_to IS NULL OR p.valid_to > clock_timestamp())
         AND (
           (p.scope_type = 'COMPANY' AND p.action = '*' AND p.resource_type = '*')
           OR (p.action = 'manage' AND p.resource_type IN ('seat_assignment', 'company', 'settings', '*'))
           OR g.rank_no >= 80
         )
     ) AS is_admin`,
    [companyId, memberId],
  );
  if (!res.rows[0]?.is_admin) {
    throw new HttpError(403, 'FORBIDDEN', '좌석 이관은 관리자 또는 대표자만 실행할 수 있습니다');
  }
}

function rethrowLicenseError(err: unknown): never {
  if (err instanceof HttpError) throw err;
  if (err instanceof LicenseClientError) {
    throw new HttpError(err.statusCode, err.code, err.publicMessage);
  }
  throw new HttpError(502, 'LICENSE_ERROR', '라이선스 처리 중 오류가 발생했습니다');
}

export const GET = defineRoute({
  method: 'GET',
  readOnly: true,
  successStatus: 200,
  handler: async (ctx) => {
    try {
      return await getLicenseStatus({ ticket: readLicenseTicket(ctx.req), deviceFingerprint: computeDeviceFingerprint() });
    } catch (err) {
      rethrowLicenseError(err);
    }
  },
});

export const POST = defineRoute({
  method: 'POST',
  schema: postLicenseSchema,
  successStatus: 200,
  handler: async (ctx) => {
    const input = ctx.input;
    try {
      if (input.action === 'ACTIVATE') {
        return await activateLicenseCode({
          user_id: ctx.authUser.id,
          code: input.code,
          companyHint: await readCompanyLegalName(ctx.client, ctx.companyId),
          deviceFingerprint: computeDeviceFingerprint(),
        });
      }
      await assertOwnerOrAdmin(ctx.client, ctx.companyId, ctx.memberId);
      const token = readLicenseTicket(ctx.req);
      if (!token) throw new HttpError(403, 'LICENSE_TICKET_REQUIRED', '라이선스 로그인이 필요합니다. 다시 로그인해 주세요');
      return await transferLicenseSeat({ token, fromUserId: input.fromUserId, toUserId: input.toUserId, reason: input.reason });
    } catch (err) {
      rethrowLicenseError(err);
    }
  },
});
```

### 10. src/lib/v2/localAuthClient.ts — 파일 끝에 덧붙인다
기준 줄: getLocalAuthClient 함수의 마지막 두 줄 `  return cachedLocalClient;` 와 그 아래 `}`(파일의 마지막 줄). 그 `}` 다음에 빈 줄 하나와 아래 코드를 붙인다(위 줄들은 그대로).
```ts
/** 온보딩 뒤 라이선스 티켓 쿠키를 받는다. 가입은 이미 끝났으므로 실패해도 false 만 돌려준다. */
export async function requestLocalLicenseLogin(consents: Array<{ type: string; version: string }>): Promise<boolean> {
  const token = readStoredSession()?.access_token;
  if (!token) return false;
  try {
    const { ok, json } = await callLocalAuth({ action: 'license_login', consents }, token);
    return ok && json.licensed === true;
  } catch {
    return false;
  }
}
```

### 11. 새 파일 src/lib/v2/__tests__/localLicenseLogin.test.ts (글자 그대로)
```ts
// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { requestLocalLicenseLogin } from '@/lib/v2/localAuthClient';

describe('C-LIC2 local license login after onboarding', () => {
  beforeEach(() => { sessionStorage.clear(); });
  afterEach(() => { vi.unstubAllGlobals(); sessionStorage.clear(); });

  it('posts license_login with the stored bearer token and consents', async () => {
    sessionStorage.setItem('cobil:local_session', JSON.stringify({
      access_token: 'local-token', user: { id: 'u1' }, expires_at: Math.floor(Date.now() / 1000) + 600,
    }));
    const fetchMock = vi.fn(async (_url: string, _init?: RequestInit) => Response.json({ ok: true, licensed: true }));
    vi.stubGlobal('fetch', fetchMock);
    const consents = [{ type: 'TERMS', version: '2026-10-04' }];
    await expect(requestLocalLicenseLogin(consents)).resolves.toBe(true);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('/api/v2/local-auth');
    expect(new Headers(init?.headers).get('authorization')).toBe('Bearer local-token');
    expect(JSON.parse(String(init?.body))).toEqual({ action: 'license_login', consents });
  });

  it('returns false without a session or when the server is unreachable, and never throws', async () => {
    const fetchMock = vi.fn(async (_url: string, _init?: RequestInit): Promise<Response> => { throw new Error('offline'); });
    vi.stubGlobal('fetch', fetchMock);
    await expect(requestLocalLicenseLogin([])).resolves.toBe(false);
    expect(fetchMock).not.toHaveBeenCalled();
    sessionStorage.setItem('cobil:local_session', JSON.stringify({ access_token: 'local-token', user: { id: 'u1' } }));
    await expect(requestLocalLicenseLogin([])).resolves.toBe(false);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
```

### 12. src/app/[lang]/register/hooks/useRegisterMasterForm.ts — 두 곳(나머지 줄은 그대로)
(12-a) 14번 줄 `import { getRouteLocale } from '@/utils/locale';` 바로 아래에 두 줄:
```ts
import { requestLocalLicenseLogin } from '@/lib/v2/localAuthClient';
import { DPA_VERSION, PRIVACY_VERSION, TERMS_VERSION } from '@/lib/legal/policyVersions';
```
(12-b) 95번 줄 `        try { sessionStorage.removeItem('w4:onboarding'); } catch {}` 바로 위에 한 줄(localMode 분기 안, onboarding/company 요청 다음):
```ts
        await requestLocalLicenseLogin([{ type: 'TERMS', version: TERMS_VERSION }, { type: 'PRIVACY', version: PRIVACY_VERSION }, { type: 'DPA', version: DPA_VERSION }]);
```

### 13. verify 를 포그라운드로 한 번 돌려 exit 0 확인 후 보고서·커밋
- verify(프론트매터 그대로)를 포그라운드로 돌린다. 실패하면 이 계약의 코드 조각과 글자가 다른 곳을 고친다(시험은 바꾸지 않는다).
- 레인 최상위에 보고서 파일 REPORT_C-LIC2.md 를 쓴다: 바꾼 파일 목록, verify 마지막 20줄, 각 파일 `wc -l` 줄 수(모두 198 이하).
- git add src/server/local/licenseWriteGuard.ts src/server/local/licenseClient.ts src/server/http/defineRoute.ts src/server/auth/browserSessionCookie.ts src/app/api/v2/local-auth/route.ts src/app/api/v2/me/license/route.ts src/components/local/LicenseStatusBanner.tsx src/lib/v2/localAuthClient.ts "src/app/[lang]/register/hooks/useRegisterMasterForm.ts" src/app/api/v2/local-auth/__tests__/localAuthLicense.test.ts src/components/local/__tests__/LicenseStatusBanner.license.ui.test.tsx src/server/local/__tests__/licenseWriteGuard.test.ts src/lib/v2/__tests__/localLicenseLogin.test.ts REPORT_C-LIC2.md

git commit -m "C-LIC2: license ticket on login, local write guard, banner contract, seat transfer by operator ticket"

## 허용
- 위 코드 조각을 글자 그대로 넣는 것, 3번·9번의 파일 전체 바꾸기, 2·4·7·8·10·12번의 줄 바꾸기·넣기.
- 9번에서 readCookieValue 함수(src/app/api/v2/me/license/route.ts:30-37)를 지우는 것 — 쓰는 곳이 GET 하나뿐이고 readLicenseTicket 이 대신한다.
- 커밋 메시지 줄: git commit -m "C-LIC2: license ticket on login, local write guard, banner contract, seat transfer by operator ticket"

## 금지
- owns 밖 수정 금지: src/server/local/licenseSession.ts, src/server/local/licenseUpdates.ts, src/server/auth/verifyAccessToken.ts, src/app/api/v2/me/session/route.ts, src/server/onboarding/**, src/locales/*.json, src/server/outbound/**, src/proxy.ts, package.json, vitest.config.mts, vitest.ui.config.mts.
- 쓰는 쪽 파일은 그대로 둔다(내보내는 이름·모양이 바뀌지 않으므로 고칠 것 없음): src/app/[lang]/register/components/RegisterContent.tsx(useRegisterMasterForm 사용), src/components/layout/AppRootShell.tsx(LicenseStatusBanner 사용), src/lib/v2/supabase.ts(getLocalAuthClient 사용) — 수정 금지.
- 기존 시험 파일은 손대지 않는다: src/components/local/__tests__/LicenseStatusBanner.ui.test.tsx(시험 이름·단언 그대로), src/components/auth/__tests__/w4_onboarding.ui.test.tsx, src/server/local/__tests__/localRuntime.test.ts, src/server/local/__tests__/licenseClientContract.test.ts, src/server/local/__tests__/licenseSession.test.ts — 삭제·완화·skip 금지.
- 배너의 옛 필드 src/components/local/LicenseStatusBanner.tsx:16 `remainingDays?: number;`·src/components/local/LicenseStatusBanner.tsx:18 `expiresAt?: string | number | null;` 삭제 금지(4번은 새 이름을 앞에 더할 뿐).
- src/server/http/defineRoute.ts:71 `requireAal2` 줄·src/server/http/defineRoute.ts:77 Idempotency-Key 검사 삭제·이동 금지. 쓰기 차단을 항상 통과시키거나(빈 함수) 시험일 때만 건너뛰는 분기(`process.env.VITEST`·스택 검사) 금지.
- 새 시험 4개 파일의 시험 이름·단언 삭제·완화·skip 금지.
- 티켓·비밀값을 코드에 하드코딩 금지, console.log 로 티켓·토큰 출력 금지.
- 한글은 파일 편집 도구로 쓴다(셸 echo 금지), BOM 없이. 각 파일 198줄 이하.
- 하네스·시험은 포그라운드로만, push 금지.
