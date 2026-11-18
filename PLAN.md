---
intent: "PGR96-V2AUTHFETCH: 화면 45개 파일이 v2 를 전역 fetch 로 부르면서 Authorization 헤더를 붙이지 않아 v2 서버가 401 을 준다. 호출부를 한 단어만 바꾸면 되도록, Supabase 접근 토큰을 Bearer 로 붙이고 Response 를 그대로 돌려주는 공통 함수 v2AuthFetch 를 만든다. 호출부 교체는 다음 계약 PGR97A~D 가 폴더별로 나눠 한다"
risk: low
base: "13f9623d"
bundle: "PGR97A~D 네 레인이 모두 이 파일을 import 하므로 먼저 단독으로 병합해야 레인끼리 같은 파일을 만들지 않는다. 지금 진행 중인 계약은 포털 PGR95 하나인데 그 owns(src/lib/portal/**, src/app/[lang]/portal/**)와 겹치지 않아 묶지 않는다"
owns:
  - src/lib/v2/authFetch.ts
  - src/lib/v2/authFetch.test.ts
  - REPORT_PGR96-V2AUTHFETCH.md
owns_source: "클로드 조사(rebuild/pgr35-all 13f9623d). 새 파일 둘만 만든다. 토큰은 같은 폴더 auth.ts 의 getAccessToken 을 읽기만 하고, 시험은 auth.ts 의 setAuthProviderForTest 로 세션을 흉내 낸다. 기존 파일은 하나도 바꾸지 않는다."
tests_checked:
  - "새 파일이라 기존 시험이 이 파일을 import 하지 않는다. src/lib/v2/** 시험은 vitest.config.mts(src/**/*.test.ts) 와 vitest.ui.config.mts(src/lib/v2/**/*.test.ts, jsdom) 양쪽에서 돈다 — verify 에 둘 다 넣는다"
verify: npx tsc --noEmit -p . && npx vitest run src/lib/v2/authFetch.test.ts && npx vitest run -c vitest.ui.config.mts src/lib/v2/authFetch.test.ts && node scripts/harness/line-guard.mjs && node scripts/harness/direct-fetch-ratchet.mjs && node scripts/harness/client-secret-guard.mjs && npm run lint
attempt: 1
open:
  - none
---

# PGR96-V2AUTHFETCH — v2 인증 fetch 공통 함수

## 확정 사실 (rebuild/pgr35-all 13f9623d)

- src/server/http/defineRoute.ts:24-26: `authorization` 헤더가 없거나 `Bearer ` 로 시작하지 않으면 401 '인증 토큰이 누락되었습니다'. 미들웨어 src/proxy.ts:172-174 matcher 가 `api` 를 빼므로 쿠키를 헤더로 바꿔 주는 곳이 없다.
- src/lib/v2/auth.ts:22-26 `getAccessToken(): Promise<string | null>` — 세션 없으면 null, getSession 오류면 throw. :16-20 `setAuthProviderForTest(provider)` 가 되돌림 함수를 돌려준다. provider 는 `getSession`·`signInWithPassword`·`signInWithOAuth`·`signOut` 를 가진 객체(:6-8).
- 호출부는 `const res = await fetch('/api/v2/...', init); if (!res.ok) ...; await res.json()` 처럼 Response 를 직접 다룬다. 그래서 JSON 을 풀어 돌려주는 기존 v2Fetch(src/lib/v2/client.ts:54-)로는 한 단어 교체가 안 된다. 새 함수는 Response 를 그대로 돌려줘야 한다.
- 호출부 시험 일부는 `toHaveBeenCalledWith('/api/v2/x')`(두 번째 인자 없음)나 헤더를 일반 객체로 정확히 비교한다. 그래서 붙일 토큰이 없을 때는 받은 인자를 그대로(init 이 없으면 init 없이) fetch 에 넘겨야 한다.

## 할 일

### §0 실패하는 시험 먼저 — src/lib/v2/authFetch.test.ts

`vi.stubGlobal('fetch', vi.fn(async () => new Response('{}', { status: 200 })))` 로 fetch 를 흉내 내고, 각 시험에서 `setAuthProviderForTest({ getSession: vi.fn(async () => ({ data: { session: <세션> }, error: null })), signInWithPassword: vi.fn(), signInWithOAuth: vi.fn(), signOut: vi.fn() } as any)` 의 되돌림 함수를 afterEach 에서 부른다. `vi.unstubAllGlobals()` 도 afterEach.

