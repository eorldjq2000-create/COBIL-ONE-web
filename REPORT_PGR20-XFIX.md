# REPORT_PGR20-XFIX: W4 병합 회귀 3건 복구 완료 보고서

## 1. 초기 3개 시험 단독 실패 원문 (TDD Red Verification)

### 1-1. `branchMultiSelect.logic.test.ts`
- **명령**: `npx vitest run src/components/common/branchMultiSelect.logic.test.ts`
- **Exit Code**: `1`
- **실패 원문**:
```text
 FAIL  src/components/common/branchMultiSelect.logic.test.ts > branchMultiSelect.logic > toBranchesParam > 1개 이상이면 쉼표로 연결된 문자열 반환
AssertionError: expected null to be 'HQ' // Object.is equality

- Expected:
"HQ"

+ Received:
null

 ❯ src/components/common/branchMultiSelect.logic.test.ts:39:39
     37|
     38|     it('1개 이상이면 쉼표로 연결된 문자열 반환', () => {
     39|       expect(toBranchesParam(['HQ'])).toBe('HQ');
       |                                       ^
     40|       expect(toBranchesParam(['HQ', 'B1'])).toBe('HQ,B1');
     41|       expect(toBranchesParam(['B1', 'B2', 'B3'])).toBe('B1,B2,B3');
```

### 1-2. `hqLiteralGuard.test.ts`
- **명령**: `npx vitest run src/lib/branch/hqLiteralGuard.test.ts`
- **Exit Code**: `1`
- **실패 원문**:
```text
 FAIL  src/lib/branch/hqLiteralGuard.test.ts > hqLiteralGuard > guarantees no direct literal equality comparisons with HQ or 본사 exist in src (except role check)
AssertionError: expected [ { …(3) } ] to deeply equal []

- Expected
+ Received

- []
+ [
+   {
+     "file": "A:/lanes/pgr20-xfix/src/hooks/offline-sync/sessionScope.ts",
+     "line": 38,
+     "text": "if (upper === \"HQ\" || upper === \"ALL\") continue;",
+   },
+ ]

 ❯ src/lib/branch/hqLiteralGuard.test.ts:59:24
     57|     }
     58|
     59|     expect(violations).toEqual([]);
       |                        ^
     60|   }, 120000);
     61| });
```

### 1-3. `expenseDashboardTotals.ui.test.tsx`
- **명령**: `npx vitest run -c vitest.ui.config.mts src/components/finance/__tests__`
- **Exit Code**: `1`
- **실패 원문** (`_int19_harness.log` 및 부하 시 재현 로그):
```text
 FAIL  src/components/finance/__tests__/expenseDashboardTotals.ui.test.tsx > 재무 대시보드 경비 합계 v2 > 경비 한 건이 null이면 합계에 금액 미제공을 표시하고 숫자를 표시하지 않는다
TestingLibraryElementError: Unable to find an element with the text: 금액 미제공. This could be because the text is broken up by multiple elements. In this case, you can provide a function for your text matcher to make your matcher more flexible.

Ignored nodes: comments, script, style
<body>
  <div>
    <div
      class="p-4 md:p-6 w-full max-w-7xl mx-auto space-y-6 animate-pulse"
    >
      <div
        class="h-16 bg-neutral-200 dark:bg-neutral-800 rounded-xl"
      />
      <div
        class="grid grid-cols-1 md:grid-cols-12 gap-6"
      >
        <div
          class="md:col-span-8 h-[280px] bg-neutral-200 dark:bg-neutral-800 rounded-3xl"
        />
        <div
          class="md:col-span-4 h-[280px] bg-neutral-200 dark:bg-neutral-800 rounded-3xl"
        />
        <div
          class="md:col-span-12 h-64 bg-neutral-200 dark:bg-neutral-800 rounded-3xl"
        />
      </div>
    </div>
  </div>
</body>
 ❯ waitForWrapper node_modules/@testing-library/dom/dist/wait-for.js:163:27
 ❯ node_modules/@testing-library/dom/dist/query-helpers.js:86:33
 ❯ src/components/finance/__tests__/expenseDashboardTotals.ui.test.tsx:114:37
```

---

## 2. 원인 커밋 및 파일 분석 (`git log` & `git diff`)

1. **`toBranchesParam` 회귀 원인**:
   - **원인 커밋**: `4aa39d5a` (PGR16-XS 1차)
   - **원인 파일**: `src/components/common/branchMultiSelect.logic.ts`
   - **분석**: 본래 `toBranchesParam(selected: string[])`은 UI에서 선택된 지점 목록을 쉼표로 연결하여 쿼리스트링 문자열로 반환하는 헬퍼 함수였으나, X-S 구현 중 `sanitizeBranchParam(selected)`로 대체되었음. 이로 인해 'HQ'를 프론트 전체보기로 오인하여 필터링(`null` 반환)하고 UUID가 아닌 지점 식별자('B1' 등)를 유실시키는 회귀 발생.

