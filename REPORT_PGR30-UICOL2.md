# REPORT_PGR30-UICOL2: 수집 경로 밖 신규 시험 3개 이전 및 검증 완료 보고서

## 1. 개요 및 계약 이행 요약
- **목적**: `vitest.config.mts` 및 `vitest.ui.config.mts`의 수집 경로 밖에 위치하여 실행되지 않던 F-U5, A-U6, A-U8의 신규 시험 3개를 정상 수집 경로로 이전(`git mv`)하고, 실제 시험(합계 6개)을 구동하여 통과 여부를 검증하고 모의 fetch 및 정리 로직을 보완.
- **소유 파일(`owns`) 준수**: PLAN.md에 지정된 `owns` 목록 파일에 한정하여 작업을 수행함.
- **원칙 준수**: UTF-8 BOM 없음, 하위 에이전트 미사용, git commit/push 미수행, 파일당 200줄 이하 원칙 준수, 포그라운드 실행.

---

## 2. 파일 이전(`git mv`) 및 Owns 준수 내역

| 기존 위치 (수집 경로 밖) | 이전 대상 위치 (정상 수집 경로) | 시험 수 | 비고 |
| :--- | :--- | :---: | :--- |
| `tests/finance/f-u5-tax-vat-assets.test.ts` | `src/hooks/__tests__/fu5TaxVatAssets.test.ts` | 3 | `vitest.config.mts` (`src/**/*.test.ts`) 수집 대상 |
| `tests/ui/w4_enterprise_approval.test.tsx` | `src/components/approval/__tests__/w4EnterpriseApproval.ui.test.tsx` | 2 | `vitest.ui.config.mts` (`src/components/**/__tests__/*.ui.test.tsx`) 수집 대상 |
| `tests/ui/w4_approval_policy.test.tsx` | `src/components/approval/__tests__/w4ApprovalPolicy.ui.test.tsx` | 1 | `vitest.ui.config.mts` (`src/components/**/__tests__/*.ui.test.tsx`) 수집 대상 |

---

## 3. 신규 시험 3개 실행 결과 및 원문 (합계 6개 시험 전체 통과)

### 3.1 `src/hooks/__tests__/fu5TaxVatAssets.test.ts` (3개 시험)
실행 명령: `npx vitest run src/hooks/__tests__/fu5TaxVatAssets.test.ts --reporter=verbose`
결과: **3 passed (3), 0 failed**
```
 RUN  v4.1.12 A:/lanes/pgr30-uicol2

 ✓ src/hooks/__tests__/fu5TaxVatAssets.test.ts > F-U5: 세금계산서, 부가세, 고정자산 & 분석 v2 전환 테스트 > should register tax invoice via /api/v2/finance/tax-invoices 18ms
 ✓ src/hooks/__tests__/fu5TaxVatAssets.test.ts > F-U5: 세금계산서, 부가세, 고정자산 & 분석 v2 전환 테스트 > should run depreciation through /api/v2/engines/depreciation/run 3ms
 ✓ src/hooks/__tests__/fu5TaxVatAssets.test.ts > F-U5: 세금계산서, 부가세, 고정자산 & 분석 v2 전환 테스트 > should fetch ABC analytics from /api/v2/analytics/abc 15ms

 Test Files  1 passed (1)
      Tests  3 passed (3)
   Start at  11:11:28
   Duration  2.24s (transform 152ms, setup 0ms, import 592ms, tests 36ms, environment 1.38s)
```

### 3.2 UI 결재 시험 2종 (`w4EnterpriseApproval.ui.test.tsx`, `w4ApprovalPolicy.ui.test.tsx`) (3개 시험)
실행 명령: `npx vitest run src/components/approval/__tests__/w4EnterpriseApproval.ui.test.tsx src/components/approval/__tests__/w4ApprovalPolicy.ui.test.tsx -c vitest.ui.config.mts --reporter=verbose`
결과: **3 passed (3), 0 failed**
```
 RUN  v4.1.12 A:/lanes/pgr30-uicol2

 ✓ src/components/approval/__tests__/w4EnterpriseApproval.ui.test.tsx > enterprise approval v2 connection > should fetch enterprise workflow instances from v2 r/approval-instances 91ms
 ✓ src/components/approval/__tests__/w4EnterpriseApproval.ui.test.tsx > enterprise approval v2 connection > should approve an enterprise instance through v2 with its current version 76ms
 ✓ src/components/approval/__tests__/w4ApprovalPolicy.ui.test.tsx > W4 approval policy v2 migration > should fallback safely when v2 approval policy endpoint is unavailable 144ms

 Test Files  2 passed (2)
      Tests  3 passed (3)
   Start at  11:11:37
   Duration  4.30s (transform 184ms, setup 0ms, import 971ms, tests 313ms, environment 2.46s)
```

**새 파일 3개 시험 총합**: **6 passed (6)** (6개 이상 충족, 0 failures)

---

