---
intent: "C-LIC1 — 코빌원 로컬판 라이선스 클라이언트를 운영 Worker 계약에 맞춘다. 지금은 Worker verify 의 409 SESSION_SUPERSEDED·403 LICENSE_INACTIVE·403 DEVICE_MISMATCH·429·400 이 모두 오프라인 48시간 티켓으로 빠져, 다른 PC 로그인·정지·만료여도 계속 쓸 수 있다. 고친 뒤: 4xx 는 전부 오류(만료 reason 은 온라인 읽기 전용), 5xx·통신 실패만 오프라인, 라이선스 로그인·티켓 쿠키 도우미와 서명된 업데이트 매니페스트 검증 도우미가 생긴다."
risk: high
manual: contract-v1
bundle: 클라이언트 라이선스 라이브러리 묶음, 배선은 C-LIC2
owns:
  - src/server/local/licenseClient.ts
  - src/server/local/licenseSession.ts
  - src/server/local/licenseUpdates.ts
  - src/server/auth/browserSessionCookie.ts
  - src/server/local/__tests__/licenseClientContract.test.ts
  - src/server/local/__tests__/licenseSession.test.ts
  - src/server/local/__tests__/licenseUpdates.test.ts
  - PLAN.md
  - REPORT_C-LIC1.md
owns_source: git ls-files src/server/local/licenseClient.ts src/server/auth/browserSessionCookie.ts
impact_source: grep -rln -e getLicenseStatus -e postLicenseServer -e isCookieSecure -e browserSessionCookie src
tests_checked: grep -rln -e getLicenseStatus -e browserSessionCookie src/server/local/__tests__ src/server/auth/__tests__ src/server/onboarding/__tests__
verify: "npx tsc --noEmit && npx vitest run src/server/local/__tests__/localRuntime.test.ts src/server/local/__tests__/licenseClientContract.test.ts src/server/local/__tests__/licenseSession.test.ts src/server/local/__tests__/licenseUpdates.test.ts src/server/onboarding/__tests__/localOnboardingLicense.test.ts"
attempt: 1
open:
  - "transferLicenseSeat 입력 변경(운영자 티켓)은 me/license route 와 함께 C-LIC2 에서 한다 — 여기서 바꾸면 route 의 tsc 가 깨진다. 클로드 결정."
  - "기존 SESSION_KICKED_BY_NEW_DEVICE 분기와 시험(localRuntime.test.ts:107-111)은 옛 Node 서버 호환으로 그대로 둔다. 클로드 결정."
---

# C-LIC1 — 라이선스 클라이언트: 4xx 오류 표·로그인 티켓 쿠키·서명 매니페스트

## 할 일 (순서대로)

### 0. 먼저 한 줄로 답하라: 이 작업이 파일 편집 + CLI 만으로 가능한가 yes/no

