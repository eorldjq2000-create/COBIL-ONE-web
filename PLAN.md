---
intent: "PGR97D-AUTH-ETC: BI·EHS·AS·고객지원·공지·대시보드·문서 머리글 11개 파일이 v2 를 전역 fetch 로 부르며 Authorization 헤더를 안 붙여 v2 서버가 401 을 준다. 표에 적은 28줄의 fetch 를 PGR96 공통 함수 v2AuthFetch 로 바꾼다"
risk: medium
base: "b5fe1d5e"
owns:
  - src/app/[lang]/analytics/bi/components/BiContent.tsx
  - src/app/[lang]/ehs/page.tsx
  - src/app/[lang]/service/page.tsx
  - src/app/[lang]/support/components/SupportContent.tsx
  - src/app/[lang]/system-notices/components/SystemNoticesContent.tsx
  - src/components/dashboard/AiSearchTab.tsx
  - src/components/dashboard/custom/useCustomDashboardData.ts
  - src/components/dashboard/LocalAiResultView.tsx
  - src/components/dashboard/LocalAiToggle.tsx
  - src/components/documents/DocumentCompanyHeader.tsx
  - src/components/service/ServiceIntakeModal.tsx
  - src/app/[lang]/service/__tests__/service_tickets.ui.test.tsx
  - REPORT_PGR97D-AUTH-ETC.md
owns_source: "클로드 grep 재확인(rebuild/pgr35-all). 바꾸는 줄은 아래 표의 28줄뿐이고 모두 전역 fetch 로 /api/v2 를 부르는 줄이다. 새 시험 케이스는 이미 세션을 흉내 내는 service_tickets.ui.test.tsx(:24) 하나에 넣는다. 공통 함수 src/lib/v2/authFetch.ts 는 읽기만 한다."
tests_checked:
  - "이 11개 파일을 import 하는 시험: src/app/[lang]/analytics/bi/__tests__/bi.ui.test.tsx, src/app/[lang]/ehs/__tests__/ehs_dashboard.ui.test.tsx, src/app/[lang]/support/__tests__/support_tickets.ui.test.tsx, src/app/[lang]/service/__tests__/service_tickets.ui.test.tsx, src/components/dashboard/__tests__/aiSearchTab.ui.test.tsx(:15-17 가 headers 를 일반 객체로 읽음), src/components/dashboard/custom/useCustomDashboardData.nofake.test.ts, src/app/api/custom-dashboard.test.ts, src/app/[lang]/orders/shipments/components/shipmentScan.logic.test.ts(:168 이 `toHaveBeenCalledWith('/api/v2/me')` 로 인자 하나를 기대 — v2AuthFetch 는 세션·init 이 없으면 인자 하나로 넘긴다). 전부 verify 에 넣어 기존 단언 수정 없이 통과해야 한다"
verify: npx tsc --noEmit -p . && npx vitest run src/components/dashboard/custom src/app/api/custom-dashboard.test.ts src/app/[lang]/orders/shipments/components/shipmentScan.logic.test.ts && npx vitest run -c vitest.ui.config.mts src/app/[lang]/analytics src/app/[lang]/ehs src/app/[lang]/support src/app/[lang]/service src/components/dashboard && node scripts/harness/line-guard.mjs && node scripts/harness/direct-fetch-ratchet.mjs && node scripts/harness/view-inline-guard.mjs && node scripts/harness/modal-portal-guard.mjs && npm run lint
attempt: 1
open:
  - none
---

# PGR97D-AUTH-ETC — 나머지 화면 v2 호출에 인증 붙이기

## 확정 사실

- v2 서버는 Authorization Bearer 헤더가 없으면 401(src/server/http/defineRoute.ts:24-26). 미들웨어는 /api 를 건너뛴다(src/proxy.ts:173). 아래 28줄은 헤더 없이 보낸다.
- 공통 함수 `v2AuthFetch(input: string, init?: RequestInit): Promise<Response>`(src/lib/v2/authFetch.ts, PGR96)는 Supabase 접근 토큰을 붙이고 Response 를 그대로 돌려준다. 세션이 없으면 받은 인자를 그대로(init 이 없으면 인자 하나로) 넘긴다. 일반 객체 headers 는 일반 객체로 둔다.
- 시험 도우미 `fakeAuth(token)`(src/lib/v2/__tests__/fixtures.ts:4) 의 `.provider` 를 `setAuthProviderForTest`(src/lib/v2/auth.ts:16) 에 넘기면 그 토큰의 세션이 생기고 되돌림 함수를 돌려준다. service_tickets.ui.test.tsx:24 가 이미 beforeEach 에서 이렇게 한다.

