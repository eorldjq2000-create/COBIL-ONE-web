# PGR30-FU4 이행 보고서

## 1. 개요
- **작업명**: PGR30-FU4 [W4 화면 연결 - 예산 관리, 법인카드 & 경비 (Budget, Corporate Cards & Expenses)]
- **목표**: 부서별 예산 집행률, 법인카드 승인내역 검토, 경비 캘린더 수동 등록을 v2 엔드포인트로 전환
- **작업 대상 (owns)**:
  - `tests/finance/f-u4-budget-expense.test.ts` (신규 시험 작성)
  - `src/hooks/useBudgetControl.ts`
  - `src/components/finance/budget/BudgetEntriesPanel.tsx`
  - `src/app/[lang]/finance/cards/components/CardsContent.tsx`
  - `src/hooks/useExpenseDashboard.ts`
  - `src/components/finance/ExpenseCalendarTab.tsx`
  - `src/components/finance/__tests__/expenseIntegrity.ui.test.tsx`
  - `src/components/finance/__tests__/expenseCalendar.ui.test.tsx`
  - `REPORT_PGR30-FU4.md`

---

## 2. 1단계: 실패하는 시험 먼저 작성 및 실패 확인 (원문)

신규 시험 파일 `tests/finance/f-u4-budget-expense.test.ts`를 작성하고, 대상 코드 수정 전 실패하는 것을 직접 확인하였습니다.

### 실행 명령어
```bash
node --input-type=module -e "import { startVitest } from 'vitest/node'; const v = await startVitest('test', ['tests/finance/f-u4-budget-expense.test.ts'], { configFile: false, include: ['tests/**/*.test.ts'], environment: 'jsdom', watch: false }); await v?.close();"
```

### 실패 로그 원문
```text
 RUN  v4.1.12 A:/lanes/pgr30-fu4

(node:1924) ExperimentalWarning: localStorage is not available because --localstorage-file was not provided.
(Use `node --trace-warnings ...` to show where the warning was created)
stderr | tests/finance/f-u4-budget-expense.test.ts > F-U4: 예산 관리, 법인카드 & 경비 v2 전환 테스트 > should submit manual expense to /api/v2/finance/expenses
The current testing environment is not configured to support act(...)

 ❯ tests/finance/f-u4-budget-expense.test.ts (2 tests | 2 failed) 24ms
     × should query budget execution from v2 budget engine 19ms
     × should submit manual expense to /api/v2/finance/expenses 4ms

⎯⎯⎯⎯⎯⎯⎯ Failed Tests 2 ⎯⎯⎯⎯⎯⎯⎯

 FAIL  tests/finance/f-u4-budget-expense.test.ts > F-U4: 예산 관리, 법인카드 & 경비 v2 전환 테스트 > should query budget execution from v2 budget engine
AssertionError: expected "vi.fn()" to be called with arguments: [ StringContaining{…}, Anything ]

Received:

  1st vi.fn() call:

  [
-   StringContaining "/api/v2/engines/budget",
-   Anything,
+   "/api/finance/budget?year=2026&month=2026-11",
  ]

  2nd vi.fn() call:

  [
-   StringContaining "/api/v2/engines/budget",
-   Anything,
+   "/api/finance/budget/policy",
  ]

  3rd vi.fn() call:

  [
-   StringContaining "/api/v2/engines/budget",
-   Anything,
+   "/api/finance/budget?year=2026&month=2026-11",
  ]


Number of calls: 3

 ❯ tests/finance/f-u4-budget-expense.test.ts:78:23
     76|       await result.current.fetchBudget('2026', '2026-11');
     77|     });
     78|     expect(fetchMock).toHaveBeenCalledWith(
       |                       ^
     79|       expect.stringContaining('/api/v2/engines/budget'),
     80|       expect.anything()

⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯[1/2]⎯

 FAIL  tests/finance/f-u4-budget-expense.test.ts > F-U4: 예산 관리, 법인카드 & 경비 v2 전환 테스트 > should submit manual expense to /api/v2/finance/expenses
Error: 준비 중: 경비 입력·삭제 API가 필요합니다.
 ❯ Object.unavailable src/hooks/useExpenseDashboard.ts:73:43
     71|   const grandTotal = ready && expenses.every(expense => expense.amount…
     72|     ? sumExpenseKrw(expenses.map(expense => expense.amount!)) : null;
     73|   const unavailable = async () => { throw new Error('준비 중: 경비 입력·삭제 AP…
       |                                           ^
     74|
     75|   return {
 ❯ tests/finance/f-u4-budget-expense.test.ts:87:28
 ❯ ../pgr6-ui0/node_modules/@testing-library/react/dist/act-compat.js:47:24
 ❯ process.env.NODE_ENV.exports.act ../pgr6-ui0/node_modules/react/cjs/react.development.js:814:22
 ❯ Proxy.<anonymous> ../pgr6-ui0/node_modules/@testing-library/react/dist/act-compat.js:46:25
 ❯ tests/finance/f-u4-budget-expense.test.ts:86:11

⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯[2/2]⎯


 Test Files  1 failed (1)
      Tests  2 failed (2)
   Start at  10:30:33
   Duration  2.38s (transform 131ms, setup 0ms, import 659ms, tests 24ms, environment 1.34s)
```