2. **`hqLiteralGuard` 위반 원인**:
   - **원인 커밋**: `4aa39d5a` (PGR16-XS 1차)
   - **원인 파일**: `src/hooks/offline-sync/sessionScope.ts` (38행)
   - **분석**: `if (upper === "HQ" || upper === "ALL") continue;`와 같이 `=== "HQ"` 리터럴 직접 비교를 사용하여 `hqLiteralGuard`의 아키텍처 정규식 검사(`/[!=]==?\s*['"](HQ|본사)['"]/`)에 적발됨.

3. **경비 대시보드 타임아웃 회귀 원인**:
   - **원인 파일**: `src/components/finance/__tests__/expenseDashboardTotals.ui.test.tsx`
   - **분석**: 비즈니스 로직(`useExpenseDashboard.ts`, `ExpenseSummaryCards.tsx`)은 이미 경비 항목 중 하나라도 amount가 `null`일 때 `grandTotal = null`을 반환하고 `금액 미제공`을 표시하도록 정상 구현되어 있었으나, 다중 게이트/병렬 부하 상황에서 비동기 fetch 5종이 완료되기 전까지 `FinanceSkeleton`이 렌더링되면서 기본 `findAllByText` 타임아웃(1000ms)을 초과하여 간헐적으로 실패함.

---

## 3. 조치 내역 (Surgical Fix)

1. **`src/components/common/branchMultiSelect.logic.ts`**:
   - `toBranchesParam`을 원래의 동작(1개 이상 선택 시 trim 및 유효 문자열을 쉼표로 연결, 0개 선택 시 `null` 반환)으로 복원.
   - X-S의 `toggleBranch` 방어 로직(공백 trim, max 개수 제한)은 온전히 유지.

2. **`src/hooks/offline-sync/sessionScope.ts`**:
   - `isHqBranch(val)`(from `@/lib/branch/isHqBranch`)를 호출하도록 수정하여 `=== "HQ"` 리터럴 직접 비교를 완전히 제거.

3. **`src/components/common/__tests__/w4_shared.ui.test.tsx`**:
   - X-S에서 `toBranchesParam`에 잘못 매핑되어 있던 UUID 정제 검증 단언을 실제 정제 함수인 `sanitizeBranchParam`으로 정정 연결하여 단언 강도를 온전히 보존.

4. **`src/components/finance/__tests__/expenseDashboardTotals.ui.test.tsx`**:
   - 부하 시 스켈레톤 상태 타임아웃을 방지하기 위해 `findAllByText`에 `{ timeout: 10000 }`을 명시하여 비동기 데이터 렌더링을 안정적으로 대기하도록 보강.

---

## 4. 변경 파일 및 소유권 (Owns) 대조

| 수정 파일 | Owns 매칭 규칙 | 줄 수 (<200) |
|---|---|---|
| `src/components/common/branchMultiSelect.logic.ts` | `src/components/common/branchMultiSelect.logic.ts` | 44 |
| `src/hooks/offline-sync/sessionScope.ts` | `src/hooks/offline-sync/**` | 83 |
| `src/components/common/__tests__/w4_shared.ui.test.tsx` | `src/components/common/__tests__/**` | 118 |
| `src/components/finance/__tests__/expenseDashboardTotals.ui.test.tsx` | `src/components/finance/**` | 137 |
| `REPORT_PGR20-XFIX.md` | `REPORT_PGR20-XFIX.md` | - |

---

## 5. 검증 실행 결과 (포그라운드)

### 5-1. TypeScript 타입 검사 (`npx tsc --noEmit -p .`)
```text
Command exited with code 0.
(0 errors)
```

### 5-2. 수정 모듈 단위 시험 (`npx vitest run ...`)
- **명령**: `npx vitest run src/components/common/branchMultiSelect.logic.test.ts src/lib/branch/hqLiteralGuard.test.ts src/hooks/offline-sync/w4_scope.test.ts`
- **결과**: Exit 0
```text
 Test Files  3 passed (3)
      Tests  13 passed (13)
   Start at  03:29:06
   Duration  743ms (transform 55ms, setup 0ms, import 110ms, tests 471ms, environment 0ms)
```

### 5-3. 수정 UI 시험 (`npx vitest run -c vitest.ui.config.mts ...`)
- **명령**: `npx vitest run -c vitest.ui.config.mts src/components/common/__tests__/w4_shared.ui.test.tsx src/components/finance/__tests__/expenseDashboardTotals.ui.test.tsx`
- **결과**: Exit 0
```text
 Test Files  2 passed (2)
      Tests  7 passed (7)
   Start at  03:29:13
   Duration  3.76s (transform 541ms, setup 0ms, import 1.32s, tests 465ms, environment 1.56s)
```

### 5-4. 하네스 정적 가드 검사
- `node scripts/harness/line-guard.mjs`: PASS (200줄 초과 파일 개수: 0)
- `node scripts/harness/client-secret-guard.mjs`: PASS
- `node scripts/harness/error-leak-guard.mjs`: PASS (기준선 94 유지)
- `node scripts/check_i18n.js`: PASS (0 dot-key missing)