### 1. 실패하는 시험 먼저 — 새 파일 src/server/local/__tests__/licenseClientContract.test.ts (글자 그대로)
```ts
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import * as jose from 'jose';
import { getLicenseStatus } from '../licenseClient';

const DAY_MS = 86_400_000;
const NOW = Date.UTC(2026, 10, 26, 0, 0, 0);

async function setupTicket() {
  const { publicKey, privateKey } = await jose.generateKeyPair('EdDSA', { crv: 'Ed25519' });
  process.env.LICENSE_PUBLIC_KEY_PEM = await jose.exportSPKI(publicKey);
  process.env.LICENSE_SERVER_URL = 'http://license.invalid';
  return new jose.SignJWT({
    session_version: 2,
    device_fingerprint: 'dev-a',
    license_expires_at: new Date(NOW + 100 * DAY_MS).toISOString(),
    plan: 'LICENSE_3Y',
    sales_channel: 'PROMO',
  })
    .setProtectedHeader({ alg: 'EdDSA' })
    .setSubject('user-1')
    .setIssuer('cobil-license-server')
    .setAudience('cobil-desktop')
    .setIssuedAt(Math.floor(NOW / 1000))
    .setExpirationTime(Math.floor(NOW / 1000) + 48 * 3600)
    .sign(privateKey);
}

const answer = (status: number, code: string, details?: Record<string, unknown>) => async () =>
  new Response(JSON.stringify({ ok: false, error: { code, message: code, details } }), { status });

describe('C-LIC1 license verify contract', () => {
  const savedEnv = { ...process.env };
  beforeEach(() => { process.env = { ...savedEnv }; });
  afterEach(() => { process.env = savedEnv; });

  it('rejects every 4xx verify answer instead of falling back to the offline ticket', async () => {
    const ticket = await setupTicket();
    const cases: Array<[number, string, Record<string, unknown> | undefined, string]> = [
      [409, 'SESSION_SUPERSEDED', undefined, 'SESSION_SUPERSEDED'],
      [403, 'LICENSE_INACTIVE', { reason: 'suspended' }, 'LICENSE_SUSPENDED'],
      [403, 'LICENSE_INACTIVE', { reason: 'not_found' }, 'LICENSE_INACTIVE'],
      [403, 'DEVICE_MISMATCH', undefined, 'DEVICE_MISMATCH'],
      [401, 'TOKEN_EXPIRED', undefined, 'INVALID_TOKEN'],
      [429, 'IP_BLOCKED', undefined, 'IP_BLOCKED'],
      [400, 'VALIDATION_ERROR', undefined, 'VALIDATION_ERROR'],
    ];
    for (const [status, code, details, expected] of cases) {
      await expect(
        getLicenseStatus({ ticket, nowMs: NOW, fetchImpl: answer(status, code, details) }),
      ).rejects.toMatchObject({ code: expected, statusCode: status });
    }
  });

  it('turns LICENSE_INACTIVE reason expired into an online read-only result', async () => {
    const ticket = await setupTicket();
    const res = await getLicenseStatus({
      ticket, nowMs: NOW, fetchImpl: answer(403, 'LICENSE_INACTIVE', { reason: 'expired', daysRemaining: -3 }),
    });
    expect(res).toMatchObject({ source: 'ONLINE', readOnly: true, active: false, daysRemaining: -3, dDayLabel: 'D+3', alertStage: 'EXPIRED' });
  });

  it('keeps the 48h offline ticket only for network errors and 5xx', async () => {
    const ticket = await setupTicket();
    const down = async () => { throw new Error('ECONNREFUSED'); };
    for (const fetchImpl of [down, answer(500, 'INTERNAL_ERROR'), answer(503, 'EMERGENCY_LOCKDOWN')]) {
      const res = await getLicenseStatus({ ticket, nowMs: NOW, fetchImpl });
      expect(res.source).toBe('OFFLINE_TICKET');
      expect(res.readOnly).toBe(false);
    }
  });
});
```

### 2. src/server/local/licenseClient.ts — 오류 표
(2-a) 45번 줄 `  INVALID_TOKEN: '유효하지 않거나 만료된 라이선스 티켓입니다',` 바로 아래에 세 줄(글자 그대로):
```ts
  SESSION_SUPERSEDED: '다른 PC에서 로그인되어 이 PC의 라이선스 세션이 종료되었습니다',
  LICENSE_INACTIVE: '라이선스를 찾을 수 없거나 사용할 수 없습니다',
  DEVICE_MISMATCH: '이 PC에 발급된 라이선스 티켓이 아닙니다',
```
(2-b) 140번 줄 `const code = String(json?.error?.code ?? '');` 바로 아래에 한 줄(들여쓰기 6칸):
```ts
      const reason = String(json?.error?.details?.reason ?? '');
```
(2-c) 142번 줄 `if (code === 'LICENSE_SUSPENDED') throw new LicenseClientError(code, 403, PUBLIC_MESSAGES[code]);` 를 아래 한 줄로 바꾼다(들여쓰기 6칸):
```ts
      if (code === 'LICENSE_SUSPENDED' || (code === 'LICENSE_INACTIVE' && reason === 'suspended')) throw new LicenseClientError('LICENSE_SUSPENDED', 403, PUBLIC_MESSAGES.LICENSE_SUSPENDED);
```
(2-d) 143번 줄 `if (code === 'LICENSE_EXPIRED') {` 를 아래 한 줄로 바꾼다(블록 안 두 줄은 그대로):
```ts
      if (code === 'LICENSE_EXPIRED' || (code === 'LICENSE_INACTIVE' && reason === 'expired')) {
```
(2-e) 147번 줄 `if (res.status === 401) throw new LicenseClientError('INVALID_TOKEN', 401, PUBLIC_MESSAGES.INVALID_TOKEN);` 는 그대로 두고 바로 아래에 세 줄(들여쓰기 6칸):
```ts
      if (res.status >= 400 && res.status < 500) {
        throw new LicenseClientError(code || 'LICENSE_REJECTED', res.status, PUBLIC_MESSAGES[code] ?? '라이선스 서버가 요청을 거절했습니다');
      }
```
(2-f) 164번 줄 `async function postLicenseServer<T>(` 맨 앞에 `export ` 를 붙인다(나머지 글자 그대로).

