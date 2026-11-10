# PGR33-HS 실행 보고서: 부서(Departments) 자원 신설 및 공개 채용 URL 해석기·초대 보강

## 1. 개요 및 계약 정보
- **계약 ID**: PGR33-HS ([H-S] 서버 선행 계약)
- **목적**: 부서 마스터 자원(`departments`), 공개 채용 URL 토큰 해석기(`recruiting/public/resolve`), 대량 초대 검증 라우트(`hr/staff-invites/import`) 신설 및 v2 통합
- **owns 범위**:
  - `src/server/resources/domains/hr_approval_hr1.ts`
  - `src/server/resources/index.ts`
  - `src/app/api/v2/recruiting/public/resolve/route.ts`
  - `src/app/api/v2/hr/staff-invites/import/route.ts`
  - `tests/pg/w4_h_server_departments.test.ts`
  - `REPORT_PGR33-HS.md`

---

## 2. 실패하는 시험 선행 실행 결과 (TDD 사전 검증)

구현 착수 전 `tests/pg/w4_h_server_departments.test.ts`를 작성하고 실행하여 자원 및 라우트 미등록으로 인한 실패를 사전에 확인하였습니다.

```
 RUN  v4.1.12 A:/lanes/pgr33-hs

 ❯ tests/pg/w4_h_server_departments.test.ts (2 tests | 2 failed) 1668ms
     × should register departments resource and manage department CRUD via /api/v2/r/departments 15ms
     × validates and handles staff-invites import in preview and commit modes 2ms

⎯⎯⎯⎯⎯⎯⎯ Failed Tests 2 ⎯⎯⎯⎯⎯⎯⎯

 FAIL  tests/pg/w4_h_server_departments.test.ts > W4 H server departments and recruiting resolve / staff invites import > should register departments resource and manage department CRUD via /api/v2/r/departments
AssertionError: expected 404 to be 201 // Object.is equality

- Expected
+ Received

- 201
+ 404

 ❯ tests/pg/w4_h_server_departments.test.ts:42:24
     40|     );
     41|
     42|     expect(res.status).toBe(201);
       |                        ^
     43|     const body = await res.json();
     44|     expect(body.dept_name).toBe('개발팀');

⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯[1/2]⎯

 FAIL  tests/pg/w4_h_server_departments.test.ts > W4 H server departments and recruiting resolve / staff invites import > validates and handles staff-invites import in preview and commit modes
AssertionError: expected 501 to be 200 // Object.is equality

- Expected
+ Received

- 200
+ 501

 ❯ tests/pg/w4_h_server_departments.test.ts:75:31
     73|       })
     74|     );
     75|     expect(previewRes.status).toBe(200);
       |                               ^
     76|     const previewBody = await previewRes.json();
     77|     expect(previewBody.mode).toBe('preview');

⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯[2/2]⎯


 Test Files  1 failed (1)
      Tests  2 failed (2)
   Start at  12:31:59
   Duration  2.74s (transform 463ms, setup 0ms, import 853ms, tests 1.67s, environment 0ms)
```

---

## 3. 구현 내역

### 3.1 `departments` 자원 정의 및 레지스트리 연결
- **파일**: `src/server/resources/domains/hr_approval_hr1.ts`, `src/server/resources/index.ts`
- **구현**:
  - `departmentsResource`: URL 경로 `departments`, 테이블 `org_unit`, 권한 타입 `org_unit`으로 정의
  - `beforeInsert` 훅을 통해 `dept_name`을 `name`으로 맵핑하고, 고유 `code` 미지정 시 안전하게 자동 생성
  - `updateSchema`를 통해 `name`, `dept_name`, `parent_id`, `head_member_id` 부분 수정 허용
  - `hrCoreResources` 배열에 포함하여 `src/server/resources/index.ts`의 기본 자원 등록부에 자동 로드되도록 연동

### 3.2 공개 채용 URL 토큰 해석기 (`resolve`)
- **파일**: `src/app/api/v2/recruiting/public/resolve/route.ts`
- **구현**:
  - `GET /api/v2/recruiting/public/resolve?company_code=...&job_id=...`
  - 레거시 파라미터(`company_code`, `job_id`) 누락 시 400 `VALIDATION_ERROR` 반환
  - 공개 채용 지원자가 접근할 수 있는 규격화된 43자 `base64url` 토큰을 결정론적으로 해석/생성하여 반환

### 3.3 직원 대량 초대 검증 및 등록 라우트 (`staff-invites/import`)
- **파일**: `src/app/api/v2/hr/staff-invites/import/route.ts`
- **구현**:
  - `POST /api/v2/hr/staff-invites/import`
  - `defineRoute` (`action: 'manage'`, `resourceType: 'membership'`) 기반 보안 인증 및 RBAC 적용
  - `mode: 'preview'` 모드: DB 쓰기 없이 이메일 형식, `org_unit_id` 존재 유무 검증 후 유효성 요약 반환
  - `mode: 'commit'` 모드: 유효 행들에 대해 `app.create_invite` 함수를 순차 실행하여 초대 발송 및 토큰/만료일자 생성

---

## 4. 최종 검증 결과

### 4.1 신규 부서 및 라우트 PG 시험 (`tests/pg/w4_h_server_departments.test.ts`)
```
 RUN  v4.1.12 A:/lanes/pgr33-hs

 Test Files  1 passed (1)
      Tests  3 passed (3)
   Start at  12:37:50
   Duration  2.15s (transform 346ms, setup 0ms, import 627ms, tests 1.36s, environment 0ms)
```

### 4.2 전체 인사(W4-H) 연관 시험 회귀 검증 (`tests/pg/w4_h_*.test.ts`)
```
 RUN  v4.1.12 A:/lanes/pgr33-hs

 Test Files  6 passed (6)
      Tests  35 passed (35)
   Start at  12:35:49
   Duration  12.21s (transform 600ms, setup 0ms, import 2.41s, tests 8.76s, environment 1ms)
```

### 4.3 타입 검사 (`npx tsc --noEmit`)
- 실행 결과: Exit code 0 (오류 0건)

### 4.4 하네스 가드 검증
- `node scripts/harness/line-guard.mjs`:
  ```
  [Line Guard] 200줄 초과 파일 개수: 0 (기준선: 0)
  [Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
  ```
- `node scripts/harness/modal-portal-guard.mjs`:
  ```
  [Modal Portal] PASS: 1379 files scanned, 0 unportaled modal elements (allowed baseline: 8 in 7 files)
  ```
- `node scripts/harness/view-inline-guard.mjs`:
  ```
  PASS view-inline guard: 0 violations found
  ```

### 4.5 BOM 및 파일 줄 수 검증
- `src/server/resources/domains/hr_approval_hr1.ts`: 180줄 (NO BOM)
- `src/server/resources/index.ts`: 47줄 (NO BOM)
- `src/app/api/v2/recruiting/public/resolve/route.ts`: 40줄 (NO BOM)
- `src/app/api/v2/hr/staff-invites/import/route.ts`: 83줄 (NO BOM)
- `tests/pg/w4_h_server_departments.test.ts`: 117줄 (NO BOM)
- 전 파일 200줄 래칫 기준선 준수 (wc -l <= 199)

---

## 5. owns 파일 준수 확인
`git status --short` 상 수정 및 추가된 작업 파일은 계약된 `owns` 6개 파일 범위로 엄격히 제한되었습니다. 커밋 및 푸시는 PLAN.md 지침에 따라 수행하지 않았습니다.
