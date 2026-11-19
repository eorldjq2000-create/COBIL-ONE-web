---
intent: "PGR109-COMPANYHDR2: PGR100 회사 헤더 보정의 남은 구멍 3개를 막는다 — ① 겹친 /me 재조회 중 늦게 실패한 옛 요청이 새 회사 값을 지운다 ② 다른 사용자로 로그인할 때 이전 사용자의 회사 값이 /me 응답 전까지 남는다 ③ 제외 목록이 접두어라 회사 헤더가 꼭 필요한 라우트 6개가 보정에서 빠진다"
risk: medium
base: 5e5aea82
bundle: "작업목록 15번 4개 항목(세대 확인·다른 사용자 비우기·정확한 경로·시험)을 한 계약으로 묶음"
owns:
  - src/contexts/auth/useAuthState.ts
  - src/lib/v2/requestCompany.ts
  - src/lib/v2/requestCompany.test.ts
  - src/components/auth/__tests__/AuthProvider.ui.test.tsx
  - REPORT_PGR109-COMPANYHDR2.md
owns_source: "클로드 조사(11-20 00:0x, base 5e5aea82, PGR100 a830429e 이후 변경 없음). useAuthState.ts 133줄 원문, requestCompany.ts 원문, 제외 접두어 아래 라우트 24개 전수: defineRoute(회사 헤더 필수, src/server/http/defineRoute.ts:36-37 가 없으면 400)를 쓰는 것은 portal/invites, portal/invites/[id]/revoke, portal/settings, invites, invites/[id]/revoke 5개. me/flags 는 x-company-id 를 UUID 로만 받는다(src/app/api/v2/me/flags/route.ts:15-17). 나머지(portal 의 definePortalRoute 라우트, invites/accept, portal/invites/accept, onboarding/*, files/upload/[token], me, me/session)는 제외 유지."
tests_checked:
  - "requestCompany 를 import 하는 시험: src/lib/v2/requestCompany.test.ts, src/lib/v2/client.test.ts, src/lib/v2/authFetch.test.ts, src/lib/apiClient.test.ts. useAuthState 를 거치는 시험: src/components/auth/__tests__/AuthProvider.ui.test.tsx, src/components/layout/__tests__/AppRootShellMfaI18n.ui.test.tsx. me/flags 호출 화면 시험 src/components/common/__tests__/moduleAccessNotice.ui.test.tsx 는 회사 헤더를 단언하지 않는다. 전부 verify 에 넣는다"
verify: npx vitest run src/lib/v2/requestCompany.test.ts src/lib/v2/client.test.ts src/lib/v2/authFetch.test.ts src/lib/apiClient.test.ts src/contexts && npx vitest run -c vitest.ui.config.mts src/components/auth/__tests__/AuthProvider.ui.test.tsx src/components/layout/__tests__/AppRootShellMfaI18n.ui.test.tsx src/components/common/__tests__/moduleAccessNotice.ui.test.tsx src/contexts && npx tsc --noEmit -p . && node scripts/harness/line-guard.mjs && node scripts/harness/test-collection-guard.mjs && node scripts/harness/modal-portal-guard.mjs && node scripts/harness/view-inline-guard.mjs && npm run lint
attempt: 1
open:
  - none
---

# PGR109-COMPANYHDR2 — 회사 헤더 보정 마무리

## 확정 사실

