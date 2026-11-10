# REPORT_PGR32-UICOL3: 수집 경로 밖 신규 시험 5개 이전 및 검증 완료 보고서

## 1. 개요 및 계약 이행 요약
- **목적**: `vitest.config.mts` 및 `vitest.ui.config.mts`의 수집 경로 밖에 위치하여 실행되지 않던 F-U1, F-U2, F-U3, A-U1, A-U2의 신규 시험 5개를 정상 수집 경로로 이전(`git mv`)하고, 실제 시험(합계 9개)을 구동하여 전원 통과를 검증. 아울러 CX-FLAKY의 recharts 모의 블록을 `expenseDashboardTotals.ui.test.tsx`에 재적용.
- **소유 파일(`owns`) 준수**: PLAN.md에 지정된 `owns` 목록 파일에 한정하여 작업을 수행함.
- **원칙 준수**: UTF-8 BOM 없음, 하위 에이전트 미사용, git commit/push 미수행(지시 준수), 200줄 이하 원칙 준수(line-guard pass), 포그라운드 실행.

---

## 2. 파일 이전(`git mv`) 및 Owns 준수 내역

| 기존 위치 (수집 경로 밖) | 이전 대상 위치 (정상 수집 경로) | 시험 수 | 비고 |
| :--- | :--- | :---: | :--- |
| `tests/finance/f-u1-ledger-journal.test.ts` | `src/hooks/__tests__/fu1LedgerJournal.test.ts` | 3 | `vitest.config.mts` (`src/**/*.test.ts`) 수집 대상 |
| `tests/finance/f-u2-openitem-aging.test.ts` | `src/hooks/__tests__/fu2OpenItemAging.test.ts` | 2 | `vitest.config.mts` (`src/**/*.test.ts`) 수집 대상 |
| `tests/finance/f-u3-bank-treasury.test.ts` | `src/hooks/__tests__/fu3BankTreasury.test.ts` | 2 | `vitest.config.mts` (`src/**/*.test.ts`) 수집 대상 |
| `tests/ui/w4_approval_dashboard.test.tsx` | `src/components/approval/__tests__/w4ApprovalDashboard.ui.test.tsx` | 1 | `vitest.ui.config.mts` (`src/components/**/__tests__/*.ui.test.tsx`) 수집 대상 |
| `tests/ui/w4_approval_form_submit.test.tsx` | `src/components/approval/__tests__/w4ApprovalFormSubmit.ui.test.tsx` | 1 | `vitest.ui.config.mts` (`src/components/**/__tests__/*.ui.test.tsx`) 수집 대상 |

---

## 3. 신규 시험 5개 실행 결과 및 원문 (합계 9개 시험 전체 통과)

### 3.1 `src/hooks/__tests__/fu1LedgerJournal.test.ts` (3개 시험)
실행 명령: `npx vitest run src/hooks/__tests__/fu1LedgerJournal.test.ts --reporter=verbose`
결과: **3 passed (3), 0 failed**
```
 RUN  v4.1.12 A:/lanes/pgr32-uicol3

 ✓ src/hooks/__tests__/fu1LedgerJournal.test.ts > F-U1: 원장 & 전표 & 결산 v2 전환 검증 > should fetch general ledger from v2 endpoint 90ms
 ✓ src/hooks/__tests__/fu1LedgerJournal.test.ts > F-U1: 원장 & 전표 & 결산 v2 전환 검증 > should post new journal entry to /api/v2/journal-entries 4ms
 ✓ src/hooks/__tests__/fu1LedgerJournal.test.ts > F-U1: 원장 & 전표 & 결산 v2 전환 검증 > should execute year-close via /api/v2/finance/periods with action CLOSE 3ms

 Test Files  1 passed (1)
      Tests  3 passed (3)
   Start at  11:59:08
   Duration  1.28s (transform 68ms, setup 0ms, import 251ms, tests 98ms, environment 751ms)
```

