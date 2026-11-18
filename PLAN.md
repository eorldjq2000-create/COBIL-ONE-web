---
intent: "PGR100-COMPANYHDR: v2 서버는 x-company-id 를 회사 UUID 로만 받는데(src/server/http/defineRoute.ts:36-37·:80-86, src/app/api/v2/me/route.ts:25-26) 화면 184개 파일이 appUser.company_code(회사 코드 문자열, src/contexts/auth/fromMeProfile.ts:17)를 보내거나 아예 안 보낸다(약 112건). 호출부를 고치지 않고, 요청이 지나는 공통 세 곳(apiFetch·v2AuthFetch·v2Fetch)에서 /api/v2/ 요청의 회사 헤더를 현재 회사 UUID 로 맞춘다"
risk: high
base: "ec0b534a"
owns:
  - src/lib/v2/requestCompany.ts
  - src/lib/v2/requestCompany.test.ts
  - src/lib/apiClient.ts
  - src/lib/apiClient.test.ts
  - src/lib/v2/authFetch.ts
  - src/lib/v2/authFetch.test.ts
  - src/lib/v2/client.ts
  - src/lib/v2/client.test.ts
  - src/contexts/auth/useAuthState.ts
  - REPORT_PGR100-COMPANYHDR.md
owns_source: "클로드 조사(Sonnet 회사 헤더 전수 조사 + 클로드 재확인, rebuild/pgr35-all). 새 모듈 1개와 그것을 쓰는 공통 요청 함수 3개, 값을 넣는 로그인 상태 훅 1개, 각 시험."
tests_checked:
  - "회사 값은 useAuthState 만 넣는다(§3). 실제 로그인 훅을 렌더하는 시험은 src/components/auth/__tests__/AuthProvider.ui.test.tsx 하나(`<AuthProvider` grep), useAuthState 를 이름으로 쓰는 시험은 src/components/layout/__tests__/AppRootShellMfaI18n.ui.test.tsx 하나 — 둘 다 verify 에 넣는다. 나머지 시험은 AuthContext 를 가짜로 바꾸거나 쓰지 않아 회사 값이 null 이고, null 이면 세 함수 동작이 지금과 같다(§1 C1). 형식 검사기가 나열한 나머지는 apiClient·client 이름이 겹친 것이다"
verify: npx tsc --noEmit -p . && npx vitest run src/lib/v2 src/lib/apiClient.test.ts src/lib/apiClient.emailRetry.test.ts src/lib/apiClient.enroll.test.ts src/contexts/auth && npx vitest run -c vitest.ui.config.mts src/lib/v2 src/components/auth src/components/layout && node scripts/harness/line-guard.mjs && node scripts/harness/client-secret-guard.mjs && node scripts/harness/portal-auth-points.mjs && npm run lint
attempt: 1
open:
  - none
---

# PGR100-COMPANYHDR — v2 요청 회사 헤더를 현재 회사 UUID 로

## 확정 사실

- 서버: defineRoute.ts:36-37 은 x-company-id 가 없으면 400, :80-86 은 그 값을 `ms.company_id = $1`(uuid 열)로 비교해 회원 소속이 없으면 403. /api/v2/me 는 값이 uuid 가 아니면 400(me/route.ts:25-26). 서버가 소속을 다시 확인하므로 클라이언트가 붙이는 값은 권한을 넓히지 못한다.
- 회사 코드와 UUID 는 다른 열이다(db/migrations/0001_init.sql:61,69, 시험 시드 tests/pg/fixtures/seed.ts:50 은 `CO_A_<시각>`).
- 클라이언트: appUser.company_code = profile.company.code, appUser.company_id = profile.company.id(fromMeProfile.ts:16-17). company_code 를 쓰는 화면 파일 184개, company_id 9개.
- 공통 요청 함수: apiFetch(src/lib/apiClient.ts:9, 회사 헤더 손대지 않음), v2AuthFetch(src/lib/v2/authFetch.ts, PGR96), v2Fetch(src/lib/v2/client.ts:66, companyId 옵션을 줄 때만 설정).
- 로그인 상태: src/contexts/auth/useAuthState.ts — 세션 없음 분기 :33-39, 프로필 성공 :63-64(me.profile 은 nullable, profile.company = {id uuid, code}), 실패 catch :66-68.
- 변환에서 빼는 경로(안티 적대 검수 반영): `/api/v2/portal/`(손님 인증, src/server/portal/w4/auth.ts), `/api/v2/onboarding/`·`/api/v2/invites/`(회사 소속 전, src/server/onboarding/bootstrap.ts:64), `/api/v2/me`(서버가 헤더가 없으면 첫 활성 회사로 고른다, src/app/api/v2/me/route.ts:24-35), `/api/v2/files/upload/`(토큰 범위와 헤더가 다르면 403, src/app/api/v2/files/upload/[token]/route.ts:29-32).
- 로그인 직후 경합: 화면은 appUser 가 생긴 뒤에 요청하고, §3 은 setState(:63) 바로 위에서 값을 넣으므로 순서가 보장된다 — 따로 대기 장치를 만들지 않는다.
- 회사 전환: useAuthState.ts:122-126 selectCompany → applySession(session, companyId). 전환 중에 예전 회사 값이 남으면 그 사이 요청이 예전 회사로 간다.
- 직접 `fetch` 로 v2 를 부르는 42개 파일은 PGR97A~D 가 v2AuthFetch 로 바꾸므로 이 계약이 같이 고친다. 토큰을 손으로 붙여 전역 fetch 를 쓰는 나머지 파일(예 src/components/dashboard/ai-search/useAiSearchSubmit.ts:56-65)은 다음 계약에서 다룬다.