- `src/contexts/auth/useAuthState.ts:30-76` `applySession(session, companyId?, preserve=false)`: :31 `const version = ++generation.current;`, :34 `if (companyId) setRequestCompany(null);`, :65 성공 시 `setRequestCompany(me.profile ? {...} : null)`(:59 `active()` 확인 뒤), :70-71 `catch { setRequestCompany(null);` — 여기에는 세대 확인이 없다. 옛 요청이 새 요청보다 늦게 실패하면 새 요청이 넣은 회사 값을 지운다.
- 같은 파일 :88-99 onAuthStateChange: 같은 사용자면 `preserve=true`, 다른 사용자면 `preserve=false` 로 :99 `applySession(session, undefined, preserve)`. preserve=false 인데 companyId 가 없으면 :34 가 값을 비우지 않아, 다른 사용자의 /me 응답이 올 때까지 이전 사용자의 회사 UUID 가 헤더에 붙는다.
- `src/lib/v2/requestCompany.ts:9-14` 제외 규칙은 `/api/v2/me`, `/api/v2/me/` 접두어, `EXCLUDED` 접두어 4개(portal/, onboarding/, invites/, files/upload/). 그래서 회사 헤더가 꼭 필요한 아래 6개가 보정에서 빠진다:
  - `/api/v2/portal/invites` (src/app/api/v2/portal/invites/route.ts, defineRoute GET·POST)
  - `/api/v2/portal/invites/<id>/revoke` (portal/invites/[id]/revoke/route.ts, defineRoute)
  - `/api/v2/portal/settings` (portal/settings/route.ts, defineRoute PUT)
  - `/api/v2/invites` (invites/route.ts, defineRoute POST)
  - `/api/v2/invites/<id>/revoke` (invites/[id]/revoke/route.ts, defineRoute)
  - `/api/v2/me/flags` (me/flags/route.ts:15-17, x-company-id 를 UUID 로만 받는다; 부르는 곳 src/contexts/FeatureFlagContext.tsx:88)
- 제외를 유지할 것: `/api/v2/me`, `/api/v2/me/session`, `/api/v2/invites/accept`, `/api/v2/portal/invites/accept`, 그 밖의 `/api/v2/portal/*`(definePortalRoute), `/api/v2/onboarding/*`, `/api/v2/files/upload/*`.

## 할 일

### §1 실패하는 시험부터 (구현 전에 써서 실패를 확인하고 보고서에 적는다)

`src/components/auth/__tests__/AuthProvider.ui.test.tsx` 의 describe('PGR14 Supabase AuthProvider') 안, 마지막 it 뒤에 시험 3개를 더한다. 파일 맨 위 import 들 아래에 `import { resolveCompanyHeader } from '@/lib/v2/requestCompany';` 한 줄을 넣는다(모의하지 않은 실제 모듈).

- H1 `'다른 사용자로 로그인하면 /me 응답 전에 이전 회사 헤더를 비운다'`: render → `await waitFor(() => expect(resolveCompanyHeader('/api/v2/r/x', null)).toBe(companyId))` → fetch 를 `/api/v2/me` 이면 끝나지 않는 Promise 로 바꾼다 → `act(() => mocks.authChange!('SIGNED_IN', { ...session, access_token: 'other-session', user: { ...session.user, id: 'a2000000-0000-4000-a000-000000000002' } } as unknown as Session))` → `/api/v2/me` 호출이 한 번 더 일어날 때까지 waitFor → `expect(resolveCompanyHeader('/api/v2/r/x', null)).toBeNull()`.
- H2 `'로그아웃하면 회사 헤더를 비운다'`: render → 위와 같이 companyId 가 들어올 때까지 waitFor → `act(() => mocks.authChange!('SIGNED_OUT', null))` → `await waitFor(() => expect(resolveCompanyHeader('/api/v2/r/x', null)).toBeNull())`.
- H3 `'늦게 실패한 옛 /me 재조회는 새 회사 헤더를 지우지 않는다'`: render → companyId 가 들어올 때까지 waitFor → fetch 를 바꿔 다음 `/api/v2/me` 첫 호출은 수동으로 거절할 Promise(신호를 무시), 두 번째 호출은 `Response.json(profile)` → `act(() => mocks.authChange!('TOKEN_REFRESHED', { ...session, access_token: 'refresh-1' }))` → 첫 호출이 일어날 때까지 waitFor → `act(() => mocks.authChange!('TOKEN_REFRESHED', { ...session, access_token: 'refresh-2' }))` → 두 번째 호출이 끝나 값이 companyId 일 때까지 waitFor → `await act(async () => { rejectFirst(new Error('late')); })` → `expect(resolveCompanyHeader('/api/v2/r/x', null)).toBe(companyId)`.
- 이 파일의 기존 시험·단언은 한 글자도 바꾸지 않는다. afterEach 는 그대로 둔다(H1~H3 은 시작 직후 companyId 가 들어올 때까지 기다리므로 앞 시험 값에 영향받지 않는다).

