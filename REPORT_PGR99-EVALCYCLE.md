# REPORT: PGR99-EVALCYCLE

## 1. 작업 요약
- **목적**: evaluation-cycles 자원에 `initialStatus` 및 `transitions`를 추가하여 평가기간 상태 전이(ACTIVE -> CLOSED)를 활성화하고, 화면의 구 Firestore API(`/api/hr/mbo`) 폴백을 제거함. 모바일 결재 배지를 v2 결재함 인박스 API로 마이그레이션.
- **소유 파일(`owns`) 전수 수정 및 검증 완료**:
  - `src/server/resources/domains/hr_approval_hr2.ts`
  - `src/components/staff/MboPeriodManagementSection.tsx`
  - `tests/pg/w4_h_staff_management.test.ts`
  - `src/components/staff/__tests__/staffManagement.ui.test.tsx`
  - `src/app/[lang]/mobile/dashboard/components/MobileErpGrid.tsx`
  - `src/app/[lang]/mobile/dashboard/__tests__/mobileDashboard.ui.test.tsx`
  - `REPORT_PGR99-EVALCYCLE.md`

---

## 2. §0 실패 시험 사전 확인 내역

1. **`tests/pg/w4_h_staff_management.test.ts`**:
   - `evaluation cycle 은 ACTIVE 로 생기고 CLOSED 로만 마감된다`
   - 실패 출력:
     ```
     FAIL tests/pg/w4_h_staff_management.test.ts
     AssertionError: expected 'DRAFT' to be 'ACTIVE' // Object.is equality
     Expected: "ACTIVE"
     Received: "DRAFT"
     ```
   - 사유: `evaluationCyclesResource`에 `initialStatus`가 없어 기본값 `DRAFT`로 생성됨.

2. **`src/components/staff/__tests__/staffManagement.ui.test.tsx`**:
   - `v2 평가기간 조회가 실패해도 옛 /api/hr/mbo 로 가지 않는다`
   - 실패 출력:
     ```
     FAIL src/components/staff/__tests__/staffManagement.ui.test.tsx
     AssertionError: expected true to be false // Object.is equality
     - false
     + true
     ```
   - 사유: v2 evaluation-cycles 조회가 500 에러를 반환하자 MboPeriodManagementSection이 `/api/hr/mbo?type=PERIODS`로 폴백 호출함.

3. **`src/app/[lang]/mobile/dashboard/__tests__/mobileDashboard.ui.test.tsx`**:
   - `v2 결재함 행 수가 결재 배지에 보이고 옛 결재 라우트는 부르지 않는다`
   - 실패 출력:
     ```
     FAIL src/app/[lang]/mobile/dashboard/__tests__/mobileDashboard.ui.test.tsx
     TestingLibraryElementError: Unable to find an element with the text: 3.
     ```
   - 사유: MobileErpGrid가 구 `/api/approval/docs`를 호출하고 v2 inbox를 호출하지 않아 배지에 카운트가 표시되지 않음.

---

## 3. §2 화면 폴백 제거 및 grep 검증
- `MboPeriodManagementSection.tsx`:
  - `fetchPeriods`: 구 `/api/hr/mbo?type=PERIODS` 폴백 블록 제거, 실패 시 `toast.error(t("오류가 발생했습니다."))` 처리.
  - `handleCreatePeriod`: 구 `/api/hr/mbo` `CREATE_PERIOD` 폴백 블록 제거.
  - `handleClosePeriod`: 구 `/api/hr/mbo` `CLOSE_PERIOD` 폴백 블록 제거.
  - `let res` -> `const res` 전환.
- **grep 결과**:
  ```
  Select-String -Pattern "/api/hr/mbo" -Path src/components/staff/MboPeriodManagementSection.tsx
  -> 0 건 검출
  ```

---

## 4. §4 모바일 결재 배지 마이그레이션
- `MobileErpGrid.tsx`:
  - 구 `/api/approval/docs` 호출 및 month 계산 코드 삭제.
  - `v2Fetch` 기반 `GET /api/v2/engines/approval/inbox` 호출로 전환 (인증 헤더 자동 부여 및 내 차례 문서 행 수 집계).
  - 언마운트 취소 가드(`alive = false`) 적용 및 의존성 배열 `[appUser?.company_code, appUser?.uid]` 최적화.

---

## 5. verify 검증 실행 결과

1. `npx tsc --noEmit -p .`
   - **결과**: exit code 0 (타입 오류 0건)
2. `npx vitest run -c vitest.ui.config.mts src/components/staff src/components/hr src/app/[lang]/mobile`
   - **결과**: 13 test files passed (13), 55 tests passed (55), exit code 0
3. `npx vitest run -c vitest.pg.config.mts tests/pg/w4_h_staff_management.test.ts`
   - **결과**: 1 test file passed (1), 5 tests passed (5), exit code 0
4. `node scripts/harness/line-guard.mjs`
   - **결과**: PASS (0 files over 200 lines, baseline: 0)
5. `node scripts/harness/firebase-ratchet.mjs`
   - **결과**: PASS (831 <= 902)
6. `node scripts/harness/direct-fetch-ratchet.mjs`
   - **결과**: PASS (107 <= 129)
7. `node scripts/harness/view-inline-guard.mjs`
   - **결과**: PASS (0 violations found)
8. `node scripts/harness/modal-portal-guard.mjs`
   - **결과**: PASS (0 unportaled modal elements)
9. `npm run check-i18n`
   - **결과**: exit code 0
10. `npm run lint`
    - **결과**: exit code 0 (`[lint-flat] errors=0 warnings=220 max=220`)