입력 변형별 기대 결과(getLicenseStatus, ticket 있음, LICENSE_SERVER_URL 있음):
| 서버 응답 | 결과 |
|---|---|
| 200 ok:true | ONLINE 결과(지금과 같음) |
| 409 SESSION_SUPERSEDED | throw code SESSION_SUPERSEDED, statusCode 409 |
| 403 LICENSE_INACTIVE reason expired | ONLINE readOnly true, daysRemaining = details.daysRemaining |
| 403 LICENSE_INACTIVE reason suspended | throw LICENSE_SUSPENDED 403 |
| 403 LICENSE_INACTIVE reason not_found·없음 | throw LICENSE_INACTIVE 403 |
| 403 DEVICE_MISMATCH · 429 IP_BLOCKED · 400 | throw 그 code, 그 status |
| 401 (TOKEN_EXPIRED·INVALID_TOKEN·code 없음) | throw INVALID_TOKEN 401 (기존 147번 줄) |
| 401 SESSION_KICKED_BY_NEW_DEVICE | throw 그 code 401 (기존 141번 줄) |
| 5xx · fetch throw · JSON 깨짐 | 오프라인 티켓 검증(지금과 같음) |

### 3. src/server/auth/browserSessionCookie.ts:3
`function isCookieSecure(request: Request): boolean {` 맨 앞에 `export ` 를 붙인다. 그 밖의 줄은 손대지 않는다.

### 4. 새 파일 src/server/local/licenseSession.ts (글자 그대로)
```ts
import { createHash } from 'node:crypto';
import os from 'node:os';
import { z } from 'zod';
import { isCookieSecure } from '@/server/auth/browserSessionCookie';
import { postLicenseServer } from './licenseClient';

export const LICENSE_TICKET_COOKIE = 'cobil_license_ticket';
const TICKET_MAX_AGE_SEC = 48 * 3600;

export const licenseConsentsSchema = z
  .array(z.object({ type: z.string().regex(/^[A-Z_]{2,32}$/), version: z.string().min(1).max(32) }).strict())
  .max(10);
export type LicenseConsent = z.infer<typeof licenseConsentsSchema>[number];

export interface LicenseLoginResult {
  ticket: string; sessionVersion: number; expiresAt: number; licenseExpiresAt: number; daysRemaining: number; plan: string;
}

// ponytail: 호스트 이름·CPU 가 바뀌면 지문이 바뀌어 DEVICE_MISMATCH → 다시 로그인. 하드웨어 ID 가 필요해지면 그때 바꾼다.
export function computeDeviceFingerprint(): string {
  const cpu = os.cpus()[0]?.model ?? '';
  return createHash('sha256').update([os.hostname(), os.platform(), os.arch(), cpu, String(os.totalmem())].join('|')).digest('hex');
}

export function loginLicenseSession(input: { userId: string; consents?: LicenseConsent[] }, f?: typeof fetch) {
  return postLicenseServer<LicenseLoginResult>(
    '/api/v1/auth/login',
    { ['userId']: input.userId, deviceFingerprint: computeDeviceFingerprint(), consents: input.consents },
    f,
  );
}

function ticketCookie(value: string, maxAge: number, secure: boolean): string {
  return `${LICENSE_TICKET_COOKIE}=${value}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${maxAge}${secure ? '; Secure' : ''}`;
}

export async function issueLicenseTicketCookie(
  request: Request, userId: string, consents?: LicenseConsent[], f?: typeof fetch,
): Promise<string | null> {
  try {
    const { ticket } = await loginLicenseSession({ userId, consents }, f);
    if (typeof ticket !== 'string' || !ticket) return null;
    return ticketCookie(encodeURIComponent(ticket), TICKET_MAX_AGE_SEC, isCookieSecure(request));
  } catch {
    return null;
  }
}

export function clearLicenseTicket(response: Response, request: Request): Response {
  response.headers.append('Set-Cookie', ticketCookie('', 0, isCookieSecure(request)));
  return response;
}

export function readLicenseTicket(req: Request): string | undefined {
  const header = req.headers.get('x-license-ticket')?.trim();
  if (header) return header;
  for (const part of (req.headers.get('cookie') ?? '').split(';')) {
    const [k, ...rest] = part.trim().split('=');
    if (k !== LICENSE_TICKET_COOKIE || rest.length === 0) continue;
    try {
      return decodeURIComponent(rest.join('=')) || undefined;
    } catch {
      return undefined;
    }
  }
  return undefined;
}
```