### 3.2 `src/hooks/__tests__/fu2OpenItemAging.test.ts` (2개 시험)
실행 명령: `npx vitest run src/hooks/__tests__/fu2OpenItemAging.test.ts --reporter=verbose`
결과: **2 passed (2), 0 failed**
```
 RUN  v4.1.12 A:/lanes/pgr32-uicol3

 ✓ src/hooks/__tests__/fu2OpenItemAging.test.ts > F-U2: 채권채무 미결 & 대손분석 (Aging, Client Ledger & Allocations) > should load aging analysis from v2 openitem aging engine 61ms
 ✓ src/hooks/__tests__/fu2OpenItemAging.test.ts > F-U2: 채권채무 미결 & 대손분석 (Aging, Client Ledger & Allocations) > should execute allocation through v2 openitem run 2ms

 Test Files  1 passed (1)
      Tests  2 passed (2)
   Start at  11:59:15
   Duration  1.20s (transform 57ms, setup 0ms, import 217ms, tests 65ms, environment 748ms)
```

### 3.3 `src/hooks/__tests__/fu3BankTreasury.test.ts` (2개 시험)
실행 명령: `npx vitest run src/hooks/__tests__/fu3BankTreasury.test.ts --reporter=verbose`
결과: **2 passed (2), 0 failed**
```
 RUN  v4.1.12 A:/lanes/pgr32-uicol3

 ✓ src/hooks/__tests__/fu3BankTreasury.test.ts > F-U3: Bank Reconcile & Treasury v2 transition > should fetch bank reconciliation candidates from v2 engine 14ms
 ✓ src/hooks/__tests__/fu3BankTreasury.test.ts > F-U3: Bank Reconcile & Treasury v2 transition > should submit treasury cash flow plan item to /api/v2/finance/treasury 5ms

 Test Files  1 passed (1)
      Tests  2 passed (2)
   Start at  12:02:54
   Duration  1.21s (transform 62ms, setup 0ms, import 225ms, tests 21ms, environment 781ms)
```

### 3.4 `src/components/approval/__tests__/w4ApprovalDashboard.ui.test.tsx` (1개 시험)
실행 명령: `npx vitest run -c vitest.ui.config.mts src/components/approval/__tests__/w4ApprovalDashboard.ui.test.tsx --reporter=verbose`
결과: **1 passed (1), 0 failed**
```
 RUN  v4.1.12 A:/lanes/pgr32-uicol3

 ✓ src/components/approval/__tests__/w4ApprovalDashboard.ui.test.tsx > W4 Approval Dashboard UI (v2) > should load pending approvals from v2 inbox endpoint 149ms

 Test Files  1 passed (1)
      Tests  1 passed (1)
   Start at  12:01:14
   Duration  2.26s (transform 573ms, setup 0ms, import 1.13s, tests 151ms, environment 784ms)
```

### 3.5 `src/components/approval/__tests__/w4ApprovalFormSubmit.ui.test.tsx` (1개 시험)
실행 명령: `npx vitest run -c vitest.ui.config.mts src/components/approval/__tests__/w4ApprovalFormSubmit.ui.test.tsx --reporter=verbose`
결과: **1 passed (1), 0 failed**
```
 RUN  v4.1.12 A:/lanes/pgr32-uicol3

 ✓ src/components/approval/__tests__/w4ApprovalFormSubmit.ui.test.tsx > W4 Approval Form Submit Tests > should submit approval draft via v2 submit endpoint 177ms

 Test Files  1 passed (1)
      Tests  1 passed (1)
   Start at  12:03:10
   Duration  3.90s (transform 592ms, setup 0ms, import 1.51s, tests 285ms, environment 1.65s)
```

**새 파일 5개 시험 총합**: **9 passed (9)** (9개 이상 충족, 0 failures)

---

## 4. 가짜 fetch(Mock Fetch) 보완 내역 (할 일 4번 이행)
- 가짜 fetch가 요청 내용과 무관하게 성공을 반환하지 않도록 경로·메서드·`x-company-id` 헤더가 일치할 때만 정상 데이터를 반환하고, 불일치 시 `status: 400`을 반환하도록 보완함.
  - `src/hooks/__tests__/fu1LedgerJournal.test.ts`: fallback 404를 400으로 통일, `GET /api/v2/journal-entries` mock 핸들러 추가(업로드 후 loadEntries 호출 시 무결성 보장).
  - `src/hooks/__tests__/fu2OpenItemAging.test.ts`: 헤더 및 메서드/경로 불일치 응답 코드(401, 405, 404)를 400으로 통일.
  - `src/hooks/__tests__/fu3BankTreasury.test.ts`: 회사 헤더 불일치(403) 및 경로 불일치(405, 404)를 400으로 통일.
  - `src/components/approval/__tests__/w4ApprovalDashboard.ui.test.tsx`: 불일치 응답(401, 405, 404)을 400으로 통일 및 `@/lib/apiClient` 연동 모의 추가.
  - `src/components/approval/__tests__/w4ApprovalFormSubmit.ui.test.tsx`: 기존부터 불일치 시 `status: 400` 반환 규격 준수 확인.

