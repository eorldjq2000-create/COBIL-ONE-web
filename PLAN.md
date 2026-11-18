---
intent: "PGR101-MANUALAUTH: 5개 파일이 v2 를 전역 fetch 로 부르며 토큰·회사 헤더를 손으로 만든다. 그래서 PGR100 의 회사 UUID 변환을 못 받고, 두 곳은 'COMP_01'·'COMP-A' 같은 가짜 회사 값과 localStorage 토큰을 대체값으로 보낸다. 손으로 만든 토큰 코드를 지우고 v2AuthFetch 하나로 보낸다"
risk: medium
base: "b5fe1d5e"
owns:
  - src/components/dashboard/ai-search/useAiSearchSubmit.ts
  - src/components/finance/yearClose/useYearClose.ts
  - src/hooks/finance/useFinancialStatements.ts
  - src/hooks/useVisionFeedback.ts
  - src/components/settings/tabs/DataExportCard.tsx
  - src/hooks/__tests__/useVisionFeedback.auth.test.ts
  - REPORT_PGR101-MANUALAUTH.md
owns_source: "클로드 조사(Sonnet 수동 토큰 fetch 전수 조사 + 클로드 파일:줄 재확인, rebuild/pgr35-all). 포털 경로(src/app/[lang]/portal/page.tsx, src/components/portal/PortalContext.tsx, src/lib/portal/client/portalApi.ts)는 손님 인증이라 제외, 오프라인 동기화(src/hooks/offline-sync/flushHelpers.ts:111-131)는 이미 UUID 검사를 해서 제외."
tests_checked:
  - "src/hooks/__tests__/fu1LedgerJournal.test.ts(:155 useYearClose, :45 이 x-company-id 'test-company' 를 요구 — 인증 제공자 없음이라 v2AuthFetch 는 받은 init 을 그대로 넘긴다), src/components/dashboard/__tests__/aiSearchTab.ui.test.tsx(:15-17 headers 를 일반 객체로 읽음, appUser.company_code 'COMP_01' 을 줌), src/components/settings/__tests__/workspace_settings.ui.test.tsx(:61 인증 제공자 있음, :78 x-company-id 'COMP_01' 요구, :126 /api/v2/exports), src/app/[lang]/production/qc/__tests__/qc.ui.test.tsx·qcCriteria.ui.test.tsx(:17 useVisionFeedback 을 통째로 가짜로 바꿈). useFinancialStatements 를 import 하는 시험은 grep 0건. 전부 verify 에 넣어 기존 단언 수정 없이 통과해야 한다"
verify: npx tsc --noEmit -p . && npx vitest run src/hooks/__tests__/fu1LedgerJournal.test.ts src/hooks/__tests__/useVisionFeedback.auth.test.ts && npx vitest run -c vitest.ui.config.mts src/components/dashboard src/components/settings src/app/[lang]/production/qc && node scripts/harness/line-guard.mjs && node scripts/harness/direct-fetch-ratchet.mjs && node scripts/harness/client-secret-guard.mjs && node scripts/harness/view-inline-guard.mjs && node scripts/harness/modal-portal-guard.mjs && npm run lint
attempt: 1
open:
  - none
---

# PGR101-MANUALAUTH — 손으로 만든 v2 인증 헤더를 공통 함수로

## 확정 사실

- 공통 함수 `v2AuthFetch(input, init?)`(src/lib/v2/authFetch.ts:21-26): Authorization 이 이미 있으면 그대로 보내고, 없으면 Supabase 접근 토큰을 Bearer 로 붙이고, 세션이 없으면 받은 인자를 그대로 넘긴다. 일반 객체 headers 는 일반 객체로 둔다.
- PGR100(별도 계약)이 v2AuthFetch 안에서 x-company-id 의 회사 코드·빈 값을 현재 회사 UUID 로 바꾼다. 전역 fetch 는 그 변환을 못 받는다.
- 현재 코드:
  - useAiSearchSubmit.ts:52 `companyId = options.appUser?.company_code || 'COMP_01'`, :56 `getAccessToken()`, :62 Authorization 수동, :65 `fetch('/api/v2/ai/execute'`.
  - useYearClose.ts:43-46 과 :69-76 이 `u?.getIdToken()` 로 토큰을 꺼내 Authorization·x-company-id 를 수동으로 넣고, :49·:80 에서 `fetch('/api/v2/finance/periods'`.
  - useFinancialStatements.ts:40-44 가 `currentUser?.getIdToken()` 로 수동, :47-49 에서 fetch 3번.
  - useVisionFeedback.ts:28-40 토큰이 없으면 localStorage `cobil_auth_token`, 회사가 없으면 localStorage `cobil_company_code` 다음 `"COMP-A"`, :44 `fetch("/api/v2/r/ai-feedbacks"`, :48 토큰이 없으면 `Bearer ` 빈 값을 보낸다.
  - DataExportCard.tsx:19-26 `getAccessToken()` 수동, :28 `fetch(\`/api/v2/exports...`.
- `getIdToken` 은 src/contexts/auth/compatibleUser.ts:12-19 의 대체 함수라 Supabase 토큰을 준다(토큰 자체는 유효). 문제는 공통 경로를 안 탄다는 것이다.

## 할 일

### §0 실패하는 시험 먼저 — src/hooks/__tests__/useVisionFeedback.auth.test.ts(새 파일)