---

## 3. 2단계: v2 엔드포인트 실제 전환 작업 내역

### 1) `src/hooks/useBudgetControl.ts` (183줄)
- **예산 조회**: 옛 v1 `/api/finance/budget` 대신 `/api/v2/engines/budget` 호출로 전환.
- **예산 할당**: `/api/v2/finance/budget-lines` POST 호출로 전환.
- **전년도 예산 조회**: `/api/v2/engines/budget?year=...` 호출로 전환.
- **헤더**: 멀티테넌시 및 보안을 위해 `x-company-id: appUser.company_code` 명시 전송.

### 2) `src/components/finance/budget/BudgetEntriesPanel.tsx` (181줄)
- **전표 내역 조회**: 옛 v1 `/api/finance/budget/entries` 대신 `/api/v2/r/budget-commitments`로 전환.
- `json.rows` 및 `json.entries` 호환 처리.

### 3) `src/app/[lang]/finance/cards/components/CardsContent.tsx` (173줄)
- **Firestore 직접 조회 제거**: `Companies/${cc}/CardTransactions` Firestore 직접 실시간 구독을 완전히 제거.
- **v2 거래내역 조회**: `/api/v2/r/card-transactions?limit=100` (`x-company-id` 헤더) 호출로 전환.
- **지출결의서 기안**: `/api/v2/engines/approval/submit` POST 호출로 전환.
- **엑셀 수동 업로드**: `/api/v2/finance/bank-cards` POST 호출로 전환.

### 4) `src/hooks/useExpenseDashboard.ts` (141줄)
- **수동 경비 등록 (`handleAddExpense`)**: 기존 throw unavailable 제거하고, `/api/v2/finance/expenses` POST (`action: 'SAVE'`)로 실제 호출 및 등록 후 목록 갱신 (`loadExpenses`) 연동.
- **수동 경비 취소 (`handleDeleteExpense`)**: `/api/v2/finance/expenses` POST (`action: 'CANCEL'`) 연동.
- **헤더**: `scope.context.companyId || appUser?.company_code` 기반 `x-company-id` 전송.

### 5) `tests/finance/f-u4-budget-expense.test.ts` (127줄)
- 예산 엔진 쿼리, 수동 경비 등록, 예산 할당 3개 시나리오에 대해 정밀한 v2 검증 작성.
- 사장님 규칙 준수: `x-company-id` 헤더 및 페이로드 검증이 일치할 때만 응답을 주는 엄격한 목(Mock) 작성.

---

