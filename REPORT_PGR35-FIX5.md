# REPORT PGR35-FIX5 — 합류 레인 남은 실패 3건 정리

## 1. 개요

- **Intent**: PGR35-FIX5 — 합류 레인의 남은 실패 3건 정리:
  1. 줄 수 가드 초과(`fetchProductionData.scope.test.ts` 289줄) 시험 파일 분할
  2. 채용 지원 제출 훅 시험이 옛 업로드 흐름을 기대해 실패하던 문제 해결 (v2 업로드 의도 → PUT → 제출 흐름으로 갱신)
  3. 부서 삭제가 v2 실패 시 옛 경로로 조용히 넘어가던 대체 동작(submitDepartment) 제거 및 오류 알림 처리
- **Risk**: medium
- **Bundle**: 통합 병합 직전 합류 레인을 녹색으로 만드는 마지막 정리 3건
- **Owns 대조**:
  - [x] `src/hooks/production/fetchProductionData.scope.test.ts` (수정)
  - [x] `src/hooks/production/fetchProductionData.filter.test.ts` (신규 분할)
  - [x] `src/app/[lang]/apply/link/[token]/useApplySubmission.test.ts` (수정)
  - [x] `src/components/staff/departments/useDepartmentActions.ts` (수정)
  - [x] `src/components/staff/__tests__/staffManagement.ui.test.tsx` (수정)
  - [x] `REPORT_PGR35-FIX5.md` (보고서)

---

## 2. 작업 전 실패 상태 (Baseline)

1. **Line Guard 실패**:
   ```
   [Line Guard] 200줄 초과 파일 개수: 1 (기준선: 0)
   [Line Guard] FAIL: 200줄 초과 파일 수(1)가 기준선(0)을 초과했습니다.
   [Line Guard] 초과 파일 목록:
     - src/hooks/production/fetchProductionData.scope.test.ts (289줄)
   ```
2. **채용 지원 제출 시험 실패**:
   ```
   TypeError: resumeFile.arrayBuffer is not a function
       at Object.handleSubmit (src/app/[lang]/apply/link/[token]/useApplySubmission.ts:49:44)
   FAIL src/app/[lang]/apply/link/[token]/useApplySubmission.test.ts > useApplySubmission hook
   AssertionError: expected "vi.fn()" to be called 3 times, but got 0 times
   ```
3. **부서 삭제 시 구 경로 대체**:
   `useDepartmentActions.ts:108-110`에서 v2 cancel 실패 시 `/api/hr/departments`로 조용히 대체 폴백하던 결함 잔존.

---

## 3. 수정 내역

### 1) ① 생산데이터 지점 스코프 시험 분할 (`line-guard` 통과)
- `src/hooks/production/fetchProductionData.scope.test.ts` (140줄, 200줄 이하)
  - 기존 6개 시험 중 스코프 관련 3개 시험 보존:
    1. `:131` `'v2 경로 4개 각 1회'` (expect 6개)
    2. `:151` `'x-company-id 는 항상, x-branch-id 는 ALL 이 아닐 때만'` (expect 9개)
    3. `:277` `'company_code 없으면 null 반환, fetch 0회'` (expect 2개)
  - expect 수: 17개
- `src/hooks/production/fetchProductionData.filter.test.ts` (146줄, 200줄 이하)
  - 후처리/필터/실패 관련 3개 시험 이전:
    1. `:200` `'ALL 범위·일반 사원: 허용 지점 창고와 그 창고 주문만 남는다'` (expect 4개)
    2. `:225` `"범위 ['B1','공통']: 후처리를 건너뛴다"` (expect 3개)
    3. `:251` `'응답 실패는 빈 결과'` (expect 8개)
  - expect 수: 15개
- **expect 합계 검증**:
  - `scope.test.ts` (17개) + `filter.test.ts` (15개) = **정확히 32개** 일치.
  - 시험 본문 및 단언문 한 글자도 변경 없이 분할 완료.

### 2) ② 채용 지원 제출 시험 갱신 (`useApplySubmission.test.ts`)
- `src/app/[lang]/apply/link/[token]/useApplySubmission.test.ts` (158줄, 200줄 이하)
- `resumeFile.arrayBuffer` 모의 객체 및 `node:crypto` SHA-256 해시 검증 구성.
- 3개 테스트 케이스 구현:
  - (a) `fetch 정확히 3회`:
    1. `POST /api/v2/recruiting/public/<토큰>/upload-intent` (본문 `size_bytes`, `sha256`, `mime_type` 검증)
    2. `PUT <upload_url>` (파일 바이너리 업로드)
    3. `POST /api/v2/recruiting/public/<토큰>/submit` (`file_id`, `company_code`, `consent` 검증)
  - (b) `업로드 의도 ok:false`:
    - PUT 및 submit 호출 0회, `alert`로 오류 상태 전달.
  - (c) `PUT ok:false`:
    - submit 호출 0회, `alert`로 스토리지 업로드 실패 전달.

