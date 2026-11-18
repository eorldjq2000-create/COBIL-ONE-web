---
intent: "PGR97A-AUTH-FIN: 재무 화면 15개 파일이 v2 를 전역 fetch 로 부르며 Authorization 헤더를 안 붙여 v2 서버가 401 을 준다. 표에 적은 29줄의 fetch 를 PGR96 공통 함수 v2AuthFetch 로 바꾼다"
risk: medium
base: "b5fe1d5e"
owns:
  - src/app/[lang]/finance/bank/components/BankContent.tsx
  - src/app/[lang]/finance/cards/components/CardsContent.tsx
  - src/app/[lang]/finance/fixed-assets/components/useFixedAssets.ts
  - src/components/finance/bank/BankCreateAccountModal.tsx
  - src/components/finance/budget/BudgetEntriesPanel.tsx
  - src/components/finance/CashFlowForecastPanel.tsx
  - src/components/finance/ledger/useGeneralLedger.ts
  - src/hooks/finance/useBankReconcile.ts
  - src/hooks/tax-finance/useTaxInvoiceActions.ts
  - src/hooks/useBudgetControl.ts
  - src/hooks/useExpenseDashboard.ts
  - src/hooks/useFinanceDashboard.ts
  - src/hooks/useInventoryValuation.ts
  - src/hooks/useTaxFinance.tsx
  - src/hooks/useTreasuryFlows.ts
  - src/hooks/__tests__/fu4BudgetExpense.test.ts
  - src/hooks/__tests__/fu3BankTreasury.test.ts
  - REPORT_PGR97A-AUTH-FIN.md
owns_source: "클로드 조사(Sonnet 전수 조사를 클로드가 표본 재확인, rebuild/pgr35-all). 바꾸는 줄은 아래 표의 29줄뿐이고 모두 전역 fetch 로 /api/v2 를 부르는 줄이다. 새 시험 케이스는 이 파일들을 이미 흉내 내는 fu4BudgetExpense.test.ts·fu3BankTreasury.test.ts 두 곳에 하나씩 넣는다. 공통 함수 src/lib/v2/authFetch.ts 는 읽기만 한다."
tests_checked:
  - "이 15개 파일을 흉내 내는 시험(두 번째 인자를 느슨히 본다): src/hooks/__tests__/fu5TaxVatAssets.test.ts:111·:125, fu1LedgerJournal.test.ts:119, fu3BankTreasury.test.ts:150·:170, fu4BudgetExpense.test.ts:84·:99·:122, src/components/finance/__tests__/expenseDashboardTotals.ui.test.tsx. fu4 :32-33·fu3 :51-52·fu1 :42-43 의 가짜 fetch 가 headers 를 일반 객체로 읽는데 v2AuthFetch 는 일반 객체를 일반 객체로 넘긴다(PGR96 §1). 전부 verify 에 넣어 기존 단언 수정 없이 통과해야 한다"
verify: npx tsc --noEmit -p . && npx vitest run src/hooks/__tests__/fu1LedgerJournal.test.ts src/hooks/__tests__/fu3BankTreasury.test.ts src/hooks/__tests__/fu4BudgetExpense.test.ts src/hooks/__tests__/fu5TaxVatAssets.test.ts && npx vitest run -c vitest.ui.config.mts src/components/finance && node scripts/harness/line-guard.mjs && node scripts/harness/direct-fetch-ratchet.mjs && node scripts/harness/view-inline-guard.mjs && node scripts/harness/modal-portal-guard.mjs && npm run lint
attempt: 1
open:
  - none
---

# PGR97A-AUTH-FIN — 재무 화면 v2 호출에 인증 붙이기

## 확정 사실

- v2 서버는 Authorization Bearer 헤더가 없으면 401(src/server/http/defineRoute.ts:24-26). 미들웨어는 /api 를 건너뛴다(src/proxy.ts:173). 아래 29줄은 전부 헤더 없이 보낸다(대상 파일 전체 grep 에서 Authorization 0건).
- 공통 함수 `v2AuthFetch(input: string, init?: RequestInit): Promise<Response>`(src/lib/v2/authFetch.ts, PGR96)는 Supabase 접근 토큰을 붙이고 Response 를 그대로 돌려준다. 세션이 없으면 받은 인자를 그대로 fetch 에 넘긴다. 일반 객체 headers 는 일반 객체로 둔다.
- 시험 도우미 `fakeAuth(token)`(src/lib/v2/__tests__/fixtures.ts:4) 의 `.provider` 를 `setAuthProviderForTest`(src/lib/v2/auth.ts:16) 에 넘기면 그 토큰의 세션이 생긴다. 되돌림 함수를 돌려준다. 사용 예: src/app/[lang]/service/__tests__/service_tickets.ui.test.tsx:24.

## 바꿀 줄 (29줄, 이 줄의 `fetch(` 만 `v2AuthFetch(` 로)

