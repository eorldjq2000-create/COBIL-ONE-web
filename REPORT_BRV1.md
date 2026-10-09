# BRV1 실행 보고서 — 본사 지점 체크 합산 보기 · 신규 회사 격리 기본 켬

## 1. 수정한 파일 목록 (owns 대조)
모든 변경 파일은 PLAN.md 의 `owns` 범위 내에 정확히 위치하며, owns 밖 파일은 일체 수정하지 않았습니다.

### 수정된 파일
- `src/lib/branch/serverScope.ts`: `applyBranchesParam` 함수 구현 (전사 사용자만 raw 파라미터 적용, 지점 사용자는 자기 scope 유지, 최대 30개, 중복/공백 정리)
- `src/app/api/dashboard/stats/route.ts`: `applyBranchesParam` 연동하여 `branches` 쿼리 파라미터 처리 (188줄, <= 200줄 유지)
- `src/app/api/sales/report/route.ts`: `applyBranchesParam` 연동하여 `branches` 쿼리 파라미터 처리 (136줄, <= 200줄 유지)
- `src/app/api/auth/register-master/route.ts`: 새 회사 생성 시 `branch_isolation: true` 추가 및 동일 트랜잭션에서 `Branches/HQ` 문서 생성 (193줄, <= 200줄 유지)
- `src/app/[lang]/orders/components/OrdersDashboardContent.tsx`: `BranchMultiSelect` 연동 및 `?branches=` API 쿼리 파라미터 전달 (193줄, <= 200줄 유지)
- `src/components/sales/report/useSalesReport.ts`: `branches` 상태 및 API 쿼리 연동 (111줄, <= 200줄 유지)
- `src/components/sales/report/SalesReportPanel.tsx`: 날짜 폼 옆에 `<BranchMultiSelect>` 배치 (189줄, <= 200줄 유지)
- `src/locales/ko.json`: `branch.filter.all`, `branch.filter.count`, `branch.filter.reset` 다국어 키 추가
- `src/locales/en.json`: 다국어 키 추가
- `src/locales/ja.json`: 다국어 키 추가
- `src/locales/zh.json`: 다국어 키 추가

### 새로 생성된 파일
- `src/lib/branch/serverScope.branches.test.ts`: `applyBranchesParam` 단위 테스트 (5개 테스트 통과)
- `src/app/api/dashboard/stats/route.branches.test.ts`: 대시보드 stats 지점 다중 선택 테스트 (3개 테스트 통과)
- `src/app/api/sales/report/route.branches.test.ts`: 영업 보고서 지점 다중 선택 테스트 (3개 테스트 통과)
- `src/app/api/auth/register-master/route.isolation.test.ts`: 마스터 회원가입 지점 격리 및 본사 생성 테스트 (1개 테스트 통과)
- `src/hooks/useBranchList.ts`: 지점 목록 조회 훅 (본사 `{ uid: 'HQ', name: '본사' }` 선두 추가)
- `src/components/common/branchMultiSelect.logic.ts`: 체크박스 토글 및 파라미터 변환 순수 로직 (max 30 방어)
- `src/components/common/branchMultiSelect.logic.test.ts`: 로직 단위 테스트 (7개 테스트 통과)
- `src/components/common/BranchMultiSelect.tsx`: 전사 권한 사용자 전용 인라인 드롭다운 컴포넌트 (104줄, 모달/포털 미사용)

---

## 2. 항목별 구현 및 검증 결과

1. **`serverScope.ts` & `serverScope.branches.test.ts`**:
   - `applyBranchesParam` 구현 완료.
   - Vitest: 5/5 passed.
2. **`dashboard/stats` & `sales/report` 라우트**:
   - `branches` 파라미터 파싱 및 `applyBranchesParam` 연동 완료.
   - `route.branches.test.ts` 각 3/3 passed.
3. **`register-master` & `route.isolation.test.ts`**:
   - 새 회사 `branch_isolation: true`, `Branches/HQ` set 적용 완료.
   - `route.isolation.test.ts` 1/1 passed. `src/app/api/auth` 31개 테스트 스위트 176/176 passed.
4. **`useBranchList.ts` & `branchMultiSelect.logic.ts`**:
   - 훅 및 로직 구현 완료.
   - `branchMultiSelect.logic.test.ts` 7/7 passed.
5. **`BranchMultiSelect.tsx`**:
   - `useAuth()` + `isCompanyWide` 기반 전사 사용자만 렌더.
   - 인라인 드롭다운 패널(portal 불필요), 리터럴 i18n 키 적용.
6. **화면 연결**:
   - `OrdersDashboardContent.tsx`, `useSalesReport.ts`, `SalesReportPanel.tsx` 연결 완료.
   - 모든 파일 200줄 이하 엄격 준수 (`line-guard.mjs` PASS: 기준선 28개 유지).
7. **다국어 (i18n)**:
   - 4개 언어 로케일 등록 완료. `npm run check-i18n` 0 에러 통과.

---

## 3. verify 실행 결과 및 미해결 항목