### 3) ③ 부서 삭제 v2 실패 시 구 경로 대체 제거 (`useDepartmentActions.ts` & UI 시험)
- `src/components/staff/departments/useDepartmentActions.ts` (139줄, 200줄 이하)
  - `handleDeleteDepartment`에서 v2 cancel 실패 시 `submitDepartment` 호출 제거.
  - 응답 본문의 `error.message` (또는 `t('부서 삭제에 실패했습니다')`)를 `toast.error`로 표시하고 조기 반환.
  - `handleSaveMembers`는 기존 그대로 유지.
- `src/components/staff/__tests__/staffManagement.ui.test.tsx` (187줄, 200줄 이하)
  - 기존 3개 시험 원형 보존.
  - 신규 시험 2개 추가:
    1. `'부서 삭제 v2 실패 시 옛 경로를 부르지 않고 오류를 보여 준다'`: cancel 실패 시 `/api/hr/departments` 호출 0회 및 `toast.error` 1회 검증.
    2. `'부서 삭제 성공'`: cancel 성공 시 `toast.success` 1회 및 `/api/hr/departments` 호출 0회 검증.
  - 추가 시험 파일 생성 없이 `staffManagement.ui.test.tsx` 내에서 187줄로 깔끔하게 완료하여 `owns` 범위 완벽 준수.

---

## 4. 검증 결과 (포그라운드 실행 로그 원문)

### 1) TypeScript 타입 체크 (`npx tsc --noEmit`)
- **Exit Code**: `0`
- **Output**: 0 errors

### 2) Vitest 단위 시험 (`npx vitest run src/hooks/production "src/app/[lang]/apply"`)
- **Exit Code**: `0`
- **Output**:
  ```
   RUN  v4.1.12 A:/lanes/pgr35-fix5

   Test Files  3 passed (3)
        Tests  9 passed (9)
     Start at  19:57:39
     Duration  318ms (transform 217ms, setup 0ms, import 313ms, tests 32ms, environment 0ms)
  ```

### 3) Vitest UI 컴포넌트 시험 (`npx vitest run -c vitest.ui.config.mts src/components/staff`)
- **Exit Code**: `0`
- **Output**:
  ```
   RUN  v4.1.12 A:/lanes/pgr35-fix5

   Test Files  1 passed (1)
        Tests  5 passed (5)
     Start at  19:57:45
     Duration  1.91s (transform 417ms, setup 0ms, import 723ms, tests 111ms, environment 836ms)
  ```

### 4) Line Guard (`node scripts/harness/line-guard.mjs`)
- **Exit Code**: `0`
- **Output**:
  ```
  [Line Guard] 200줄 초과 파일 개수: 0 (기준선: 0)
  [Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
  ```

### 5) Modal Portal Guard (`node scripts/harness/modal-portal-guard.mjs`)
- **Exit Code**: `0`
- **Output**:
  ```
  [Modal Portal] PASS: 1405 files scanned, 0 unportaled modal elements (allowed baseline: 8 in 7 files)
  ```

### 6) View Inline Guard (`node scripts/harness/view-inline-guard.mjs`)
- **Exit Code**: `0`
- **Output**:
  ```
  PASS view-inline guard: 0 violations found
  ```

### 7) UTF-8 BOM 검사
- **Exit Code**: `0`
- **Output**:
  ```
  src/hooks/production/fetchProductionData.scope.test.ts BOM: false
  src/hooks/production/fetchProductionData.filter.test.ts BOM: false
  src/app/[lang]/apply/link/[token]/useApplySubmission.test.ts BOM: false
  src/components/staff/departments/useDepartmentActions.ts BOM: false
  src/components/staff/__tests__/staffManagement.ui.test.tsx BOM: false
  ```

---

## 5. 결론 및 경계 준수 확인

1. **수정 파일 목록 (`owns` 범위 대조)**:
   - `src/hooks/production/fetchProductionData.scope.test.ts` (`owns` 일치)
   - `src/hooks/production/fetchProductionData.filter.test.ts` (`owns` 일치)
   - `src/app/[lang]/apply/link/[token]/useApplySubmission.test.ts` (`owns` 일치)
   - `src/components/staff/departments/useDepartmentActions.ts` (`owns` 일치)
   - `src/components/staff/__tests__/staffManagement.ui.test.tsx` (`owns` 일치)
   - `REPORT_PGR35-FIX5.md` (`owns` 일치)
   - `owns` 밖 수정 파일: **0건 (없음)**
2. **미처리 항목**: 없음 (0건)
3. **작업 중 발견했으나 고치지 않은 항목**: 없음
4. **커밋 상태**: 지침에 따라 커밋을 실행하지 않고 대기.