## 할 일

### §0 실패하는 시험 먼저

- src/lib/v2/requestCompany.test.ts(새 파일)
  - C1 저장 전: `resolveCompanyHeader('/api/v2/r/x', 'CO_A')` → `'CO_A'`, `resolveCompanyHeader('/api/v2/r/x', null)` → `null`.
  - C2 `setRequestCompany({ id: U, code: 'CO_A' })` 후(U 는 임의 uuid 문자열): 값 null → U, 값 '' → U, 값 'CO_A' → U, 값 U → U, 값 다른 uuid V → V(다른 회사 명시 선택은 그대로 — 서버가 소속을 확인한다), 값 'OTHER_CODE' → 'OTHER_CODE'.
  - C3 경로가 '/api/v2/portal/orders', '/api/v2/onboarding/bootstrap', '/api/v2/invites/abc/accept', '/api/v2/me', '/api/v2/me?x=1', '/api/v2/me/flags', '/api/v2/files/upload/tok' 이면 저장 후에도 값 그대로(null 이면 null). '/api/v2/members' 는 제외 대상이 아니다(U 로 바뀐다).
  - C4 경로가 '/api/v2/' 로 시작하지 않으면(예 '/api/legacy/x') 값 그대로.
  - C5 `setRequestCompany(null)` 뒤에는 C1 과 같다. 각 시험 afterEach 에서 `setRequestCompany(null)`.
- 아래 세 시험 파일(apiClient.test.ts·authFetch.test.ts·client.test.ts)은 afterEach 에 `setRequestCompany(null)` 을 넣는다(모듈 값이 다른 시험으로 새지 않게).
- src/lib/apiClient.test.ts 에 A1: 저장 후 `apiFetch('/api/v2/r/x', { headers: { 'x-company-id': 'CO_A' } })` → fetch 에 넘어간 headers 의 x-company-id 가 U(키 이름은 소문자 'x-company-id' 하나만 남는다). A2: 헤더 없이 부르면 U 가 붙는다. A3: '/api/legacy/x' 는 헤더를 추가하지 않는다.
- src/lib/v2/authFetch.test.ts 에 A9: 저장 후 `v2AuthFetch('/api/v2/x', { headers: { 'x-company-id': 'CO_A' } })` → 넘어간 headers(일반 객체 유지)의 x-company-id 가 U. A10: 세션 있음 + init 없이 부르면 headers 에 Authorization 과 x-company-id U 가 함께 붙는다. A11: 저장 후 세션 없음이면 회사 헤더를 붙이지 않고 받은 인자를 그대로 넘긴다(init 없으면 인자 하나). 기존 A1~A8 은 저장 전 상태라 그대로 통과해야 한다.
- src/lib/v2/client.test.ts 에 V1: 저장 후 `v2Fetch('/api/v2/x', {})`(companyId 없음) → 보낸 헤더 x-company-id 가 U. V2: `companyId: 'CO_A'` → U. 기존 :21 의 'company-a' 단언은 저장 전이라 그대로.
- §1 전에 새 시험이 실패하는 것을 확인하고 보고서에 적는다.

