# REPORT PGR35-FIX4 — 부서 자원 실제 결함 수정 및 등록부 시험 정상화

## 1. 개요
- **의도**: H-S가 등록한 부서 자원(`departments`, 테이블 `app.org_unit`)이 실제 DB 표에 없는 `dept_name` 열을 사용하고 시험 내에서 `ALTER TABLE`로 임의 열을 생성하거나 등록부 시험에서 제외 필터를 걸어 결함을 숨기던 문제를 정상화.
- **수정 요약**:
  1. 부서 자원(`departments`) 스키마에서 `dept_name` 제거, `name` 필수(`f.rtext(200)`), `code` 선택(생략 시 `beforeInsert` 자동 생성), `parent_id`·`head_member_id` nullable uuid 적용.
  2. 부서 자원을 1절(조직)에 맞게 `master.ts`로 이전(`masterResources`에 포함)하고 `hr_approval_hr1.ts` 묶음에서 제외. `src/server/resources/index.ts` 재수출 경로 갱신.
  3. 화면(`useDepartmentActions.ts`)에서 `dept_name` 전송 제거 및 v2 실패 시 구 API(`/api/hr/departments`) 조용한 폴백 제거, 사용자 오류 알림(`toast.error`)으로 처리.
  4. 가려진 시험 원상복구(`pgr3_7_registry.test.ts` 11cb09b0 복원, `w4_h_server_departments.test.ts` `ALTER TABLE` 제거) 및 신규 자원 계약 테스트(`tests/pg/w4_departments_resource.test.ts`) 6개 케이스 구축.
  5. `pgr3_z_registry.test.ts` 기대 자원 수 238개 및 2~31절 밖 등록 테이블에 `org_unit` 정규 반영.

---

## 2. 작업 전 실패 재현 (Step 1 복원 직후)

`tests/pg/pgr3_7_registry.test.ts` 제외 필터 제거 및 `tests/pg/w4_h_server_departments.test.ts` `ALTER TABLE` 제거 후 실행 결과:

```
Test Files  2 failed (2)
Tests  4 failed | 7 passed (11)

FAIL  tests/pg/pgr3_7_registry.test.ts > PGR3-7: 인사·결재 등록 전수 검사 > ⓐ 지도 21·23절 테이블 = 등록 ∪ 제외, 이름 중복 0, resourceType
AssertionError: expected [ 'application', …(26) ] to deeply equal [ 'application', …(25) ]
+   "org_unit"

FAIL  tests/pg/pgr3_7_registry.test.ts > PGR3-7: 인사·결재 등록 전수 검사 > ⓑ 테이블 실존 · ⓒ 스키마 키/목록/필터/숨김/상태/날짜 열 실존
AssertionError: org_unit.dept_name: expected false to be true // Object.is equality
- true
+ false

FAIL  tests/pg/pgr3_7_registry.test.ts > PGR3-7: 인사·결재 등록 전수 검사 > ⓔ 필수 키 = NOT NULL·기본값 없는 열(서버 공급 제외), 쓰기 가능 자원만
AssertionError: org_unit: expected [] to deeply equal [ 'code', 'name' ]
- [ "code", "name" ]
+ []

FAIL  tests/pg/w4_h_server_departments.test.ts > W4 H server departments and recruiting resolve / staff invites import > should register departments resource and manage department CRUD via /api/v2/r/departments
AssertionError: expected undefined to be '개발팀' // Object.is equality
- Expected: "개발팀"
+ Received: undefined
```

---

## 3. 수정 내역

### 1) 부서 자원 이전 및 스키마 정상화
- **`src/server/resources/domains/hr_approval_hr1.ts`**:
  - `departmentCreate`, `departmentsResource` 정의 제거
  - `hrCoreResources`에서 `departmentsResource` 제거
- **`src/server/resources/domains/master.ts`**:
  - `f, nullable, withDefault` import 추가
  - `departmentCreate`: `name` 필수(`f.rtext(200)`), `code` 선택, `parent_id`·`head_member_id` nullable uuid
  - `departmentsResource`: `updateSchema`는 `name`, `parent_id`, `head_member_id` 부분 수정 허용
  - `beforeInsert`: `dept_name` 제거하고 `code` 자동 생성(`DEPT_...`)만 유지
  - `masterResources`에 `departmentsResource` 등록
- **`src/server/resources/index.ts`**:
  - `export { departmentsResource } from './domains/master';` 경로 갱신