- A1 세션 `{ access_token: 'tok' }`, `v2AuthFetch('/api/v2/x', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' })` → fetch 가 1번, 인자 `('/api/v2/x', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer tok' }, body: '{}' })` 와 `toEqual`. 반환값이 fetch 가 돌려준 Response 와 같은 객체(`toBe`).
- A2 세션 null, 같은 호출 → fetch 인자의 두 번째가 넘긴 init 과 `toBe`(같은 객체, Authorization 없음).
- A3 세션 null, `v2AuthFetch('/api/v2/x')`(init 없음) → `fetch.mock.calls[0]` 의 길이가 1.
- A4 세션 `{ access_token: 'tok' }`, init 없음 → fetch 인자 `('/api/v2/x', { headers: { Authorization: 'Bearer tok' } })`.
- A5 세션 `{ access_token: 'tok' }`, init.headers 에 `authorization: 'Bearer mine'`(소문자 키) → fetch 인자의 init 이 넘긴 것과 `toBe`, getSession 이 0번 불림.
- A6 세션 `{ access_token: 'tok' }`, init.headers 가 `new Headers({ 'Content-Type': 'application/json' })` → fetch 에 넘어간 headers 가 Headers 이고 `.get('Authorization') === 'Bearer tok'`, `.get('Content-Type') === 'application/json'`. 넘긴 원래 Headers 객체에는 Authorization 이 없다(복사본에 붙인다).
- A7 세션 `{ access_token: 'tok' }`, init.headers 가 배열 `[['Content-Type', 'application/json']]` → 넘어간 headers 가 `[['Content-Type', 'application/json'], ['Authorization', 'Bearer tok']]`.
- A8 getSession 이 `{ data: { session: null }, error: new Error('boom') }` → 던지지 않고, fetch 인자의 init 이 넘긴 것과 `toBe`.

### §1 src/lib/v2/authFetch.ts

```ts
import { getAccessToken } from './auth';

function hasAuthorization(headers: HeadersInit | undefined): boolean {
  if (!headers) return false;
  if (headers instanceof Headers) return headers.has('Authorization');
  if (Array.isArray(headers)) return headers.some(([key]) => key.toLowerCase() === 'authorization');
  return Object.keys(headers).some((key) => key.toLowerCase() === 'authorization');
}

function withAuthorization(headers: HeadersInit | undefined, value: string): HeadersInit {
  if (headers instanceof Headers) {
    const copy = new Headers(headers);
    copy.set('Authorization', value);
    return copy;
  }
  if (Array.isArray(headers)) return [...headers, ['Authorization', value]];
  return { ...(headers ?? {}), Authorization: value };
}

/** v2 라우트를 Response 그대로 받는 전역 fetch 대체. Supabase 접근 토큰을 Bearer 로 붙인다. */
export async function v2AuthFetch(input: string, init?: RequestInit): Promise<Response> {
  if (hasAuthorization(init?.headers)) return fetch(input, init);
  const token = await getAccessToken().catch(() => null);
  if (!token) return init === undefined ? fetch(input) : fetch(input, init);
  return fetch(input, { ...init, headers: withAuthorization(init?.headers, `Bearer ${token}`) });
}
```
이 코드를 그대로 쓴다. 토큰 값을 console 에 찍거나 오류 메시지에 넣지 마라.

### §2 보고서·커밋

REPORT_PGR96-V2AUTHFETCH.md 에 §0 시험이 §1 전에 실패한 출력 요약(모듈 없음 오류면 그렇게), verify 각 명령 결과. 그다음 세 파일을 한 커밋으로 `git commit -m "PGR96-V2AUTHFETCH: v2 인증 fetch 공통 함수"`.

## 금지

- src/lib/v2/auth.ts·src/lib/v2/client.ts 를 고치지 마라(src/lib/v2/auth.ts:22). 기존 v2Fetch 에 이 기능을 합치지 마라 — 반환 모양이 다르다(src/lib/v2/client.ts:54).
- 이 계약에서 호출부(화면·훅) 파일을 바꾸지 마라 — PGR97A~D 의 일이다(src/server/http/defineRoute.ts:24).
- 토큰이 없을 때 쿠키·localStorage 에서 토큰을 찾는 대체 경로를 만들지 마라(src/proxy.ts:173).
- 시험을 skip 하거나 단언을 느슨하게 쓰지 마라. 백그라운드 실행·push·배포 금지(PLAN.md:1).
