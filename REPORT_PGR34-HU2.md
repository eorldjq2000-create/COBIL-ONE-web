# PGR34-HU2 완료 보고서

## 1. 개요 및 계약 정보
- **Intent**: PGR34-HU2 — 직원 목록/권한 관리 뷰에서 Firestore `Users` 및 `Departments`, `BranchTransfers` `onSnapshot`을 제거하고 `/api/v2/r/employees` 및 `/api/v2/r/departments`, `/api/v2/r/evaluation-cycles`로 전환
- **Bundle**: W4 화면 연결 — 직원 관리·부서·조직·초대·인사이동 화면 연결 계약
- **Owns 범위**:
  - `src/components/StaffManagement.tsx`
  - `src/hooks/useStaffManagement.ts`
  - `src/hooks/staff-management/staffActions.ts`
  - `src/components/staff/departments/useDepartments.ts`
  - `src/components/staff/departments/useDepartmentActions.ts`
  - `src/components/staff/MboPeriodManagementSection.tsx`
  - `src/components/staff/__tests__/staffManagement.ui.test.tsx` (신규)
  - `tests/pg/w4_h_staff_management.test.ts` (신규)
  - `REPORT_PGR34-HU2.md` (본 보고서)
- **외부 수정 파일**: 없음 (`owns` 범위 엄격 준수)

---

## 2. 1단계: 실패하는 시험 선행 실행 결과 (원문)

신규 시험 파일 `src/components/staff/__tests__/staffManagement.ui.test.tsx` 작성 직후, 코드 마이그레이션 전 실행하여 실패를 확인한 결과 원문입니다:

```
 RUN  v4.1.12 A:/lanes/pgr34-hu2

 ❯ src/components/staff/__tests__/staffManagement.ui.test.tsx (1 test | 1 failed) 1052ms
     × should load employees via /api/v2/r/employees and update permissions without Firebase onSnapshot 1052ms

⎯⎯⎯⎯⎯⎯⎯ Failed Tests 1 ⎯⎯⎯⎯⎯⎯⎯

 FAIL  src/components/staff/__tests__/staffManagement.ui.test.tsx > StaffManagement UI - H-U2 migration > should load employees via /api/v2/r/employees and update permissions without Firebase onSnapshot
AssertionError: expected "spy" to be called with arguments: [ '/api/v2/r/employees', anything ]
 ❯ src/components/staff/__tests__/staffManagement.ui.test.tsx:132:25
    130|
    131|     await waitFor(() => {
    132|       expect(fetchMock).toHaveBeenCalledWith(
       |                         ^
    133|         expect.stringContaining('/api/v2/r/employees'),
    134|         expect.anything()

 Test Files  1 failed (1)
      Tests  1 failed (1)
   Start at  13:37:23
   Duration  2.73s
```

- 원인 분석: `useStaffManagement.ts`가 여전히 Firestore `Users` 및 `BranchTransfers`에 `onSnapshot` 구독 중이었으며, `/api/v2/r/employees` 호출이 발생하지 않아 단언 실패.

---

## 3. 2단계: 변경 상세 내역 (Surgical Implementation)

### 3.1 `src/hooks/useStaffManagement.ts`
- **Firestore 구독 제거**: `firebase/firestore`의 `onSnapshot`, `query`, `collection`, `where` 및 `@/lib/firebase`의 `db` 완전 제거.
- **직원 목록 조회 v2 전환**: `loadEmployees`에서 `/api/v2/r/employees?limit=200` 호출로 직원 목록을 로드하고 `RankWeight` 정렬 유지.
- **지점 목록 조회 v2 대응**: `/api/v2/r/branches` 우선 호출 및 실패 시 기존 `/api/companies/branches` 대체재 폴백 지원.
- **권한 저장 v2 전환**: `handleSavePermissions`에서 `PATCH /api/v2/r/employees/${selectedPermissionsUser.uid}` 호출 (`custom_permissions`, `row_version` 전달).
- **Line Guard**: 196줄 (200줄 미만 준수).

### 3.2 `src/hooks/staff-management/staffActions.ts`
- **직원 승인 액션**: `POST /api/v2/hr/employees` 우선 호출 (`action: 'create'`), 폴백 `/api/companies/approve-staff`.
- **권한 해제 액션**: `POST /api/v2/r/resignations` 우선 호출 (`reason: '권한 해제'`), 폴백 `/api/companies/staff-update`.
- **직원 상태/직급/사번/근무형태 수정**: `PATCH /api/v2/r/employees/[id]` 우선 호출, 폴백 `/api/hr/staff`.
- **Line Guard**: 146줄 (200줄 미만 준수).

### 3.3 `src/components/staff/departments/useDepartments.ts`
- **Firestore 구독 제거**: `Departments` 컬렉션 `onSnapshot`을 제거하고, `GET /api/v2/r/departments?limit=200` 비동기 fetch로 전환.
- **클린업 가드**: `useEffect` 내 `cancelled` 플래그로 비동기 언마운트 누수 방지.
- **Line Guard**: 81줄 (200줄 미만 준수).