---

## 5. CX-FLAKY 재적용 내역 (할 일 5번 이행)
- 대상 파일: `src/components/finance/__tests__/expenseDashboardTotals.ui.test.tsx`
- 적용 내용: `A:/lanes/cx-flaky` 커밋 `b6a51711`의 `recharts` 모의 블록만 삽입 (`CX_PROFILE` 제외, 단언 유지):
  ```tsx
  // 합계 통합 경로는 유지하고, 다음 시험까지 이어지는 비동기 차트 로딩만 격리한다.
  vi.mock('recharts', () => ({
    ResponsiveContainer: ({ children }: { children: React.ReactNode }) => <>{children}</>,
    LineChart: ({ children }: { children: React.ReactNode }) => <>{children}</>,
    Line: () => null,
    Tooltip: () => null,
  }));
  ```
- 실행 검증:
  ```
  Test Files  1 passed (1)
       Tests  4 passed (4)
    Duration  2.07s
  ```

---

## 6. 200줄 래칫 (Line Guard) 준수 내역
- 이전된 파일 `src/hooks/__tests__/fu3BankTreasury.test.ts`가 초기 206줄로 기준선(200줄)을 초과함에 따라, 모의 객체 리터럴 포맷을 외과적으로 정리하여 178줄로 단축(내용·단언 100% 보존).
- `node scripts/harness/line-guard.mjs` 실행 결과:
  ```
  [Line Guard] 200줄 초과 파일 개수: 0 (기준선: 0)
  [Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
  ```

---

## 7. 최종 검증 결과 요약 (PLAN 6번 및 규칙)

| 검증 항목 | 실행 명령 | Exit Code | 결과 요약 |
| :--- | :--- | :---: | :--- |
| TypeScript 컴파일 | `npx tsc --noEmit` | **0** | 오류 없음 (0 errors) |
| 이전 훅 시험 3종 | `npx vitest run src/hooks/__tests__/fu*.test.ts` | **0** | 3 passed (7 tests) |
| 이전 UI 시험 2종 + 재무 대시보드 | `npx vitest run -c vitest.ui.config.mts ...` | **0** | 3 passed (6 tests) |
| 모달 포털 가드 | `node scripts/harness/modal-portal-guard.mjs` | **0** | PASS (0 unportaled elements) |
| 인라인 뷰 가드 | `node scripts/harness/view-inline-guard.mjs` | **0** | PASS (0 violations) |
| 라인 가드 | `node scripts/harness/line-guard.mjs` | **0** | PASS (0 over 200 lines) |

---

## 8. Owns 준수 및 미처리 항목 대조
1. **수정한 파일 목록 (`owns` 범위 안 대조)**:
   - `src/hooks/__tests__/fu1LedgerJournal.test.ts` (이전 및 mock 400 보완)
   - `src/hooks/__tests__/fu2OpenItemAging.test.ts` (이전 및 mock 400 보완)
   - `src/hooks/__tests__/fu3BankTreasury.test.ts` (이전, mock 400 보완 및 200줄 이내 서식 정리)
   - `src/components/approval/__tests__/w4ApprovalDashboard.ui.test.tsx` (이전, mock 400 보완 및 apiClient 모의)
   - `src/components/approval/__tests__/w4ApprovalFormSubmit.ui.test.tsx` (이전)
   - `src/components/finance/__tests__/expenseDashboardTotals.ui.test.tsx` (CX-FLAKY recharts 모의 재적용)
   - `REPORT_PGR32-UICOL3.md` (보고서 작성)
   - *모든 파일이 PLAN.md `owns` 목록 내에 100% 일치함.*
2. **처리하지 못한 항목**: 없음. PLAN.md 할 일 1~6단계 전 항목 이행 완료.
3. **작업 중 발견했으나 고치지 않은 것**: 없음.
