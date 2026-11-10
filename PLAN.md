---
intent: "PGR35-FIX3 — 합류 레인 타입 오류 6건 제거. cx-flaky 병합(충돌 구간은 통합 쪽 유지) 때 측정용 로그 2줄만 들어오고 그 변수(started·rendered)를 만드는 줄은 빠져, expenseDashboardTotals.ui.test.tsx:105 와 :124 가 정의되지 않은 변수를 참조한다."
risk: low
bundle: "합류 레인 타입 검사를 막는 병합 잔재 2줄 — 다른 레인이 이 파일을 건드리지 않고, 통합 병합 전 반드시 녹색이어야 해서 단독으로 보낸다."
owns:
  - "src/components/finance/__tests__/expenseDashboardTotals.ui.test.tsx"
  - "REPORT_PGR35-FIX3.md"
owns_source: "클로드 확인(11-10 19:15) — 합류 레인 pgr35-all a6a192af 에서 npx tsc --noEmit 결과 TS2552·TS2304 6건, 위치 src/components/finance/__tests__/expenseDashboardTotals.ui.test.tsx:106,125(컬럼 86·97·148). 두 줄 모두 if (process.env.CX_FLAKY_PROFILE) console.info(CX_PROFILE …) 측정용 로그이고 시험 단언과 무관. UICOL3 계약이 이 로그를 넣지 말라고 했던 줄이다. findAllByText 의 timeout 10000 은 이전 커밋 5c2e4ee7 부터 있던 값이라 이번 범위가 아니다."
verify: "npx tsc --noEmit && npx vitest run -c vitest.ui.config.mts src/components/finance/__tests__/expenseDashboardTotals.ui.test.tsx && node scripts/harness/modal-portal-guard.mjs && node scripts/harness/view-inline-guard.mjs"
attempt: 1
open:
  - none
---

포그라운드로만. 하위 에이전트 금지. 커밋하지 마라. BOM 없이.
**단언·시험을 지우거나 바꾸지 마라. 못 고치면 파일:줄과 이유를 REPORT 에 적고 멈춘다.**

## 할 일
1. `npx tsc --noEmit` 원문(오류 6건)을 REPORT 에.
2. src/components/finance/__tests__/expenseDashboardTotals.ui.test.tsx 에서 `if (process.env.CX_FLAKY_PROFILE) console.info(` 로 시작하는 줄을 전부 지운다(지금 :106 과 :125 두 줄). 다른 줄은 한 글자도 바꾸지 마라.
3. 검증: `npx tsc --noEmit` 오류 0, `npx vitest run -c vitest.ui.config.mts src/components/finance/__tests__/expenseDashboardTotals.ui.test.tsx` 통과(시험 4개), 가드 2개. 요약 줄 원문과 `git diff --stat` 원문(1 file, 2 deletions 이어야 함)을 REPORT 에.

## 금지
- expect 줄·시험 수 변경, findAllByText 의 timeout 값 변경(expenseDashboardTotals.ui.test.tsx:104,:123 의 10000 은 그대로), vi.mock('recharts') 블록 변경.
- 다른 파일 수정.