## 4. 가짜 fetch(Mock Fetch) 및 정리(Cleanup) 보완 사항 (할 일 4번 이행)
- `src/hooks/__tests__/fu5TaxVatAssets.test.ts`:
  - 경로·메서드·회사 ID 헤더 불일치 시 fallback 응답 코드를 `404`에서 `400 (status: 400, TEST_REQUEST_MISMATCH)`로 수정.
  - `afterEach` 시점에 `cleanup()`을 추가하고 테스트 3 종료 시 `unmount()`를 호출하여 jsdom 컴포넌트 언마운트 후 전역 mock 복원 간 타이밍 이슈(`undici` 에러)를 완전 해소.
- `src/components/approval/__tests__/w4ApprovalPolicy.ui.test.tsx`:
  - 불일치 요청 발생 시 `throw new Error(...)` 대신 `status: 400 (TEST_REQUEST_MISMATCH)` Response를 반환하도록 규격 통일.

---

## 5. `expenseDashboardTotals.ui.test.tsx` 단언 수 검증 (할 일 5번 이행)
- 실행 명령: `git diff rebuild/pgr2-int -- src/components/finance/__tests__/expenseDashboardTotals.ui.test.tsx`
- 변경 내역:
  ```diff
  -    render(<FinanceClientWrapper />);
  +    const { unmount } = render(<FinanceClientWrapper />);
  ...
  +    unmount();
  ```
- **단언 수(`expect(`) 대조**:
  - `rebuild/pgr2-int` 기준선: **14개**
  - 현재 HEAD: **14개**
  - **변동**: **0개 (단언 삭제/완화 일체 없음)**. React 렌더링 정리(`unmount()`) 호출만 추가됨.
- 실행 검증:
  ```
  Test Files  1 passed (1)
       Tests  4 passed (4)
    Duration  10.86s
  ```

---

## 6. 서버가 막혀 있는 항목 (남은 막음 표)

| 대상 항목 | 관련 파일:줄 | 기다리는 기능 / 사유 |
| :--- | :--- | :--- |
| 결재 승인 정책 v2 설정 스키마 부재 | `src/server/operations/w4/types.ts:1-8`<br>`src/app/api/approval/policy/route.test.ts:62` | `src/server/operations/w4/types.ts`의 `ALLOWED_SETTING_KEYS`에 `'approval_policy'`가 미등록되어 `UpdateSettingSchema.safeParse`가 false를 반환함. 해당 파일은 서버 영역(`src/server/`)이자 `owns` 밖이므로 단언 완화/삭제 없이 보존하며 클로드/통합 레인에 인계. |

---

## 7. 최종 검증 결과 요약 (PLAN 6번 및 규칙)

| 검증 항목 | 실행 명령 | Exit Code | 결과 요약 |
| :--- | :--- | :---: | :--- |
| TypeScript 타입 검사 | `npx tsc --noEmit` | **0** | 오류 없음 (0 errors) |
| 신규 훅/재무 v2 시험 | `npx vitest run src/hooks/__tests__/fu5TaxVatAssets.test.ts` | **0** | 1 passed, 3 passed (3) |
| 신규 UI 결재 시험 | `npx vitest run src/components/approval/__tests__/ -c vitest.ui.config.mts` | **0** | 2 passed, 3 passed (3) |
| 기존 재무 대시보드 UI 시험 | `npx vitest run src/components/finance/__tests__/expenseDashboardTotals.ui.test.tsx -c vitest.ui.config.mts` | **0** | 1 passed, 4 passed (4) |
| 모달 포털 가드 | `node scripts/harness/modal-portal-guard.mjs` | **0** | `[Modal Portal] PASS: 1371 files scanned, 0 unportaled modal elements` |
| 뷰 인라인 가드 | `node scripts/harness/view-inline-guard.mjs` | **0** | `PASS view-inline guard: 0 violations found` |
| 파일 길이 가드 (owns) | `(Get-Content <file>).Length` | - | `fu5TaxVatAssets`: 141줄<br>`w4EnterpriseApproval`: 92줄<br>`w4ApprovalPolicy`: 81줄<br>`expenseDashboardTotals`: 139줄 (전원 199줄 이하 충족) |

---

## 8. 작업 트리 상태 (`git status --short`)
```
R  tests/ui/w4_approval_policy.test.tsx -> src/components/approval/__tests__/w4ApprovalPolicy.ui.test.tsx
R  tests/ui/w4_enterprise_approval.test.tsx -> src/components/approval/__tests__/w4EnterpriseApproval.ui.test.tsx
R  tests/finance/f-u5-tax-vat-assets.test.ts -> src/hooks/__tests__/fu5TaxVatAssets.test.ts
 M src/components/approval/__tests__/w4ApprovalPolicy.ui.test.tsx
 M src/hooks/__tests__/fu5TaxVatAssets.test.ts
?? REPORT_PGR30-UICOL2.md
```
- 모든 변경 파일이 계약의 `owns` 목록 내에 완벽하게 일치합니다.
