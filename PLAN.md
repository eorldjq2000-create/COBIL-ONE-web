---
intent: "PGR35-CADM — 관리자 전용 DB 계정(cobil_admin) 분리. 운영자 전용 SECURITY DEFINER 함수 9개의 실행 권한을 고객 앱 계정 cobil_app 에서 회수해 cobil_admin 에만 주고, 관리자 앱은 별도 풀(PG_OPERATOR_URL)로만 접속하게 한다. 고객 앱 경로가 뚫려도 운영자 식별값만으로 관리자 함수를 호출하지 못하게 하는 출시 전 필수 보안 항목."
risk: high
owns:
  - "db/migrations/0042_operator_role_split.sql"
  - "src/server/db/adminPool.ts"
  - "src/server/db/adminPool.test.ts"
  - "tests/pg/w4_cadm_role_split.test.ts"
  - "tests/pg/w4_ad_operator.test.ts"
  - "tests/pg/w4_ad_operator_audit.test.ts"
  - "tests/pg/w4_ad_operator_totp.test.ts"
  - "tests/pg/w4_adu1_operator_audit.test.ts"
  - "apps/admin/src/server/operatorAuth.ts"
  - "apps/admin/src/server/operatorAudit.ts"
  - "apps/admin/src/lib/auth/operatorProfile.ts"
  - "apps/admin/src/app/api/admin/audit-log/route.ts"
  - "apps/admin/src/app/api/v2/operator/context/route.ts"
  - "apps/admin/src/app/api/admin/audit-log/route.test.ts"
  - "apps/admin/src/app/api/admin/mfa/mfa.test.ts"
  - "apps/admin/src/lib/api-auth.test.ts"
  - "apps/admin/src/lib/auth/blockedAdmin.test.ts"
  - "apps/admin/src/lib/auth/verifyAdmin.test.ts"
  - "apps/admin/src/server/operatorAudit.test.ts"
  - "apps/admin/src/server/operatorAuth.test.ts"
  - "REPORT_PGR35-CADM.md"
owns_source: "클로드 확인(11-10 18:20) — 합류 레인 pgr35-all 의 fb755185 기준. 운영자 함수 GRANT 위치: db/migrations/0035_operator_audit.sql:59,73,154,196, 0040_operator_audit_read.sql:52,95, 고객 앱도 쓰는 함수는 resolve_identity 와 임퍼소네이션 4종(0003_platform_auth.sql:63,155,253,325)이며 이 4종은 그대로 둔다. 관리자 앱의 풀 사용 git grep 결과: operatorAuth.ts:3-4,98, operatorAudit.ts:2,31, operatorProfile.ts:5,12,32, audit-log/route.ts:3,22,94, context/route.ts:3,20 와 풀을 목으로 막는 시험 7개(audit-log/route.test.ts:46, mfa.test.ts:7, api-auth.test.ts:8, blockedAdmin.test.ts:5, verifyAdmin.test.ts:6, operatorAudit.test.ts:3-7, operatorAuth.test.ts:4-8). 풀 정의 src/server/db/pool.ts:5-31(PG_APP_URL 없으면 cobil_app 기본 접속). 로컬 DB 인증은 127.0.0.1 trust(pg_hba 확인). 마이그레이션 최신 번호 0041."
verify: "npx tsc --noEmit && npx vitest run src/server/db/adminPool.test.ts && npx vitest run -c apps/admin/vitest.config.mts apps/admin && npx vitest run -c vitest.pg.config.mts tests/pg/w4_cadm_role_split.test.ts tests/pg/w4_ad_operator.test.ts tests/pg/w4_ad_operator_audit.test.ts tests/pg/w4_ad_operator_totp.test.ts tests/pg/w4_adu1_operator_audit.test.ts"
attempt: 1
open:
  - none
---

포그라운드로만. 하위 에이전트 금지. 커밋하지 마라. BOM 없이. 비밀번호·키 값을 파일에 쓰거나 출력하지 마라.
**기능을 지우거나 항상 503 으로 바꾸거나 단언을 지우거나 느슨하게 하거나 시험 제한 시간을 늘려 통과시키는 것 금지(사장님 규칙). 못 고치면 파일:줄과 이유를 REPORT 에 적고 멈춘다.**