`src/lib/v2/requestCompany.test.ts` 에 `it('C6: 회사 헤더가 필요한 라우트는 제외하지 않는다', ...)` 를 C5 뒤에 더한다: setRequestCompany({ id: U, code: 'CO_A' }) 후 `['/api/v2/portal/invites', '/api/v2/portal/invites?party_id=p1', '/api/v2/portal/invites/abc/revoke', '/api/v2/portal/settings', '/api/v2/invites', '/api/v2/invites/abc/revoke', '/api/v2/me/flags']` 각각 `resolveCompanyHeader(path, null)` 이 U, `resolveCompanyHeader(path, 'CO_A')` 가 U. 그리고 `['/api/v2/invites/accept', '/api/v2/portal/invites/accept', '/api/v2/portal/orders', '/api/v2/me', '/api/v2/me/session', '/api/v2/onboarding/company', '/api/v2/files/upload/tok']` 각각 `resolveCompanyHeader(path, 'CO_A')` 가 'CO_A', `(path, null)` 이 null.
- C3 의 `excluded` 배열에서 `'/api/v2/me/flags',` 한 줄만 뺀다(그 경로는 C6 의 포함 목록으로 옮겼다 — 동작 명세가 바뀐 것이다. 보고서 "명세 변경" 절에 적는다). C3 의 나머지 6개 경로와 단언은 그대로 둔다.

### §2 구현

- `src/contexts/auth/useAuthState.ts:34` `if (companyId) setRequestCompany(null);` → `if (companyId || !preserve) setRequestCompany(null);`
- `src/contexts/auth/useAuthState.ts:71` catch 안의 `setRequestCompany(null);` → `if (generation.current === version) setRequestCompany(null);`
- `src/lib/v2/requestCompany.ts`: `EXCLUDED` 선언 바로 아래에 회사 헤더 필수 라우트 정규식 표를 더하고, `excluded()` 첫 줄(path 계산) 다음에 그 표에 맞으면 `return false;` 한다:

```
/** 접두어 제외 아래에 있지만 defineRoute(회사 헤더 필수)·me/flags 라서 보정해야 하는 정확한 경로 */
const COMPANY_SCOPED = [
  /^\/api\/v2\/portal\/invites$/, /^\/api\/v2\/portal\/invites\/[^/]+\/revoke$/, /^\/api\/v2\/portal\/settings$/,
  /^\/api\/v2\/invites$/, /^\/api\/v2\/invites\/[^/]+\/revoke$/, /^\/api\/v2\/me\/flags$/,
];
```
```
  if (COMPANY_SCOPED.some((pattern) => pattern.test(path))) return false;
```

### §3 확인·보고·커밋

- verify 를 포그라운드로 돌려 종료 코드를 적는다.
- `REPORT_PGR109-COMPANYHDR2.md`: §1 시험이 구현 전에 실패한 출력(H1·H3·C6), 바꾼 줄, "명세 변경" 절(me/flags 를 C3 제외 목록에서 C6 포함 목록으로 옮긴 이유: me/flags/route.ts:15-17 이 UUID 만 받는다), verify 결과.
- `git add src/contexts/auth/useAuthState.ts src/lib/v2/requestCompany.ts src/lib/v2/requestCompany.test.ts src/components/auth/__tests__/AuthProvider.ui.test.tsx REPORT_PGR109-COMPANYHDR2.md` 후 아래 커밋 한 번.

git commit -m "PGR109-COMPANYHDR2: 회사 헤더 겹친 재조회 세대 확인·다른 사용자 로그인 때 비우기·회사 헤더 필수 라우트 6개 정확한 경로로"

## 허용

- owns 의 5개 파일만 §1~§3 대로 고친다. C3 에서는 `'/api/v2/me/flags',` 한 줄만 뺄 수 있다.

## 금지

- 기존 시험 이름·단언 삭제·완화 금지(C3 의 me/flags 한 줄 이동만 예외). skip·todo 금지.
- `src/lib/v2/requestCompany.ts:9` 의 EXCLUDED 접두어 4개 자체를 지우거나 바꾸지 마라(정확한 경로 표를 더하는 방식만).
- `src/contexts/auth/useAuthState.ts:59` `active()` 확인, :65 성공 처리, :37 세션 없음 처리 변경 금지.
- `src/server/http/defineRoute.ts:36-37` 등 서버 코드 수정 금지. owns 밖 파일 수정 금지(src/data/landing/slotManifest.generated.ts:1 포함).
- push·병합·리베이스 금지.
