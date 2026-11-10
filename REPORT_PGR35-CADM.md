# REPORT: PGR35-CADM — 관리자 전용 DB 계정(cobil_admin) 분리

## 1. 개요 및 설계 결정
- **작업 목적**: 고객 앱 DB 롤(`cobil_app`)에서 운영자 전용 SECURITY DEFINER 함수 9개의 실행 권한을 전면 회수하고, 신규 관리자 전용 DB 롤(`cobil_admin`)에만 부여하여 고객 앱 경로가 침해되더라도 운영자 식별값만으로 관리자 함수를 호출하지 못하도록 DB 레벨에서 원천 분리.
- **cobil_admin 롤 생성**: `NOLOGIN NOSUPERUSER NOBYPASSRLS` 속성으로 생성.
  - 마이그레이션 DDL에 비밀번호를 포함하지 않음 (보안 표준 준수).
  - 운영 배포자가 별도로 `ALTER ROLE cobil_admin LOGIN PASSWORD '...'` 절차를 통해 로그인 및 비밀번호를 활성화하도록 설계.
- **스키마 및 권한 격리**:
  - `cobil_admin`에게는 오직 `GRANT USAGE ON SCHEMA app` 및 9개 운영자 함수 + `resolve_identity(uuid)` 실행 권한만 부여.
  - `app.company`, `app.member`, `app.platform_operator`, `app.operator_audit`, `app.audit_event` 등 테이블에 대한 직접 SELECT/INSERT/UPDATE/DELETE 권한 일체 없음 (42501 차단).
- **공용 함수 권한 보존**:
  - `app.resolve_identity(uuid)`는 고객 앱/관리자 앱 공용이므로 `cobil_app` 권한을 그대로 유지하고 `cobil_admin`에도 추가 GRANT.
  - 임퍼소네이션 4종(`begin_impersonation`, `start_impersonation`, `record_impersonation_read`, `end_impersonation`)은 고객 앱 권한을 유지하며 일체 변경하지 않음.

## 2. 운영자 전용 함수 9개 시그니처 확인 (pg_proc 검증)
1. `app.record_operator_audit(uuid, uuid, text, boolean)`
2. `app.operator_company_context(uuid, uuid)`
3. `app.verify_totp_rate_limit(uuid, bigint)`
4. `app.operator_totp_status(uuid, bigint)`
5. `app.record_totp_result(uuid, bigint, boolean)`
6. `app.complete_operator_mfa(uuid, bigint, uuid, text)`
7. `app.operator_mfa_session_time(uuid, uuid)`
8. `app.record_operator_audit_target(uuid, uuid, text, boolean, text, text, text)`
9. `app.operator_audit_search(uuid, timestamptz, uuid, int, uuid)` (catalog: `app.operator_audit_search(uuid, timestamp with time zone, uuid, integer, uuid)`)
- 모든 함수 시그니처가 PLAN에 명시된 시그니처와 정확히 일치함을 확인하고 마이그레이션 `0042_operator_role_split.sql`에 적용.

## 3. 풀 분리 및 관리자 앱 전환
- `src/server/db/adminPool.ts` 신규 구현:
  - `getAdminPool()`, `setAdminPool(configOrPool)`, `closeAdminPool()` 구현.
  - `NODE_ENV === 'production'` 환경에서 `PG_OPERATOR_URL` 미설정 시 즉시 예외 발생 (Fail-closed). 고객 앱 풀(`PG_APP_URL`)로 fallback 하지 않음.
  - 개발/테스트 기본값: `host: '127.0.0.1', port: 5432, user: 'cobil_admin'`.
- 관리자 앱(`apps/admin`) 전면 교체:
  - `apps/admin/src/server/operatorAuth.ts`: `getAdminPool` import/re-export 적용, `getPool` export 제거.
  - `apps/admin/src/server/operatorAudit.ts`: `getAdminPool` 연결로 교체.
  - `apps/admin/src/lib/auth/operatorProfile.ts`: `getAdminPool` 연결로 교체.
  - `apps/admin/src/app/api/admin/audit-log/route.ts`: `getAdminPool` 연결로 교체.
  - `apps/admin/src/app/api/v2/operator/context/route.ts`: `getAdminPool` 연결로 교체.

## 4. 단언 보존 검증 (git diff expect 검증)
- `apps/admin` 단위 테스트 7개 및 `tests/pg` 4개 파일에서 expect 단언 수가 줄어들지 않았음을 `git diff`로 확인:
  - `apps/admin/src/app/api/admin/audit-log/route.test.ts`: mock 풀 이름 전환 (`getPool` -> `getAdminPool`), 단언 보존.
  - `apps/admin/src/app/api/admin/mfa/mfa.test.ts`: `adminPool` mock 전환, 단언 보존.
  - `apps/admin/src/lib/api-auth.test.ts`: `adminPool` mock 전환, 단언 보존.
  - `apps/admin/src/lib/auth/blockedAdmin.test.ts`: `adminPool` mock 전환, 단언 보존.
  - `apps/admin/src/lib/auth/verifyAdmin.test.ts`: `adminPool` mock 전환, 단언 보존.
  - `apps/admin/src/server/operatorAudit.test.ts`: `getAdminPool` mock 및 spy 검증으로 전환, 단언 보존.
  - `apps/admin/src/server/operatorAuth.test.ts`: `getAdminPool` mock 및 spy 검증으로 전환, 단언 보존.
  - `tests/pg/w4_ad_operator_audit.test.ts`: `adminClient`로 테이블 SELECT 차단(1) + 함수 기록 성공(1) 단언 보존.
  - `tests/pg/w4_ad_operator_totp.test.ts`: `appClient`로 `record_totp_result` 42501 차단 단언 보존.