### 2) 프론트엔드 액션 수정 (`src/components/staff/departments/useDepartmentActions.ts`)
- `handleCreateDepartment`: `dept_name` 전송 제거, `name` 전송. v2 실패 시 구 API 폴백(`submitDepartment`) 제거하고 응답의 `error.message` 또는 `'부서 저장에 실패했습니다.'` 에러 토스트 발생.
- `handleUpdateDepartment`: `dept_name` 전송 제거, `name` 전송. v2 실패 시 구 API 폴백 제거 및 에러 토스트 발생.
- **구 경로 호출 화면 전수 조사**:
  - `git grep -n "api/hr/departments"` 조사 결과, UI 화면 컴포넌트 중 구 경로를 직접 호출하는 다른 화면은 **0건** (오직 `useDepartmentActions.ts`만 해당). 구 라우트 파일(`src/app/api/hr/departments/route.ts`)은 삭제하지 않고 보존.

### 3) 테스트 수정 및 신규 구축
- **`tests/pg/pgr3_7_registry.test.ts`**:
  - 11cb09b0 커밋 내용으로 원상 복원 (`targetResources` 필터 제거, `hrapprovalResources` 전수 검사).
  - 부서 자원이 `master.ts`로 이동함에 따라 21·23절 전수 검사 완벽 통과.
- **`tests/pg/w4_h_server_departments.test.ts`**:
  - `ALTER TABLE app.org_unit ADD COLUMN ... dept_name ...` 문 제거.
  - 생성 검증에서 `dept_name` 대신 `name: '개발팀'` 검증으로 변경 (단언 수 유지).
- **`tests/pg/pgr3_z_registry.test.ts`**:
  - 전체 자원 수 단언 `237` → `238` 갱신.
  - 2~31절 밖 등록 테이블 단언에 `org_unit` 정렬 순서대로 추가 (`['download_log', 'org_unit', 'privacy_request', 'support_access']`).
- **`tests/pg/w4_departments_resource.test.ts` (신규, 119줄)**:
  - (a) POST `{ name: '개발팀' }` → 201, `name` '개발팀', `code` 'DEPT_' 접두 확인.
  - (b) POST `{ name: '영업팀', head_member_id: memberAId }` → 201, `head_member_id` 저장 확인.
  - (c) POST `{ dept_name: '개발팀' }` → 400 (strict 스키마 검증, DB 행 수 불변).
  - (d) POST `{}` → 400 (`name` 필수 검증, DB 행 수 불변).
  - (e) PATCH `name` 변경 → 200, `row_version` 증가 확인.
  - (f) 회사 B 사용자 GET 목록 조회 시 회사 A 부서 미노출(테넌트 격리) 확인.

---

## 4. 검증 결과

### 1) TypeScript 타입 검사
```bash
npx tsc --noEmit
# Exit Code: 0 (에러 0건)
```

### 2) UI 테스트
```bash
npx vitest run -c vitest.ui.config.mts src/components/staff
# Test Files  1 passed (1)
# Tests       3 passed (3)
# Duration    1.56s
```

### 3) PG 자원 및 등록부 테스트
```bash
npx vitest run -c vitest.pg.config.mts tests/pg/w4_departments_resource.test.ts tests/pg/w4_h_server_departments.test.ts tests/pg/pgr3_7_registry.test.ts tests/pg/pgr3_z_registry.test.ts tests/pg/pgr3_1_registry.test.ts

# Test Files  5 passed (5)
# Tests       28 passed (28)
# Duration    11.49s
```

---

## 5. 변경 파일 목록 (Only `owns`)

1. `src/server/resources/domains/hr_approval_hr1.ts` (142줄, -38줄)
2. `src/server/resources/domains/master.ts` (119줄, +35줄)
3. `src/server/resources/index.ts` (47줄, 재수출 경로 변경)
4. `src/components/staff/departments/useDepartmentActions.ts` (138줄, -13줄)
5. `tests/pg/w4_h_server_departments.test.ts` (112줄, ALTER TABLE 제거 및 name 단언)
6. `tests/pg/pgr3_7_registry.test.ts` (170줄, 커밋 11cb09b0 복원)
7. `tests/pg/pgr3_z_registry.test.ts` (127줄, 238개 및 org_unit 반영)
8. `tests/pg/w4_departments_resource.test.ts` (119줄 신규 생성)
9. `REPORT_PGR35-FIX4.md` (본 보고서)

- 모든 수정/신규 파일은 200줄 래칫 가드 준수 (최대 170줄)
- UTF-8 No BOM 준수

---

## 6. 남은 일 (Open / Future Design)
- **부서별 지점·임원·허용 모듈 설계**:
  - 구 `/api/hr/departments` 경로에만 존재하던 `branch`, `executive_uid`, `allowed_modules` 필드는 현재 Postgres `app.org_unit` 테이블 및 v2 부서 자원에 해당 열이 존재하지 않음.
  - 향후 조직 단위 권한 고도화 시 `org_unit` 스키마 확장 또는 별도 매핑 테이블 설계를 통한 반영 필요.