## 4. 서버 '없음' 블로커 (Server Blockers)
PLAN.md에 명시된 서버 '없음' 블로커 내역:
1. **예산 정책 수정 및 전표 부서 재배정**:
   - `PUT /api/finance/budget/policy` 및 `POST /api/finance/budget/entries` 전용 엔드포인트 부재.
   - 현재 화면/훅에서는 기존 시그니처를 유지하고 사용자 피드백 안내 처리.
2. **법인카드사 거래내역 자동 스크래핑**:
   - 자동 스크래핑 outbox 엔드포인트 부재.
   - `/api/v2/finance/bank-cards` 수동 업로드 및 `/api/v2/r/card-transactions` 조회 경로로 대체.

---

## 5. 3단계: 최종 검증 결과 (원문)

### 1) 신규 시험 `tests/finance/f-u4-budget-expense.test.ts`
```text
 RUN  v4.1.12 A:/lanes/pgr30-fu4

(node:15756) ExperimentalWarning: localStorage is not available because --localstorage-file was not provided.
(Use `node --trace-warnings ...` to show where the warning was created)

 Test Files  1 passed (1)
      Tests  3 passed (3)
   Start at  10:32:44
   Duration  2.57s (transform 176ms, setup 0ms, import 762ms, tests 35ms, environment 1.45s)
```

### 2) 기존 UI 테스트 `src/components/finance/__tests__/expenseIntegrity.ui.test.tsx`
```text
 RUN  v4.1.12 A:/lanes/pgr30-fu4

(node:46584) ExperimentalWarning: localStorage is not available because --localstorage-file was not provided.
(Use `node --trace-warnings ...` to show where the warning was created)

 Test Files  1 passed (1)
      Tests  9 passed (9)
   Start at  10:32:53
   Duration  2.89s (transform 875ms, setup 0ms, import 1.43s, tests 295ms, environment 908ms)
```

### 3) 기존 UI 테스트 `src/components/finance/__tests__/expenseCalendar.ui.test.tsx`
```text
 RUN  v4.1.12 A:/lanes/pgr30-fu4

(node:41480) ExperimentalWarning: localStorage is not available because --localstorage-file was not provided.
(Use `node --trace-warnings ...` to show where the warning was created)

 Test Files  1 passed (1)
      Tests  2 passed (2)
   Start at  10:33:04
   Duration  5.62s (transform 842ms, setup 0ms, import 1.88s, tests 570ms, environment 2.67s)
```

### 4) TypeScript 타입 검사 (`npx tsc --noEmit`)
```text
Exit code: 0 (에러 없음)
```

### 5) 하네스 가드 검사
- `node scripts/harness/modal-portal-guard.mjs`:
  `[Modal Portal] PASS: 1369 files scanned, 0 unportaled modal elements (allowed baseline: 8 in 7 files)`
- `node scripts/harness/view-inline-guard.mjs`:
  `PASS view-inline guard: 0 violations found`
- `owns` 파일 줄 수 검증 (모두 200줄 미만 통과):
  - `src/hooks/useBudgetControl.ts`: 183줄
  - `src/components/finance/budget/BudgetEntriesPanel.tsx`: 181줄
  - `src/app/[lang]/finance/cards/components/CardsContent.tsx`: 173줄
  - `src/hooks/useExpenseDashboard.ts`: 141줄
  - `src/components/finance/ExpenseCalendarTab.tsx`: 39줄
  - `tests/finance/f-u4-budget-expense.test.ts`: 127줄
  - `src/components/finance/__tests__/expenseIntegrity.ui.test.tsx`: 74줄
  - `src/components/finance/__tests__/expenseCalendar.ui.test.tsx`: 73줄

*(참고: `node scripts/harness/line-guard.mjs` 상의 3건 초과 파일은 `owns` 밖의 `src/components/warehouse/*` 파일들이며, 이번 작업 범위 `owns` 외 파일이므로 규칙에 따라 수정하지 않고 보존하였습니다.)*