### 5. 새 파일 src/server/local/licenseUpdates.ts (글자 그대로)
```ts
import { createHash, createPublicKey, timingSafeEqual, verify } from 'node:crypto';
import { LicenseClientError } from './licenseClient';

export type ReleaseChannel = 'stable' | 'beta';
export interface ReleaseManifest {
  version: string; channel: ReleaseChannel; sha256: string; downloadUrl: string;
  releaseNotes: string; publishedAt: string; signature: string;
}
export interface UpdateCheckResult { updateAvailable: boolean; currentVersion: string; manifest?: ReleaseManifest }

const SEMVER = /^(\d+)\.(\d+)\.(\d+)$/;
const SHA256_HEX = /^[0-9a-f]{64}$/i;
const SIGNATURE = /^[A-Za-z0-9_-]{86}$/;

function invalidManifest(): never {
  throw new LicenseClientError('UPDATE_MANIFEST_INVALID', 502, '업데이트 정보의 서명을 확인할 수 없습니다');
}

export function manifestSigningPayload(m: { version: string; channel: string; sha256: string; downloadUrl: string }): string {
  return ['cobil-manifest-v1', m.version, m.channel, m.sha256.toLowerCase(), m.downloadUrl].join('\n');
}

function compareSemver(a: string, b: string): number {
  const pa = SEMVER.exec(a) ?? [];
  const pb = SEMVER.exec(b) ?? [];
  for (let i = 1; i <= 3; i += 1) {
    const d = Number(pa[i]) - Number(pb[i]);
    if (d !== 0) return d;
  }
  return 0;
}

export function verifyReleaseManifest(raw: unknown, expectedChannel: ReleaseChannel): ReleaseManifest {
  const pem = process.env.LICENSE_RELEASE_PUBLIC_KEY_PEM?.replace(/\\n/g, '\n');
  if (!pem) throw new LicenseClientError('UPDATE_KEY_MISSING', 503, '업데이트 서명 공개키가 설정되지 않았습니다');
  const m = (raw ?? {}) as Record<string, unknown>;
  const { version, sha256, downloadUrl, signature } = m;
  if (typeof version !== 'string' || !SEMVER.test(version) || m.channel !== expectedChannel) invalidManifest();
  if (typeof sha256 !== 'string' || !SHA256_HEX.test(sha256)) invalidManifest();
  if (typeof signature !== 'string' || !SIGNATURE.test(signature)) invalidManifest();
  if (typeof downloadUrl !== 'string' || !downloadUrl.startsWith('https://')) invalidManifest();
  let ok = false;
  try {
    const payload = manifestSigningPayload({ version, channel: expectedChannel, sha256, downloadUrl });
    ok = verify(null, Buffer.from(payload), createPublicKey(pem), Buffer.from(signature, 'base64url'));
  } catch {
    ok = false;
  }
  if (!ok) invalidManifest();
  return {
    version, channel: expectedChannel, sha256: sha256.toLowerCase(), downloadUrl,
    releaseNotes: String(m.releaseNotes ?? ''), publishedAt: String(m.publishedAt ?? ''), signature,
  };
}

export async function checkForUpdate(params: {
  currentVersion: string; channel: ReleaseChannel; fetchImpl?: typeof fetch;
}): Promise<UpdateCheckResult> {
  const { currentVersion, channel } = params;
  if (!SEMVER.test(currentVersion)) throw new LicenseClientError('UPDATE_VERSION_INVALID', 500, '현재 프로그램 버전을 확인할 수 없습니다');
  const serverUrl = process.env.LICENSE_SERVER_URL?.replace(/\/+$/, '');
  if (!serverUrl) throw new LicenseClientError('LICENSE_SERVER_UNAVAILABLE', 503, '라이선스 서버 주소가 설정되지 않았습니다');
  let res: Response;
  try {
    res = await (params.fetchImpl ?? fetch)(`${serverUrl}/api/v1/updates/manifest?channel=${channel}`, { signal: AbortSignal.timeout(5000) });
  } catch {
    throw new LicenseClientError('UPDATE_CHECK_FAILED', 503, '업데이트 서버에 연결할 수 없습니다');
  }
  if (res.status === 404) return { updateAvailable: false, currentVersion };
  const json = (await res.json().catch(() => null)) as { ok?: boolean; data?: unknown } | null;
  if (!res.ok || !json?.ok) throw new LicenseClientError('UPDATE_CHECK_FAILED', 502, '업데이트 정보를 받을 수 없습니다');
  const manifest = verifyReleaseManifest(json.data, channel);
  return { updateAvailable: compareSemver(manifest.version, currentVersion) > 0, currentVersion, manifest };
}

export async function verifyInstallerSha256(data: AsyncIterable<Uint8Array>, expectedHex: string): Promise<boolean> {
  if (!SHA256_HEX.test(expectedHex)) return false;
  const hash = createHash('sha256');
  for await (const chunk of data) hash.update(chunk);
  return timingSafeEqual(hash.digest(), Buffer.from(expectedHex, 'hex'));
}
```

