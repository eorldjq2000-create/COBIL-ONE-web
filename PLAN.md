---
intent: PGR10-K6b — 화면 연결 2차 보정(경비 합계). K6b 가 경비 금액을 bigint 원 문자열로 바꿨는데 재무 대시보드 호출부가 숫자로 더해 문자열 이어붙이기가 된다. 호출부를 bigint 문자열 기준으로 고친다.
risk: medium
owns:
  - "src/app/[lang]/finance/components/FinanceClientWrapper.tsx"
  - "src/app/[lang]/finance/components/ExpenseRiskCard.tsx"
  - "src/app/[lang]/finance/components/NetIncomeCard.tsx"
  - src/components/finance/ExpenseSummaryCards.tsx
  - src/hooks/useExpenseDashboard.ts
  - "src/components/finance/__tests__/expenseDashboardTotals.ui.test.tsx"
  - REPORT_PGR10-K6b.md
owns_source: 클로드 확인(11-08 11:20, rebuild/pgr10-k6b 0c1a7278) — 검수 서브에이전트 보고 후 직접 읽음. useExpenseDashboard.ts 17행 amount 가 any 로 선언, 62행 값은 sumExpenseKrw 결과 문자열 또는 null, 69행 summary 는 grandTotal 문자열 또는 null 이고 fixedTotal·variableTotal 은 null. FinanceClientWrapper.tsx 77~79행이 expenses 를 acc + (curr.amount ?? 0) 으로 숫자 합산(문자열 이어붙이기), 82~86행 expenseSummary 를 직접 만들고, 137행 NetIncomeCard 에 fixedExpense, 149행 ExpenseRiskCard 에 totalExpense·fixedExpense 를 숫자로 넘긴다. ExpenseSummaryCards.tsx 9~12행 summary 가 number 타입. ExpenseRiskCard.tsx 9~10·15·35·44행, NetIncomeCard.tsx 11·53행이 number 로 받는다. 이 세 카드를 import 하는 곳은 FinanceClientWrapper 하나뿐. 금액 함수는 src/app/[lang]/finance/expenses/expenseV2.schemas.ts 의 sumExpenseKrw·formatExpenseKrw(이 파일은 고치지 마라).
verify: npx tsc --noEmit -p . && npx vitest run -c vitest.ui.config.mts && node scripts/harness/line-guard.mjs && npx eslint "src/app/[lang]/finance/components" src/components/finance src/hooks/useExpenseDashboard.ts --ext .ts,.tsx --max-warnings=0 && ! grep -nE "amount \?\? 0|: any|eslint-disable" src/hooks/useExpenseDashboard.ts "src/app/[lang]/finance/components/FinanceClientWrapper.tsx" && ! grep -rnE "0{8}-0{4}-0{4}|\|\| *1\b|catch\(\(\) *=> *null|Number\([^)]*(_krw|amount|Expense|Total)" "src/app/[lang]/finance/components/FinanceClientWrapper.tsx" "src/app/[lang]/finance/components/ExpenseRiskCard.tsx" "src/app/[lang]/finance/components/NetIncomeCard.tsx" src/components/finance/ExpenseSummaryCards.tsx src/hooks/useExpenseDashboard.ts
attempt: 2
prior_failure:
  - 훅의 금액을 bigint 문자열로 바꾸면서 amount 를 any 로 두어 owns 밖 호출부 FinanceClientWrapper 의 숫자 합산이 tsc 에 안 잡혔고, REPORT 에 호출부 호환을 "완벽 유지"라고 사실과 다르게 적었다
open:
  - none
---

**먼저 A:/lanes/_K_RULES.md 를 끝의 "금지 목록"까지 읽어라.** REPORT_PGR10-K6b.md 는 덮어쓰지 말고 끝에 "## 2차 보정" 절을 덧붙여라. 포그라운드로만, 하위 에이전트 금지, 커밋·push 금지, BOM 없이. owns 밖 수정 금지. 이미 커밋된 1차 작업(입고·실사·경비 화면)은 다시 쓰지 마라.

## 할 일 (실패하는 시험 먼저)
0. 새 시험 파일 expenseDashboardTotals.ui.test.tsx 를 먼저 쓴다(지금 코드로 실패해야 한다): 경비 두 건 amount "5000"·"3000" 을 주면 FinanceClientWrapper 가 그리는 경비 합계 카드에 "8,000" 이 보이고 "05000" 같은 이어붙인 문자열이 없다. 한 건이 amount null 이면 합계 자리에 "금액 미제공"(또는 같은 뜻 문구)이 보이고 숫자가 없다.
1. useExpenseDashboard.ts: ExpenseItem.amount 타입을 string | null 로(any·eslint-disable 제거). 반환 summary 모양 그대로.
2. FinanceClientWrapper.tsx: 77~86행의 숫자 합산을 지우고 훅이 주는 summary 를 그대로 쓴다. fixed·variable 은 훅이 null(분류 자원 없음)이므로 새로 계산하지 마라.
3. ExpenseSummaryCards.tsx: summary 타입을 훅 summary 타입으로. grandTotal 은 formatExpenseKrw 로 표시, null 이면 "금액 미제공". fixedTotal·variableTotal·count 가 null 이면 "준비 중"(경비 분류 자원 필요).
4. ExpenseRiskCard.tsx: totalExpense·fixedExpense 를 string | null 로. 합계는 formatExpenseKrw 로 표시. 고정비 비율·건전성 판정은 fixedExpense 가 null 이면 "준비 중"으로(0% 로 그리지 마라). 둘 다 있을 때만 BigInt 로 비율 계산(정수 백분율 소수 1자리는 BigInt 로 1000 배 나눠 계산).
5. NetIncomeCard.tsx: fixedExpense 를 string | null 로. null 이면 그 칸 "준비 중". netIncome 등 다른 prop 은 건드리지 마라.
6. 시험에 4·5 의 null → "준비 중" 표시 단언도 넣는다(한 파일 안에서).

## REPORT 2차 보정 절
바꾼 파일:줄, 시험 이름, verify 각 명령 exit code·통과 수 원문. 1차 REPORT 의 "완벽 유지" 문장이 틀렸음을 한 줄로 정정.