## 설계 (클로드가 확정 — 바꾸지 마라)
- 새 DB 역할 `cobil_admin`: nosuperuser, nobypassrls, **nologin 으로 만든다**(비밀번호를 마이그레이션에 쓰지 않는다 — 운영 배포자가 따로 `ALTER ROLE cobil_admin LOGIN PASSWORD …` 한다. 이 사실을 REPORT 에 적는다).
- 운영자 전용 함수 9개(시그니처): record_operator_audit(uuid, uuid, text, boolean), operator_company_context(uuid, uuid), verify_totp_rate_limit(uuid, bigint), operator_totp_status(uuid, bigint), record_totp_result(uuid, bigint, boolean), complete_operator_mfa(uuid, bigint, uuid, text), operator_mfa_session_time(uuid, uuid), record_operator_audit_target(uuid, uuid, text, boolean, text, text, text), operator_audit_search(uuid, timestamptz, uuid, int, uuid). 실제 시그니처는 pg_proc 로 확인해 위와 다르면 REPORT 에 적고 실제 값을 쓴다.
- 이 9개: cobil_app 에서 REVOKE, cobil_admin 에 GRANT EXECUTE. 고객 앱도 쓰는 resolve_identity(uuid)는 cobil_app 권한을 **유지**하고 cobil_admin 에도 추가 GRANT(관리자 인증이 resolveIdentity 로 운영자 ACTIVE 를 확인 — apps/admin/src/server/operatorAuth.ts:99). 임퍼소네이션 4종(begin/start/record_read/end)은 건드리지 않는다.
- cobil_admin 에는 `GRANT USAGE ON SCHEMA app` 만 더 준다. 표·시퀀스·다른 함수 권한은 주지 않는다.

## 할 일
1. **실패하는 시험 먼저** tests/pg/w4_cadm_role_split.test.ts(200줄 이하, 환경 준비는 tests/pg/w4_ad_operator_audit.test.ts 의 beforeAll 을 복사 — 그 파일은 고치지 말고 3번에서 따로 다룬다):
   - (a) 9개 함수 각각 `has_function_privilege('cobil_app', oid, 'EXECUTE')` = false, `has_function_privilege('cobil_admin', oid, 'EXECUTE')` = true. oid 는 pg_proc 에서 이름으로 찾아 it.each 로.
   - (b) resolve_identity(uuid): cobil_app·cobil_admin 둘 다 true. begin_impersonation(uuid): cobil_app true(변화 없음 증명).
   - (c) cobil_admin 직접 표 권한 없음: app.company·app.member·app.platform_operator·app.operator_audit·app.audit_event 에 SELECT·INSERT·UPDATE·DELETE 모두 `has_table_privilege('cobil_admin', …)` false.
   - (d) 실제 호출: 관리자 연결에서 `SET LOCAL ROLE cobil_app` 후 `SELECT app.operator_company_context($1,$2)` → SQLSTATE 42501 거부(트랜잭션 롤백). `SET LOCAL ROLE cobil_admin` 이면 같은 호출이 성공(운영자 ACTIVE auth_user_id 와 회사 id 로 — 시드는 seedPlatformOperators 사용).
   - (e) cobil_admin 이 nobypassrls·nosuperuser: pg_roles 조회.
   - (f) 마이그레이션을 두 번 적용해도(멱등) 오류 없음 — 이미 적용된 DB 에 0042 파일 내용을 한 번 더 실행.