### 6. 새 파일 src/server/local/__tests__/licenseSession.test.ts (글자 그대로)
```ts
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import {
  LICENSE_TICKET_COOKIE,
  clearLicenseTicket,
  computeDeviceFingerprint,
  issueLicenseTicketCookie,
  licenseConsentsSchema,
  readLicenseTicket,
} from '../licenseSession';

describe('C-LIC1 license session helpers', () => {
  const savedEnv = { ...process.env };
  beforeEach(() => { process.env = { ...savedEnv, LICENSE_SERVER_URL: 'http://license.invalid', COBIL_LOCAL_MODE: 'true' }; });
  afterEach(() => { process.env = savedEnv; });

  it('issues a strict HttpOnly 48h ticket cookie from the license login', async () => {
    let url = '';
    let sent: unknown = null;
    const okFetch = async (input: RequestInfo | URL, init?: RequestInit) => {
      url = String(input);
      sent = JSON.parse(String(init?.body));
      return new Response(JSON.stringify({ ok: true, data: { ticket: 'aaa.bbb.ccc' } }), { status: 200 });
    };
    const req = new Request('http://192.168.0.10:3000/api/v2/local-auth');
    const cookie = await issueLicenseTicketCookie(req, 'user-1', [{ type: 'TERMS', version: '2026-10-04' }], okFetch);
    expect(url).toBe('http://license.invalid/api/v1/auth/login');
    expect(sent).toEqual({ userId: 'user-1', deviceFingerprint: computeDeviceFingerprint(), consents: [{ type: 'TERMS', version: '2026-10-04' }] });
    expect(cookie).toBe(`${LICENSE_TICKET_COOKIE}=aaa.bbb.ccc; Path=/; HttpOnly; SameSite=Strict; Max-Age=172800`);
    const secureCookie = await issueLicenseTicketCookie(new Request('https://cobil.local/api/v2/local-auth'), 'user-1', undefined, okFetch);
    expect(secureCookie).toBe(`${LICENSE_TICKET_COOKIE}=aaa.bbb.ccc; Path=/; HttpOnly; SameSite=Strict; Max-Age=172800; Secure`);
  });

  it('returns null instead of a cookie when the license server refuses or is down', async () => {
    const req = new Request('https://cobil.local/api/v2/local-auth');
    const refused = async () => new Response(JSON.stringify({ ok: false, error: { code: 'LICENSE_EXPIRED' } }), { status: 403 });
    const down = async () => { throw new Error('ECONNREFUSED'); };
    expect(await issueLicenseTicketCookie(req, 'user-1', undefined, refused)).toBeNull();
    expect(await issueLicenseTicketCookie(req, 'user-1', undefined, down)).toBeNull();
  });

  it('reads the ticket from header or cookie and clears it with Max-Age=0', () => {
    expect(readLicenseTicket(new Request('http://x/', { headers: { 'x-license-ticket': 'h.t.k' } }))).toBe('h.t.k');
    expect(readLicenseTicket(new Request('http://x/', { headers: { cookie: `a=1; ${LICENSE_TICKET_COOKIE}=c.k.t` } }))).toBe('c.k.t');
    expect(readLicenseTicket(new Request('http://x/'))).toBeUndefined();
    const res = clearLicenseTicket(new Response(null), new Request('https://cobil.local/'));
    expect(res.headers.get('set-cookie')).toBe(`${LICENSE_TICKET_COOKIE}=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0; Secure`);
  });

  it('fingerprints this PC as a stable sha256 hex and validates consents', () => {
    expect(computeDeviceFingerprint()).toMatch(/^[0-9a-f]{64}$/);
    expect(computeDeviceFingerprint()).toBe(computeDeviceFingerprint());
    expect(licenseConsentsSchema.safeParse([{ type: 'TERMS', version: '2026-10-04' }]).success).toBe(true);
    expect(licenseConsentsSchema.safeParse([{ type: 'terms', version: '1' }]).success).toBe(false);
    expect(licenseConsentsSchema.safeParse([{ type: 'TERMS', version: '1', extra: 1 }]).success).toBe(false);
  });
});
```