### §1 src/lib/v2/requestCompany.ts(새 파일)

```ts
let current: { id: string; code: string | null } | null = null;

/** 로그인 상태 훅만 부른다. 화면 코드는 부르지 마라. */
export function setRequestCompany(next: { id: string; code: string | null } | null): void {
  current = next;
}

/** /api/v2/ 요청(포털 제외)의 회사 헤더를 현재 회사 UUID 로 맞춘다. 서버가 소속을 다시 확인한다. */
const EXCLUDED = ['/api/v2/portal/', '/api/v2/onboarding/', '/api/v2/invites/', '/api/v2/files/upload/'];

function excluded(url: string): boolean {
  const path = url.split('?')[0];
  return path === '/api/v2/me' || path.startsWith('/api/v2/me/') || EXCLUDED.some((prefix) => path.startsWith(prefix));
}

export function resolveCompanyHeader(url: string, value: string | null): string | null {
  if (!current || !url.startsWith('/api/v2/') || excluded(url)) return value;
  if (value === null || value === '' || value === current.code) return current.id;
  return value;
}
```

### §2 공통 요청 함수 세 곳

- apiClient.ts: headers 레코드를 다 만든 뒤(`delete headers['Authorization']` 줄 바로 위) — 키를 대소문자 무시로 찾아 x-company-id 값을 꺼내 지우고, `const company = resolveCompanyHeader(parsed.pathname, 그 값 ?? null); if (company) headers['x-company-id'] = company;`. parsed 는 :13 의 URL 객체.
- authFetch.ts: 헤더 모양(Headers / 배열 / 일반 객체)을 유지한 채 x-company-id 를 같은 규칙으로 맞추는 내부 함수 `withCompany(input, headers)` 를 추가하고, v2AuthFetch 의 '이미 Authorization 있음' 경로와 '토큰 붙임' 경로가 이 결과를 쓴다. 토큰이 없는 경로(:24)는 지금처럼 받은 인자를 그대로 넘긴다(회사 헤더를 붙이지 않는다). 값이 바뀌지 않으면(결과가 원래 값과 같으면) 원래 init 객체를 그대로 넘긴다(A2·A3·A5·A8 이 `toBe` 로 본다).
- client.ts:66: `const company = resolveCompanyHeader(path, companyId ?? headers.get('x-company-id')); if (company) headers.set('x-company-id', company);` 로 바꾼다. path 는 v2Fetch 의 첫 인자 이름을 그대로 쓴다.

### §3 로그인 상태 훅 — useAuthState.ts

- :31 `sessionRef.current = session;` 다음 줄에 `if (companyId) setRequestCompany(null);` (회사 전환 중에는 예전 회사 값을 쓰지 않는다 — 전환이 끝나는 :63 에서 새 값이 들어간다).
- :33-39 세션 없음 분기의 `invalidateV2Scope();` 다음 줄에 `setRequestCompany(null);`.
- :63 setState 바로 위에 `setRequestCompany(me.profile ? { id: me.profile.company.id, code: me.profile.company.code } : null);`.
- :66 catch 블록 첫 줄에 `setRequestCompany(null);`.

### §4 보고서·커밋

REPORT_PGR100-COMPANYHDR.md 에 §0 실패 출력, verify 결과. 한 커밋 `git commit -m "PGR100-COMPANYHDR: v2 요청 회사 헤더를 현재 회사 UUID 로"`.

## 금지

- 서버(src/server/**, src/app/api/**)를 고치지 마라 — 서버가 회사 코드를 받게 바꾸지 마라(src/app/api/v2/me/route.ts:25).
- 화면·훅 호출부 184개 파일을 고치지 마라(src/contexts/auth/fromMeProfile.ts:17).
- appUser.company_code 의 값이나 뜻을 바꾸지 마라(src/contexts/auth/fromMeProfile.ts:17).
- 다른 uuid 를 명시한 요청을 현재 회사로 덮어쓰지 마라(§1 C2).
- 제외 경로(포털·온보딩·초대·/me·파일 업로드)에 회사 헤더를 붙이거나 바꾸지 마라(src/server/portal/w4/auth.ts:1).
- 세션(토큰)이 없는 요청에 회사 헤더를 붙이지 마라(src/lib/v2/authFetch.ts:24).
- 기존 시험 단언을 지우거나 느슨하게 바꾸지 마라. 백그라운드 실행·push·배포 금지(PLAN.md:1).
