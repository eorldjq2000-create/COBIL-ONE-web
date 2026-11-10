---
intent: "PGR35-FIX4 — 부서 자원(departments, 표 app.org_unit) 실제 결함 수정과 가려진 시험 바로잡기. H-S 가 등록한 부서 자원이 표에 없는 열 dept_name 을 받아 v2 부서 생성·수정이 실패하는데, 화면은 실패하면 옛 Firestore 경로로 조용히 넘어가고, H-S 시험은 시험 안에서 표에 dept_name 열을 직접 추가해 통과했다. 서명 레인은 등록부 시험에서 org_unit 을 검사 대상에서 빼 실패를 숨겼다. 이것들을 모두 되돌리고 바르게 고친다."
risk: high
owns:
  - "src/server/resources/domains/hr_approval_hr1.ts"
  - "src/server/resources/domains/master.ts"
  - "src/server/resources/index.ts"
  - "src/components/staff/departments/useDepartmentActions.ts"
  - "tests/pg/w4_h_server_departments.test.ts"
  - "tests/pg/pgr3_7_registry.test.ts"
  - "tests/pg/pgr3_z_registry.test.ts"
  - "tests/pg/w4_departments_resource.test.ts"
  - "REPORT_PGR35-FIX4.md"
owns_source: "클로드 확인(11-10 19:50) — 합류 레인 pgr35-all 12a3d99e 에서 PG 등록부 시험 실패 재현: pgr3_7_registry 3건(org_unit.dept_name 열 없음, 필수 키 code·name, 21·23절 지도에 없는 org_unit), pgr3_z_registry 2건(등록 수 237 대 238, 2~31절 지도 밖 등록 목록에 org_unit 추가). 원인 정의 src/server/resources/domains/hr_approval_hr1.ts:136-174(departmentCreate 의 dept_name, beforeInsert 가 dept_name 을 name 으로 바꿈), 등록 묶음 :174, 재수출 src/server/resources/index.ts:45. 표 db/migrations/0001_init.sql:153-161(org_unit 열 parent_id·code·name·status), 부서장 열은 0021_approval.sql:29-30 head_member_id. 화면 src/components/staff/departments/useDepartmentActions.ts:45-60(POST 본문 dept_name·name·head_member_id, 실패 시 옛 /api/hr/departments 로 대체), :83-95(PATCH 동일). H-S 시험 tests/pg/w4_h_server_departments.test.ts:17-19 가 ALTER TABLE 로 dept_name 생성 열을 시험 안에서 추가, :37·:44 가 dept_name 을 보내고 기대. 서명 레인 커밋이 tests/pg/pgr3_7_registry.test.ts:31 에 org_unit 제외 필터 targetResources 를 넣음(되돌릴 원본은 커밋 11cb09b0 의 같은 파일). 1절 자원 묶음 src/server/resources/domains/master.ts:81-84 masterResources."
verify: "npx tsc --noEmit && npx vitest run && npx vitest run -c vitest.ui.config.mts src/components/staff && npx vitest run -c vitest.pg.config.mts tests/pg/w4_departments_resource.test.ts tests/pg/w4_h_server_departments.test.ts tests/pg/pgr3_7_registry.test.ts tests/pg/pgr3_z_registry.test.ts tests/pg/pgr3_1_registry.test.ts"
attempt: 1
open:
  - none
---

포그라운드로만. 하위 에이전트 금지. 커밋하지 마라. BOM 없이. 비밀값 출력 금지. 설계 문서는 읽지 마라.
**시험이 DB 구조를 바꾸거나 검사 대상을 빼서 통과시키는 것 금지(사장님 규칙 — 이번 계약이 바로 그런 두 건을 되돌리는 일이다). 단언 삭제·완화 금지. 못 고치면 파일:줄과 이유를 REPORT 에 적고 멈춘다.**

## 할 일
1. **가려진 것부터 되돌린다(실패하는 상태 만들기).**
   - tests/pg/pgr3_7_registry.test.ts 를 커밋 11cb09b0 의 내용으로 되돌린다(`git show 11cb09b0:tests/pg/pgr3_7_registry.test.ts` 와 같게 — targetResources 필터 제거, 검사 대상은 hrapprovalResources 전체).
   - tests/pg/w4_h_server_departments.test.ts:17-19 의 `ALTER TABLE app.org_unit ADD COLUMN ... dept_name ...` 문을 지운다. 시험이 표 구조를 바꾸면 안 된다.
   - 이 상태로 두 시험을 돌려 실패 원문을 REPORT 에.