| 파일 | 줄 |
|---|---|
| src/app/[lang]/finance/bank/components/BankContent.tsx | :52 |
| src/app/[lang]/finance/cards/components/CardsContent.tsx | :45, :81, :100 |
| src/app/[lang]/finance/fixed-assets/components/useFixedAssets.ts | :22, :51, :79, :111 |
| src/components/finance/bank/BankCreateAccountModal.tsx | :40 |
| src/components/finance/budget/BudgetEntriesPanel.tsx | :38 |
| src/components/finance/CashFlowForecastPanel.tsx | :38 |
| src/components/finance/ledger/useGeneralLedger.ts | :77, :148 |
| src/hooks/finance/useBankReconcile.ts | :26 (아래 §2 특례) |
| src/hooks/tax-finance/useTaxInvoiceActions.ts | :65 |
| src/hooks/useBudgetControl.ts | :70, :110, :165 |
| src/hooks/useExpenseDashboard.ts | :83, :111 |
| src/hooks/useFinanceDashboard.ts | :45, :58 |
| src/hooks/useInventoryValuation.ts | :22, :46 |
| src/hooks/useTaxFinance.tsx | :35, :85 |
| src/hooks/useTreasuryFlows.ts | :45, :85, :132 |

같은 파일의 옛 경로 fetch 는 바꾸지 않는다: BankContent.tsx:73·:96, BankCreateAccountModal.tsx:61, CashFlowForecastPanel.tsx:68, useGeneralLedger.ts:33, useBudgetControl.ts:95·:127·:140·:153.

## 할 일

### §0 실패하는 시험 먼저

- src/hooks/__tests__/fu4BudgetExpense.test.ts 의 :79-88 시험('should query budget execution from v2 budget engine')을 복사해 바로 아래에 'v2 예산 조회에 Supabase Bearer 를 붙인다' 를 만든다. 시작에서 `const restore = setAuthProviderForTest(fakeAuth('tok-a').provider);`, 끝(finally)에서 `restore()`. 단언: `/api/v2/engines/budget` 로 간 fetch 호출의 두 번째 인자 init 에 대해 `new Headers(init.headers).get('Authorization')` 가 `'Bearer tok-a'`. 원래 시험이 보는 다른 헤더 단언은 그대로 둔다.
- src/hooks/__tests__/fu3BankTreasury.test.ts 의 :150 단언이 있는 시험을 같은 방식으로 복사해 'bankrec v2 호출에만 Bearer' 를 만든다(토큰 'tok-b'). 단언: `/api/v2/engines/bankrec/` 로 간 호출의 Authorization 이 `'Bearer tok-b'`. 같은 시험에서 `/api/finance/bank/transactions` 로 간 호출이 있으면 그 호출의 Authorization 은 `null`.
- 두 시험이 §1 전에 실패하는 것을 확인하고 보고서에 적는다.

### §1 표의 줄 교체

- 표의 각 줄에서 `fetch(` 를 `v2AuthFetch(` 로만 바꾼다. 인자·헤더·본문·await·then 체인은 그대로.
- 각 파일 import 끝에 `import { v2AuthFetch } from '@/lib/v2/authFetch';` 한 줄을 넣는다.
- 바꾼 뒤 파일마다 `v2AuthFetch(` 개수가 표의 줄 수와 같아야 한다(useBankReconcile 은 §2 의 1곳). 보고서에 파일별 개수를 적는다.

### §2 useBankReconcile.ts:26 특례

이 줄은 v2(:45, :76, :107)와 옛 `BASE='/api/finance/bank/transactions'` 가 같이 지나는 도우미다. `fetch(url, …)` 를 `(url.startsWith('/api/v2/') ? v2AuthFetch : fetch)(url, …)` 로 바꾼다. 옛 경로에는 Supabase 토큰을 보내지 않는다.

### §3 보고서·커밋

REPORT_PGR97A-AUTH-FIN.md 에 §0 실패 출력 요약, 파일별 `v2AuthFetch(` 개수, verify 각 명령 결과. 바뀐 파일 전부와 보고서를 한 커밋으로 `git commit -m "PGR97A-AUTH-FIN: 재무 화면 v2 호출 Supabase 인증"`.

## 금지

- 표에 없는 줄, 특히 옛 경로 fetch(위 '바꾸지 않는다' 목록)를 바꾸지 마라(src/hooks/useBudgetControl.ts:95).
- 호출부에서 토큰을 직접 꺼내 헤더를 손으로 만들지 마라 — v2AuthFetch 하나로만(src/lib/v2/authFetch.ts:1).
- headers 객체를 Headers 인스턴스로 바꾸는 등 헤더 조립 방식을 바꾸지 마라 — 가짜 fetch 가 일반 객체로 읽는다(src/hooks/__tests__/fu4BudgetExpense.test.ts:32).
- 기존 시험의 단언을 지우거나 느슨하게 바꾸지 마라. §0 의 새 케이스 추가만 허용한다(src/hooks/__tests__/fu3BankTreasury.test.ts:150).
- src/lib/v2/** 를 고치지 마라. 백그라운드 실행·push·배포 금지(PLAN.md:1).