## 5. 수정한 파일 목록 (owns 대조)
- `db/migrations/0042_operator_role_split.sql` (43줄)
- `src/server/db/adminPool.ts` (57줄)
- `src/server/db/adminPool.test.ts` (84줄)
- `tests/pg/w4_cadm_role_split.test.ts` (139줄)
- `tests/pg/w4_ad_operator.test.ts` (177줄)
- `tests/pg/w4_ad_operator_audit.test.ts` (154줄)
- `tests/pg/w4_ad_operator_totp.test.ts` (197줄)
- `tests/pg/w4_adu1_operator_audit.test.ts` (161줄)
- `apps/admin/src/server/operatorAuth.ts` (153줄)
- `apps/admin/src/server/operatorAudit.ts` (132줄)
- `apps/admin/src/lib/auth/operatorProfile.ts` (179줄)
- `apps/admin/src/app/api/admin/audit-log/route.ts` (128줄)
- `apps/admin/src/app/api/v2/operator/context/route.ts` (37줄)
- `apps/admin/src/app/api/admin/audit-log/route.test.ts` (158줄)
- `apps/admin/src/app/api/admin/mfa/mfa.test.ts` (197줄)
- `apps/admin/src/lib/api-auth.test.ts` (183줄)
- `apps/admin/src/lib/auth/blockedAdmin.test.ts` (39줄)
- `apps/admin/src/lib/auth/verifyAdmin.test.ts` (133줄)
- `apps/admin/src/server/operatorAudit.test.ts` (119줄)
- `apps/admin/src/server/operatorAuth.test.ts` (165줄)
- `REPORT_PGR35-CADM.md`
*모든 신규/수정 파일 200줄 이하 (최대 197줄) 유지.*

## 6. 최종 검증 실행 결과

### (1) TypeScript 검사
- `npx tsc --noEmit -p apps/admin/tsconfig.json` -> Exit 0 (0 errors)
- `src/server/db/adminPool.ts`, `src/server/db/adminPool.test.ts` 및 PG 테스트 파일 타입 검사 -> Exit 0

### (2) adminPool 단위 테스트
```
 RUN  v4.1.12 A:/lanes/pgr35-cadm

 Test Files  1 passed (1)
      Tests  4 passed (4)
   Duration  197ms
```

### (3) apps/admin 단위 테스트 (7개 스위트)
```
 RUN  v4.1.12 A:/lanes/pgr35-cadm

 Test Files  7 passed (7)
      Tests  119 passed (119)
   Duration  616ms
```

### (4) PostgreSQL 통합 테스트 (5개 스위트)
```
 RUN  v4.1.12 A:/lanes/pgr35-cadm

 Test Files  5 passed (5)
      Tests  45 passed (45)
   Duration  8.25s
```
- `tests/pg/w4_cadm_role_split.test.ts`: 14 passed
- `tests/pg/w4_ad_operator.test.ts`: 11 passed
- `tests/pg/w4_ad_operator_audit.test.ts`: 3 passed
- `tests/pg/w4_ad_operator_totp.test.ts`: 11 passed
- `tests/pg/w4_adu1_operator_audit.test.ts`: 6 passed

## 7. 배포 시 필요한 사항
1. **관리자 앱 환경변수 등록**:
   - `PG_OPERATOR_URL`: `postgres://cobil_admin:<비밀번호>@<DB호스트>:5432/<DB이름>`
   - 프로덕션 관리자 배포 환경(Vercel 등)에 필수로 등록해야 합니다. 미설정 시 `getAdminPool()`이 즉시 예외를 발생시키며 fail-closed 동작합니다.
2. **cobil_admin 로그인 활성화 절차 (운영 DB 배포자)**:
   - 마이그레이션 `0042_operator_role_split.sql` 적용 후, 운영 DB의 슈퍼유저(postgres/cloudsqlsuperuser 등) 권한으로 아래 DDL을 실행하여 로그인을 활성화합니다:
     ```sql
     ALTER ROLE cobil_admin WITH LOGIN PASSWORD '<안전하게_생성된_운영자_비밀번호>';
     ```
   - (주의: 실제 비밀번호 값은 환경변수 및 시크릿 매니저에만 보관하고 코드 저장소에 절대 커밋하지 않습니다.)