2. **부서 자원을 바르게 고친다** (src/server/resources/domains/hr_approval_hr1.ts:136-174):
   - departmentCreate 에서 dept_name 을 없앤다. name 은 필수(`f.rtext(200)` — withDefault 없이), code 는 선택(withDefault 유지, 비면 지금처럼 beforeInsert 가 'DEPT_' 접두 코드 생성), parent_id·head_member_id 는 nullable uuid 유지(head_member_id 열은 0021_approval.sql:30 에 있다).
   - beforeInsert 에서 dept_name 관련 줄을 지우고 code 생성만 남긴다. updateSchema 는 `pick({ name: true, parent_id: true, head_member_id: true }).partial().strict()`.
   - 부서는 1절(조직) 표이므로 departmentsResource 정의를 src/server/resources/domains/master.ts 로 옮기고 masterResources(:81-84) 에 넣는다. hr_approval_hr1.ts:174 의 묶음에서는 뺀다. src/server/resources/index.ts:45 재수출 경로를 master 로 바꾼다. `git grep -n departmentsResource` 로 다른 참조가 있으면 전부 고친다. 자원 이름 'departments'(경로 /api/v2/r/departments)는 바꾸지 않는다.
3. **화면을 고친다** (src/components/staff/departments/useDepartmentActions.ts):
   - v2 POST(:45-52)와 PATCH(:83-90) 본문에서 dept_name 을 뺀다(name 만 보낸다).
   - v2 요청이 실패하면 옛 /api/hr/departments 로 조용히 넘어가는 대체 경로(:53-60 과 PATCH 쪽 같은 블록)를 없애고, 실패를 사용자에게 오류로 보여 준다(응답 본문의 error.message 가 있으면 그것, 없으면 '부서 저장에 실패했습니다'). 옛 경로를 쓰는 다른 화면이 있는지 `git grep -n "api/hr/departments"` 로 세어 REPORT 에(그 라우트 파일은 지우지 않는다).
   - 옛 경로에만 있던 필드(branch, executive_uid, allowed_modules)는 v2 자원에 없다 — 이번에는 보내지 않고, REPORT "남은 일"에 "부서별 지점·임원·허용 모듈은 v2 에 자리가 없음 — 별도 설계 필요"로 적는다.
4. **시험.**
   - tests/pg/w4_departments_resource.test.ts 신규(200줄 이하, 환경은 tests/pg/w4_h_server_departments.test.ts 의 준비 코드를 따른다): (a) POST `{ name: '개발팀' }` → 201, 행의 name '개발팀', code 가 'DEPT_' 로 시작, (b) POST `{ name: '영업팀', head_member_id: <같은 회사 구성원 id> }` → 201 이고 head_member_id 저장, (c) POST `{ dept_name: '개발팀' }` → 400(엄격 스키마, 행 수 불변), (d) POST `{}` → 400(name 필수, 행 수 불변), (e) PATCH name 변경 → 200·row_version 증가, (f) 다른 회사 사용자 GET 목록에 이 회사 부서가 없다.
   - tests/pg/w4_h_server_departments.test.ts:37·:44 의 dept_name 을 name 으로 바꾼다(단언 수 유지).
   - tests/pg/pgr3_z_registry.test.ts:65 의 237 을 238 로, :89 의 기대 목록에 'org_unit' 을 정렬 순서대로 넣는다(새 부서 자원이 1절 표를 정당하게 등록했기 때문 — 같은 줄 위에 이유 주석 한 줄).
   - pgr3_7_registry.test.ts 는 1번에서 되돌린 그대로 두고, 부서 자원이 hr_approval 묶음에서 빠졌으므로 통과해야 한다. 통과하지 않으면 그 원문을 REPORT 에 적고 멈춘다(필터를 다시 넣지 마라).
   - src/components/staff 아래 부서 화면 시험이 있으면(git ls-files src/components/staff) 함께 돌린다. 화면 시험이 옛 대체 경로를 기대해 깨지면 새 동작(오류 표시)에 맞게 고치고 단언 수를 줄이지 않는다 — 그 시험 파일은 owns 밖이므로 고치기 전에 REPORT 에 파일:줄을 적고 멈춘다.
5. 검증(포그라운드, Postgres 127.0.0.1:5432 확인 후): verify 전체, 그다음 PG 전체 `npx vitest run -c vitest.pg.config.mts`. 요약 줄 원문을 REPORT 에.

## 금지
- 시험 안에서 ALTER TABLE·CREATE·DROP 로 표 구조를 바꾸는 것, 등록부 시험에서 자원·표를 검사 대상에서 빼는 것(tests/pg/pgr3_7_registry.test.ts:31 같은 필터).
- org_unit 에 dept_name 열을 추가하는 마이그레이션(이름은 name 열 하나로 충분하다).
- 화면이 v2 실패 때 옛 경로로 조용히 넘어가는 동작을 남기는 것.
- 자원 이름 departments 변경, owns 밖 파일 수정.