맨 위 `// @vitest-environment jsdom`. `vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ appUser: currentAppUser }) }))`, `vi.mock('sonner', () => ({ toast: { info: vi.fn(), success: vi.fn(), error: vi.fn() } }))`. `fetchMock = vi.fn(async () => new Response(JSON.stringify({ id: 'f1' }), { status: 201 }))` 를 `globalThis.fetch` 에 넣고, afterEach 에서 원래 fetch·restoreAuth 를 되돌리고 `localStorage.clear()`. 입력 `data = { inspect_id: 'i1', item_id: 'it1', ai_prediction: 'OK', human_correction: 'NG' }`. `renderHook(() => useVisionFeedback())` 후 `await act(() => result.current.handleSendFeedback(data))`.
- VF1 세션 있음: `restoreAuth = setAuthProviderForTest(fakeAuth('tok-vf').provider)`(src/lib/v2/auth.ts:16, src/lib/v2/__tests__/fixtures.ts:4), currentAppUser `{ uid: 'u1', company_code: 'CO_X' }` → 첫 호출 URL '/api/v2/r/ai-feedbacks', `new Headers(init.headers).get('Authorization') === 'Bearer tok-vf'`, x-company-id `'CO_X'`.
- VF2 세션 없음: `fakeAuth(null)`, `localStorage.setItem('cobil_auth_token', 'tok-ls')`, `localStorage.setItem('cobil_company_code', 'CO_LS')`, currentAppUser `{ uid: 'u1' }` → Authorization 이 `null`(localStorage 토큰도, 'Bearer ' 빈 값도 아님), x-company-id 가 `null`('CO_LS'·'COMP-A' 아님).
- §1 전에 두 시험이 실패하는 것을 확인하고 보고서에 적는다.

### §1 파일별 바꾸기

모든 파일: import 끝에 `import { v2AuthFetch } from '@/lib/v2/authFetch';`. 아래에 적은 fetch 만 `v2AuthFetch(` 로 바꾸고, 인자·본문·메서드·응답 처리는 그대로 둔다.

1. useAiSearchSubmit.ts
   - :52 를 `const companyCode = options.appUser?.company_code` 로 바꾼다('COMP_01' 대체값 삭제).
   - :56 의 token 줄과 :62 의 Authorization 줄을 지운다.
   - :57-61 headers 는 일반 객체로 `'Content-Type'`·`'Idempotency-Key'` 만 두고, 바로 아래 `if (companyCode) headers['x-company-id'] = companyCode`.
   - :65 `fetch(` → `v2AuthFetch(`. 파일에서 `getAccessToken` 을 더 안 쓰면 그 import 를 지운다.
2. useYearClose.ts — :43 과 :69 의 `const token = await u?.getIdToken();` 줄, :45 와 :75 의 `if (token) headers['Authorization'] = ...` 줄을 지운다. x-company-id 줄(:46·:76)은 그대로. :49·:80 `fetch(` → `v2AuthFetch(`. `u` 를 더 안 쓰면 구조분해에서 뺀다(lint).
3. useFinancialStatements.ts — :41 token 줄과 :43 Authorization 줄을 지운다. :47-49 의 `fetch(` 3개 → `v2AuthFetch(`. `currentUser` 를 더 안 쓰면 useAuth 구조분해와 useCallback 의존성 배열에서 뺀다.
4. useVisionFeedback.ts
   - :28-34 를 지운다(getAccessSession·localStorage 토큰). `getAccessSession` import 도 지운다.
   - :35-40 을 `const companyCode = appUser?.company_code;` 로 바꾼다.
   - :44-51 을 `v2AuthFetch("/api/v2/r/ai-feedbacks", { method: "POST", headers: { "Content-Type": "application/json", ...(companyCode ? { "x-company-id": companyCode } : {}), "Idempotency-Key": crypto.randomUUID() }, body: ...그대로 })` 로 바꾼다(Authorization 줄 삭제).
5. DataExportCard.tsx — :19 token 줄과 :21-23 Authorization 블록을 지우고, :28 `fetch(` → `v2AuthFetch(`. `getAccessToken` import 를 지운다.

바꾼 뒤 이 5개 파일에서 `grep -nE "getIdToken|getAccessToken|getAccessSession|localStorage|Authorization|COMP_01|COMP-A"` 가 0줄. 보고서에 그 출력을 적는다.

### §2 보고서·커밋

REPORT_PGR101-MANUALAUTH.md 에 §0 실패 출력, §1 grep 결과, verify 각 명령 결과(포그라운드). 바뀐 파일 전부와 보고서를 한 커밋으로 `git commit -m "PGR101-MANUALAUTH: 손으로 만든 v2 인증 헤더를 v2AuthFetch 로"`.

## 금지

- 포털 파일(src/app/[lang]/portal/page.tsx, src/components/portal/PortalContext.tsx, src/lib/portal/client/portalApi.ts)과 src/hooks/offline-sync/flushHelpers.ts 를 고치지 마라(src/hooks/offline-sync/flushHelpers.ts:124).
- src/lib/v2/** 를 고치지 마라(src/lib/v2/authFetch.ts:21).
- 가짜 회사 값('COMP_01'·'COMP-A')이나 localStorage 토큰 대체를 다른 형태로 다시 넣지 마라(src/hooks/useVisionFeedback.ts:28).
- 요청 본문(purpose·model·prompt·rating·comment 등)을 바꾸지 마라 — 이 계약은 헤더만 다룬다(src/components/dashboard/ai-search/useAiSearchSubmit.ts:67).
- 기존 시험의 단언을 지우거나 느슨하게 바꾸지 마라. 새 시험 파일 추가만 허용한다(src/hooks/__tests__/fu1LedgerJournal.test.ts:45).
- 백그라운드 실행·push·배포 금지(PLAN.md:1).