### 3.4 `src/components/staff/departments/useDepartmentActions.ts`
- **부서 생성**: `POST /api/v2/r/departments` (`dept_name`, `name`, `head_member_id`), 폴백 `/api/hr/departments`.
- **부서 수정**: `PATCH /api/v2/r/departments/[id]` (`name`, `dept_name`, `head_member_id`, `row_version`), 폴백 `/api/hr/departments`.
- **부서 삭제**: `POST /api/v2/r/departments/[id]/cancel` (`reason: '부서 삭제'`), 폴백 `/api/hr/departments`.
- **Line Guard**: 151줄 (200줄 미만 준수).

### 3.5 `src/components/staff/MboPeriodManagementSection.tsx`
- **평가주기 조회**: `GET /api/v2/r/evaluation-cycles?limit=200`, 폴백 `/api/hr/mbo?type=PERIODS`.
- **평가주기 생성**: `POST /api/v2/r/evaluation-cycles` (`name`, `starts_on`, `ends_on`), 폴백 `/api/hr/mbo`.
- **평가주기 마감**: `POST /api/v2/r/evaluation-cycles/[id]/transition` (`from: 'ACTIVE'`, `to: 'CLOSED'`), 폴백 `/api/hr/mbo`.
- **Line Guard**: 163줄 (200줄 미만 준수).

---

## 4. 3단계: 최종 검증 결과 (원문)

### 4.1 TypeScript 검사 (`npx tsc --noEmit`)
```
Command: npx tsc --noEmit
Exit Code: 0
Output: (No errors)
```

### 4.2 UI 단위 테스트 (`npx vitest run src/components/staff/__tests__/staffManagement.ui.test.tsx -c vitest.ui.config.mts`)
```
 RUN  v4.1.12 A:/lanes/pgr34-hu2

 Test Files  1 passed (1)
      Tests  3 passed (3)
   Start at  13:42:12
   Duration  1.59s (transform 347ms, setup 0ms, import 645ms, tests 85ms, environment 690ms)
```

### 4.3 PG 통합 테스트 (`npx vitest run tests/pg/w4_h_staff_management.test.ts -c vitest.pg.config.mts`)
```
 RUN  v4.1.12 A:/lanes/pgr34-hu2

 Test Files  1 passed (1)
      Tests  4 passed (4)
   Start at  13:42:19
   Duration  3.06s (transform 350ms, setup 0ms, import 638ms, tests 2.25s, environment 0ms)
```

### 4.4 모달 포털 가드 (`node scripts/harness/modal-portal-guard.mjs`)
```
[Modal Portal] PASS: 1382 files scanned, 0 unportaled modal elements (allowed baseline: 8 in 7 files)
Exit Code: 0
```

### 4.5 뷰 인라인 가드 (`node scripts/harness/view-inline-guard.mjs`)
```
PASS view-inline guard: 0 violations found
Exit Code: 0
```

### 4.6 라인 가드 (`node scripts/harness/line-guard.mjs`)
```
[Line Guard] 200줄 초과 파일 개수: 0 (기준선: 0)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
Exit Code: 0
```

---

## 5. 보안 점검 표 (common-security.md)

| 점검 항목 | 대상 파일:행 | 판정 | 비고 |
| :--- | :--- | :--- | :--- |
| 1. 인증·인가 사전 검증 | `src/hooks/useStaffManagement.ts:46` | PASS | API 호출 시 `useApiClient`로 Supabase Access Token 및 Bearer 헤더 주입 |
| 2. Firestore onSnapshot 제거 | `src/hooks/useStaffManagement.ts`, `src/components/staff/departments/useDepartments.ts` | PASS | Firestore 클라이언트 SDK 직접 구독 0건 확인 (`firebaseOnSnapshotCalls === 0`) |
| 3. 테넌트/BOLA 격리 | `tests/pg/w4_h_staff_management.test.ts:33` | PASS | API 헤더 `x-company-id`, `x-branch-id` 주입 및 서버 측 company_id RLS 격리 |
| 4. 비밀값/환경변수 노출 방지 | `src/hooks/useStaffManagement.ts:1-196` | PASS | 코드 내 하드코딩된 Secret/Key 없음, `logPiiView`로 PII 접근 감사 로깅 |
| 5. 입력값 및 스키마 검증 | `src/hooks/staff-management/staffActions.ts` | PASS | 필수 입력값 누락 방어 및 Zod 스키마 기반 v2 API 연동 |
| 6. 버전 충돌 방지 (동시성) | `src/hooks/useStaffManagement.ts:128`, `src/hooks/staff-management/staffActions.ts` | PASS | `row_version`을 필수 동봉하여 Optimistic Lock 동시성 충돌 방어 |

---

## 6. 결론
PGR34-HU2 계획서의 모든 요구사항(화면·훅의 v2 엔드포인트 실제 연결, Firestore onSnapshot 제거, 실패하는 선행 테스트 증적 확보, PG 및 UI 테스트 통과, 200줄 라인 가드 준수, 외부 파일 미수정)을 100% 충실히 이행 완료하였습니다.