### 7. 새 파일 src/server/local/__tests__/licenseUpdates.test.ts (글자 그대로)
```ts
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { createHash, generateKeyPairSync, sign } from 'node:crypto';
import { Readable } from 'node:stream';
import { checkForUpdate, manifestSigningPayload, verifyInstallerSha256, verifyReleaseManifest } from '../licenseUpdates';

const keys = generateKeyPairSync('ed25519', {
  privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  publicKeyEncoding: { type: 'spki', format: 'pem' },
});
const SHA = 'a'.repeat(64);

function signed(over: Record<string, string> = {}) {
  const m = {
    version: '1.2.0', channel: 'stable', sha256: SHA, downloadUrl: 'https://dl.cobil.kr/cobilone-1.2.0.exe',
    releaseNotes: '', publishedAt: '2026-11-26T00:00:00.000Z', ...over,
  };
  return { ...m, signature: sign(null, Buffer.from(manifestSigningPayload(m)), keys.privateKey).toString('base64url') };
}

const manifestFetch = (status: number, body: unknown) => async () => new Response(JSON.stringify(body), { status });

describe('C-LIC1 signed update manifest', () => {
  const savedEnv = { ...process.env };
  beforeEach(() => {
    process.env = { ...savedEnv, LICENSE_RELEASE_PUBLIC_KEY_PEM: keys.publicKey, LICENSE_SERVER_URL: 'http://license.invalid' };
  });
  afterEach(() => { process.env = savedEnv; });

  it('accepts a manifest signed with the release key and rejects tampering', () => {
    expect(manifestSigningPayload({ version: '1.2.0', channel: 'stable', sha256: 'AB'.repeat(32), downloadUrl: 'https://x/a.exe' }))
      .toBe(`cobil-manifest-v1\n1.2.0\nstable\n${'ab'.repeat(32)}\nhttps://x/a.exe`);
    expect(verifyReleaseManifest(signed(), 'stable').version).toBe('1.2.0');
    const bad = { code: 'UPDATE_MANIFEST_INVALID' };
    expect(() => verifyReleaseManifest({ ...signed(), version: '9.9.9' }, 'stable')).toThrow(expect.objectContaining(bad));
    expect(() => verifyReleaseManifest(signed(), 'beta')).toThrow(expect.objectContaining(bad));
    expect(() => verifyReleaseManifest({ ...signed(), signature: null }, 'stable')).toThrow(expect.objectContaining(bad));
    expect(() => verifyReleaseManifest(signed({ downloadUrl: 'http://dl.cobil.kr/a.exe' }), 'stable')).toThrow(expect.objectContaining(bad));
    expect(() => verifyReleaseManifest(signed({ sha256: 'zz' }), 'stable')).toThrow(expect.objectContaining(bad));
    delete process.env.LICENSE_RELEASE_PUBLIC_KEY_PEM;
    expect(() => verifyReleaseManifest(signed(), 'stable')).toThrow(expect.objectContaining({ code: 'UPDATE_KEY_MISSING', statusCode: 503 }));
  });

  it('reports an update only for a newer signed version', async () => {
    let asked = '';
    const fetchImpl = async (input: RequestInfo | URL) => {
      asked = String(input);
      return new Response(JSON.stringify({ ok: true, data: signed() }), { status: 200 });
    };
    const newer = await checkForUpdate({ currentVersion: '1.1.9', channel: 'stable', fetchImpl });
    expect(asked).toBe('http://license.invalid/api/v1/updates/manifest?channel=stable');
    expect(newer.updateAvailable).toBe(true);
    expect(newer.manifest?.version).toBe('1.2.0');
    expect((await checkForUpdate({ currentVersion: '1.2.0', channel: 'stable', fetchImpl })).updateAvailable).toBe(false);
    expect((await checkForUpdate({ currentVersion: '1.10.0', channel: 'stable', fetchImpl })).updateAvailable).toBe(false);
    const none = await checkForUpdate({ currentVersion: '1.0.0', channel: 'stable', fetchImpl: manifestFetch(404, { ok: false }) });
    expect(none.updateAvailable).toBe(false);
    await expect(checkForUpdate({ currentVersion: '1.0.0', channel: 'stable', fetchImpl: manifestFetch(500, { ok: false }) }))
      .rejects.toMatchObject({ code: 'UPDATE_CHECK_FAILED' });
  });

  it('checks the installer sha256 before install', async () => {
    const bytes = Buffer.from('cobilone-installer-bytes');
    const hex = createHash('sha256').update(bytes).digest('hex');
    expect(await verifyInstallerSha256(Readable.from([bytes]), hex)).toBe(true);
    expect(await verifyInstallerSha256(Readable.from([bytes]), SHA)).toBe(false);
    expect(await verifyInstallerSha256(Readable.from([bytes]), 'not-hex')).toBe(false);
  });
});
```

### 8. verify 를 포그라운드로 한 번 돌려 exit 0 확인 후 보고서·커밋
- verify(프론트매터 그대로)를 포그라운드로 돌린다. 실패하면 이 계약의 코드 조각과 글자가 다른 곳을 고친다(시험은 바꾸지 않는다).
- 레인 최상위에 보고서 파일 REPORT_C-LIC1.md 를 쓴다: 바꾼 파일 목록, verify 마지막 20줄, 각 파일 `wc -l` 줄 수(모두 199 이하).
- git add src/server/local/licenseClient.ts src/server/local/licenseSession.ts src/server/local/licenseUpdates.ts src/server/auth/browserSessionCookie.ts src/server/local/__tests__/licenseClientContract.test.ts src/server/local/__tests__/licenseSession.test.ts src/server/local/__tests__/licenseUpdates.test.ts REPORT_C-LIC1.md

git commit -m "C-LIC1: license client 4xx contract, ticket cookie helpers, signed update manifest"

## 허용
- 위 코드 조각을 글자 그대로 넣는 것, 2번의 줄 바꾸기, 3번·2-f 의 `export ` 붙이기.
- 커밋 메시지 줄: git commit -m "C-LIC1: license client 4xx contract, ticket cookie helpers, signed update manifest"

## 금지
- owns 밖 수정 금지: src/app/api/v2/local-auth/route.ts, src/app/api/v2/me/license/route.ts, src/app/api/v2/me/route.ts, src/app/api/v2/me/session/route.ts, src/server/auth/verifyAccessToken.ts, src/server/http/defineRoute.ts, src/locales/*.json, src/server/outbound/**, src/proxy.ts, package.json.
- src/server/local/__tests__/localRuntime.test.ts 는 손대지 않는다 — 시험 이름 5개·단언 그대로 통과해야 한다(삭제·완화·skip 금지).
- src/server/local/licenseClient.ts:141 SESSION_KICKED_BY_NEW_DEVICE 분기·src/server/local/licenseClient.ts:147 401 분기·src/server/local/licenseClient.ts:152 오프라인 티켓 경로 삭제 금지. transferLicenseSeat·activateLicenseCode·startLicenseTrial 시그니처 변경 금지(C-LIC2 몫).
- 새 시험 3개 파일의 시험 이름·단언 삭제·완화·skip 금지, 시험 감지 분기(`process.env.VITEST`·스택 검사) 금지.
- 공개키·티켓 값을 코드에 하드코딩 금지(시험의 런타임 생성 키만 허용). console.log 로 티켓·키 출력 금지.
- 한글은 파일 편집 도구로 쓴다(셸 echo 금지), BOM 없이. 각 파일 199줄 이하.
- 하네스·시험은 포그라운드로만, push 금지.