## 바꿀 줄 (28줄, 이 줄의 `fetch(` 만 `v2AuthFetch(` 로)

| 파일 | 줄 |
|---|---|
| src/app/[lang]/analytics/bi/components/BiContent.tsx | :29, :30, :72 |
| src/app/[lang]/ehs/page.tsx | :53, :54, :55, :56, :124, :130, :136, :141, :146 |
| src/app/[lang]/service/page.tsx | :52, :78, :98, :106 |
| src/app/[lang]/support/components/SupportContent.tsx | :34, :80, :116 |
| src/app/[lang]/system-notices/components/SystemNoticesContent.tsx | :35 |
| src/components/dashboard/AiSearchTab.tsx | :48 |
| src/components/dashboard/custom/useCustomDashboardData.ts | :72, :85, :135 |
| src/components/dashboard/LocalAiResultView.tsx | :40 |
| src/components/dashboard/LocalAiToggle.tsx | :37 |
| src/components/documents/DocumentCompanyHeader.tsx | :19 |
| src/components/service/ServiceIntakeModal.tsx | :44 |

ehs/page.tsx:124·:130·:136 의 `url` 은 바로 위 줄에서 `/api/v2/r/ehs-…` 로만 정해진다(:123, :129, :135). service/page.tsx:98 은 postFallback 의 v2Url 호출이다. 같은 파일의 옛 경로 fetch 는 바꾸지 않는다: service/page.tsx:66·:100·:110.

## 할 일

### §0 실패하는 시험 먼저 — src/app/[lang]/service/__tests__/service_tickets.ui.test.tsx

:37 시험('renders service tickets from /api/v2/r/service-tickets with x-company-id header')을 복사해 바로 아래에 'v2 AS 목록 호출에만 Supabase Bearer 를 붙인다' 를 만든다.
- 시험 시작에서 `restoreAuth(); restoreAuth = setAuthProviderForTest(fakeAuth('tok-svc').provider);` (afterEach 가 restoreAuth 를 부르므로 따로 되돌리지 않는다).
- fetchMock 구현과 render 는 :38-56 그대로.
- 단언: `/api/v2/r/service-tickets` 로 간 첫 호출의 `new Headers(init.headers).get('Authorization')` 가 `'Bearer tok-svc'`. `/api/service/tickets/stats` 로 간 호출이 있으면 그 호출의 Authorization 은 `null`.
- §1 전에 이 시험이 실패하는 것을 확인하고 보고서에 적는다.

### §1 표의 줄 교체

- 표의 각 줄에서 `fetch(` 를 `v2AuthFetch(` 로만 바꾼다. 인자·헤더·본문·await·then·catch 체인은 그대로(BiContent.tsx:30 의 `.catch(() => null)`, ehs/page.tsx:53-56 의 `.then(...).catch(...)` 유지).
- 각 파일 import 끝에 `import { v2AuthFetch } from '@/lib/v2/authFetch';` 한 줄을 넣는다.
- 파일마다 `v2AuthFetch(` 개수가 표의 줄 수와 같아야 한다. 보고서에 파일별 개수를 적는다.

### §2 보고서·커밋

REPORT_PGR97D-AUTH-ETC.md 에 §0 실패 출력 요약, 파일별 개수, verify 각 명령 결과. 바뀐 파일 전부와 보고서를 한 커밋으로 `git commit -m "PGR97D-AUTH-ETC: BI·EHS·AS·지원·대시보드 v2 호출 Supabase 인증"`.

## 금지

- 표에 없는 줄, 특히 옛 경로 fetch(service/page.tsx:66·:100·:110)를 바꾸지 마라(src/app/[lang]/service/page.tsx:100).
- 호출부에서 토큰을 직접 꺼내 헤더를 손으로 만들지 마라 — v2AuthFetch 하나로만(src/lib/v2/authFetch.ts:1).
- headers 를 Headers 인스턴스로 바꾸는 등 헤더 조립 방식을 바꾸지 마라 — 시험이 일반 객체로 읽는다(src/components/dashboard/__tests__/aiSearchTab.ui.test.tsx:15).
- 기존 시험의 단언을 지우거나 느슨하게 바꾸지 마라. §0 의 새 케이스 추가만 허용한다(src/app/[lang]/orders/shipments/components/shipmentScan.logic.test.ts:168).
- src/lib/v2/** 를 고치지 마라. 백그라운드 실행·push·배포 금지(PLAN.md:1).