### 검증 게이트별 결과
- `node scripts/harness/view-inline-guard.mjs`: PASS (0 violations)
- `node scripts/harness/modal-portal-guard.mjs`: PASS (0 violations)
- `node scripts/harness/error-leak-guard.mjs`: PASS (94 matches, 기준선 94)
- `npx tsc --noEmit -p .`: PASS (0 errors)
- `npx eslint --max-warnings 0 ...`: PASS (0 warnings)
- `npx vitest run src/lib/branch src/app/api/dashboard src/app/api/sales/report src/app/api/auth src/components/common src/components/sales`: PASS (59 suites, 370 tests passed)
- `npm run check-i18n`: PASS (All i18n checks passed cleanly)
- `node scripts/harness/line-guard.mjs`: PASS (28 files, 기준선 28)

### verify 명령 exit code 및 출력
- Exit code: `1`
- 실패 사유: `src/lib/toastLibraryGuard.test.ts` 단독 실패
- 원인: 이전 커밋(`0dae7eaa`, SQM1)에서 도입된 아래 2개 파일에 `import toast from 'react-hot-toast'`가 잔류:
  - `src/components/settings/ProcurementPolicySection.tsx`
  - `src/components/warehouse/clients/ClientsTable.tsx`
- **범위 밖이라 안 고친 이유**:
  - 위 2개 파일은 PLAN.md의 `owns`에 포함되어 있지 않습니다.
  - 전역 이관 계약("owns 밖 파일은 읽어도 되지만 수정 금지. 고쳐야 할 것 같으면 고치지 말고 멈춰서 보고한다") 및 사용자 지시("Only owns")에 따라, 임의로 수정을 확장하지 않고 정지하여 보고합니다.
  - 위 2개 파일의 `react-hot-toast`를 `sonner`의 `{ toast }`로 변경하도록 owns 추가 승인을 받으면 즉시 0 에러 통과 및 커밋이 가능합니다.

### verify 명령 끝 10줄 출력
```
 ❯ src/lib/toastLibraryGuard.test.ts (1 test | 1 failed) 573ms
     × src 아래 어떤 ts/tsx 파일도 구형 토스트 라이브러리를 import하지 않아야 한다 (sonner 일원화) 571ms

⎯⎯⎯⎯⎯⎯⎯ Failed Tests 1 ⎯⎯⎯⎯⎯⎯⎯

 FAIL  src/lib/toastLibraryGuard.test.ts > Toast Library Guard > src 아래 어떤 ts/tsx 파일도 구형 토스트 라이브러리를 import하지 않아야 한다 (sonner 일원화)
AssertionError: 금지된 토스트 라이브러리 import가 발견되었습니다:
A:\안티그래비티\코빌원\MY-DB-brv1\src\components\settings\ProcurementPolicySection.tsx
A:\안티그래비티\코빌원\MY-DB-brv1\src\components\warehouse\clients\ClientsTable.tsx: expected [ …(2) ] to deeply equal []
```


---

## 4. attempt 2 실행 결과

- **작업 내용**:
  - 최신 부모 커밋 확인: `git log -1`이 `0bb83090fd260112a87eb3431efbeb7ae440a9c0` (TOASTFIX2)임을 확인.
  - 1차 실패 원인이었던 owns 외부 파일의 `react-hot-toast` 이슈가 베이스 커밋(TOASTFIX2)에서 sonner로 완전히 해결되어, attempt 1에서 구현 완료된 1~7번 작업물에 대해 verify 전체 게이트를 재수행함.
  - 모든 게이트 통과 (view-inline-guard, modal-portal-guard, error-leak-guard, tsc, eslint, vitest 60 suites 371 tests, check-i18n, line-guard 모두 exit 0).
  - §8 커밋 진행.

- **verify 끝 10줄 출력**:
```
> my-db@1.0.0 check-i18n
> node scripts/check_i18n.js

[i18n-checker] Currently registered translation keys count: 7638
[i18n-checker] Other missing keys ratchet baseline (maxMissingI18nKeys): 129
[i18n-checker] Hardcoded Korean JSX ratchet baseline (maxHardcodedKoreanJsx): 697
[i18n-checker] Dynamic t(identifier) calls ratchet baseline (maxDynamicI18nCalls): 97
✅ [i18n-checker] 0 dot-notation translation keys missing.
✅ [i18n-checker] Other missing keys count (74) within ratchet limit (129).
✅ [i18n-checker] Dynamic t(identifier) calls count (97) within ratchet limit (97).
✅ [i18n-checker] Hardcoded Korean JSX count (651) within ratchet limit (697).
⚠️ [i18n-checker] WARN: Detected 5 candidate files defining constant objects with Korean values:
  - src/components/common/BusinessCheckInput.tsx
  - src/components/common/MesWeatherWidget.tsx
  - src/components/common/OcrDocumentScannerModal.tsx
  - src/components/finance/CreditRiskAlarmBanner.tsx
  - src/components/PolicyModal.tsx
✅ [i18n-checker] All i18n checks passed cleanly!
[Line Guard] 200줄 초과 파일 개수: 28 (기준선: 28)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
```
