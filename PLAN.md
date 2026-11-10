---
intent: "PGR30-FU4 — 조사 보고서(ag-inv-fu/REPORT_AG-INV-FU.md)의 해당 묶음 절을 그대로 이행: 화면·서버를 v2 로 실제 연결하고 실패하는 시험부터."
risk: medium
bundle: "W4 화면 연결 — 조사 보고서가 컴포넌트 3~6개 단위로 나눈 묶음 하나."
owns:
  - "src/components/finance/__tests__/expenseIntegrity.ui.test.tsx"
  - "src/components/finance/__tests__/expenseCalendar.ui.test.tsx"
  - "src/hooks/useBudgetControl.ts"
  - "src/components/finance/budget/BudgetEntriesPanel.tsx"
  - "src/app/[lang]/finance/cards/components/CardsContent.tsx"
  - "src/hooks/useExpenseDashboard.ts"
  - "src/components/finance/ExpenseCalendarTab.tsx"
  - "tests/finance/f-u4-budget-expense.test.ts"
  - "REPORT_PGR30-FU4.md"
owns_source: "클로드 확인(11-10) — 위 보고서의 묶음 절 owns 목록을 그대로 옮김(백틱 경로 추출). 통합 브랜치 da9e9ef3 기준."
verify: "npx tsc --noEmit && npx vitest run && node scripts/harness/modal-portal-guard.mjs && node scripts/harness/view-inline-guard.mjs && node scripts/harness/line-guard.mjs"
attempt: 1
open:
  - none
---

포그라운드로만. 하위 에이전트 금지. 커밋하지 마라. BOM 없이. 비밀값 출력 금지. 설계 문서는 읽지 마라.
**기능을 지우거나 항상 503 으로 바꾸거나 단언을 지우거나 느슨하게 하거나 시험 제한 시간을 늘려 통과시키는 것 금지(사장님 규칙). 가짜 fetch 가 요청 내용과 상관없이 성공을 주는 시험 금지 — 목은 경로·메서드·x-company-id 헤더가 맞을 때만 성공을 돌려준다. 못 고치면 파일:줄과 이유를 REPORT 에 적고 멈춘다.**

## 할 일 — 아래 절이 계약 본문이다(보고서에서 그대로 옮김)
1. 아래 "실패하는 시험 후보"를 먼저 쓰고 실패를 확인(원문을 REPORT 에).
2. 아래 목적대로 owns 안의 화면·훅·서버를 고쳐 시험을 통과시킨다. owns 밖 파일을 고쳐야 통과하는 경우 그 파일은 고치지 말고 REPORT 에 파일:줄과 이유.
3. 검증(포그라운드, Postgres 127.0.0.1:5432 확인 후): npx tsc --noEmit, npx vitest run, npx vitest run -c vitest.ui.config.mts, 서버 파일을 바꿨으면 npx vitest run -c vitest.pg.config.mts. 요약 줄 원문을 REPORT 최종 검증 절에.

### 묶음 4: `F-U4` [예산 관리, 법인카드 & 경비 (Budget, Corporate Cards & Expenses)]
- **목표**: 부서별 예산 집행률, 법인카드 승인내역 검토, 경비 캘린더 수동 등록을 v2 엔드포인트로 전환.
- **owns**:
  - `src/hooks/useBudgetControl.ts`
  - `src/components/finance/budget/BudgetEntriesPanel.tsx`
  - `src/app/[lang]/finance/cards/components/CardsContent.tsx`
  - `src/hooks/useExpenseDashboard.ts`
  - `src/components/finance/ExpenseCalendarTab.tsx`
  - `tests/finance/f-u4-budget-expense.test.ts` (신규 시험)
- **실패하는 시험 후보 및 단언**:
  1. `it('should query budget execution from v2 budget engine')`:
     - 단언: `expect(fetchMock).toHaveBeenCalledWith(expect.stringContaining('/api/v2/engines/budget'), expect.anything())`
  2. `it('should submit manual expense to /api/v2/finance/expenses')`:
     - 단언: `expect(fetchMock).toHaveBeenCalledWith('/api/v2/finance/expenses', expect.objectContaining({ method: 'POST' }))`
- **서버 '없음' 블로커**:
  - 예산 정책 수정(`PUT /api/finance/budget/policy`) 및 전표 부서 재배정(`POST /api/finance/budget/entries`) 전용 엔드포인트 부재.
  - 법인카드사 거래내역 자동 스크래핑 outbox 엔드포인트 부재.


## 금지
- 기능·분기·라우트 삭제, 항상 503, 단언 삭제·완화, 시험 제한 시간 늘리기, 요청과 무관하게 성공을 주는 가짜 fetch.
- owns 밖 파일 수정, 커밋, 공용 클라이언트 src/lib/v2/client.ts 수정.
- 새 파일 200줄 초과(line-guard) — 시험은 새 파일로 나눈다.
- 아래 옛 데이터 출처 줄(조사 보고서 대조표)을 그대로 남긴 채 통과시키는 것. 각 줄은 v2 엔드포인트 호출로 바뀌어야 한다:
  | `[lang]/finance/budget` | `src/hooks/useBudgetControl.ts` | 옛 v1 API (`useBudgetControl.ts:70,93`)<br>`/api/finance/budget`, `/policy` | `src/app/api/v2/engines/budget/route.ts`<br>`src/app/api/v2/engines/budget/run/route.ts`<br>`src/app/api/v2/engines/budget/[id]/route.ts`<br>`src/app/api/v2/finance/budget-lines/route.ts`<br>`src/app/api/v2/r/budgets` | 예산 할당 (`/api/v2/finance/budget-lines`)<br>예산 정책 변경 → **없음** | 전환 필요 |
  | `[lang]/finance/budget` | `src/components/finance/budget/BudgetEntriesPanel.tsx` | 옛 v1 API (`BudgetEntriesPanel.tsx:31`)<br>`/api/finance/budget/entries` | `src/app/api/v2/r/budget-commitments` (readOnly) | 전표 재배정/사후검토 처리 → **없음** | 전환 필요 |
  | `[lang]/finance/cards` | `src/app/[lang]/finance/cards/components/CardsContent.tsx` | Firestore 직접 (`CardsContent.tsx:51`)<br>`Companies/${cc}/CardTransactions` | `src/app/api/v2/finance/bank-cards/route.ts`<br>`src/app/api/v2/r/corporate-cards`<br>`src/app/api/v2/r/card-transactions` (readOnly) | 지출결의서 기안 (`/api/v2/engines/approval/submit` 또는 `r/expense-claims`)<br>엑셀 수동 업로드 (`/api/v2/finance/bank-cards`) | 전환 필요 |