2. db/migrations/0042_operator_role_split.sql: `DO $$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='cobil_admin') THEN CREATE ROLE cobil_admin NOLOGIN NOSUPERUSER NOBYPASSRLS; END IF; END $$;` 그다음 `GRANT USAGE ON SCHEMA app TO cobil_admin;`, 9개 함수 `REVOKE ALL ON FUNCTION … FROM cobil_app;` 와 `GRANT EXECUTE ON FUNCTION … TO cobil_admin;`, `GRANT EXECUTE ON FUNCTION app.resolve_identity(uuid) TO cobil_admin;`. PUBLIC 에서도 REVOKE(이미 0035:197 에서 했지만 0040 의 2개는 확인 — 없으면 추가).
3. src/server/db/adminPool.ts: `getAdminPool()`, `setAdminPool(configOrPool)`, `closeAdminPool()` — pool.ts:5-47 와 같은 모양. 접속 문자열은 환경변수 **PG_OPERATOR_URL**. `NODE_ENV === 'production'` 이고 PG_OPERATOR_URL 이 비어 있으면 `throw new Error('PG_OPERATOR_URL 환경변수가 설정되지 않았습니다 (관리자 전용 DB 계정 필요)')` — 고객 앱 풀(PG_APP_URL)로 대체 접속하지 않는다(fail closed). 개발·시험에서는 기본 설정 host 127.0.0.1, port 5432, user 'cobil_admin'. src/server/db/pool.ts 는 수정하지 마라.
   - src/server/db/adminPool.test.ts: (g) production + 환경변수 없음 → getAdminPool() throw, (h) PG_OPERATOR_URL 이 있으면 그 문자열로 Pool 생성(vi.mock('pg')), (i) PG_APP_URL 만 있어도 getAdminPool 은 그 값을 쓰지 않는다(user 'cobil_admin' 기본), (j) closeAdminPool 후 다시 만들 수 있다.
4. 관리자 앱 전환: operatorAuth.ts:3-4 의 `getPool` import·re-export 를 getAdminPool 로(adminPool.ts 에서), :98 호출도. operatorAudit.ts:2,31, operatorProfile.ts:5,12,32, audit-log/route.ts:3,22,94, context/route.ts:3,20 도 getAdminPool 로. 옛 `export { getPool }` 은 지운다(실수로 고객 풀을 쓰지 못하게).
5. 시험 목 수정 — 단언 수·내용은 그대로, 풀 이름만: apps/admin 시험 7개의 `getPool` 목을 `getAdminPool`(모듈 경로 src/server/db/adminPool)로 바꾼다(audit-log/route.test.ts:46 은 '@/server/operatorAuth' 목의 getPool → getAdminPool). 바꾼 뒤 `git diff` 로 expect 줄 수가 줄지 않았음을 REPORT 에.
6. tests/pg 4개(w4_ad_operator*.test.ts, w4_adu1_operator_audit.test.ts): 관리자 코드를 시험하는 곳은 setPool({database}) 대신 `setAdminPool({ database, user: 'cobil_admin' })`, beforeAll 에서 관리자 연결로 `ALTER ROLE cobil_admin LOGIN` 을 먼저 실행(로컬 trust 접속, 시험 DB 안에서만), afterAll 에서 closeAdminPool. 고객 앱 쪽 라우트·함수를 시험하는 부분은 setPool 그대로. 단언은 줄이지 않는다.
7. 검증(포그라운드, Postgres 127.0.0.1:5432 확인 후): 위 verify 전체 + `npx vitest run -c vitest.pg.config.mts` PG 전체(다른 PG 작업과 겹치지 않게). 요약 줄 원문을 REPORT 최종 검증 절에. REPORT 에 "배포 시 필요한 것": PG_OPERATOR_URL(관리자 앱 환경변수), cobil_admin 로그인 활성화 절차(값은 적지 않음).

## 금지
- cobil_admin 에 표 권한·BYPASSRLS·SUPERUSER, 마이그레이션에 비밀번호, 운영자 함수를 다시 cobil_app 에 GRANT.
- 임퍼소네이션 4종·resolve_identity 의 cobil_app 권한 회수(고객 앱이 깨진다).
- getAdminPool 이 production 에서 PG_APP_URL 로 대체 접속하는 것.
- 0035·0040 등 기존 마이그레이션 수정(db/migrations/0035_operator_audit.sql:59, 0040_operator_audit_read.sql:52 의 GRANT 줄 포함), src/server/db/pool.ts:5-31 수정, 시험 삭제·skip·단언 완화.
- owns 밖 파일 수정.
