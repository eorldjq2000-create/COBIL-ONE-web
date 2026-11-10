---
intent: "PGR32-ADU1 — 관리자 앱 감사 로그(AdminLogs)를 Firestore 에서 Postgres app.operator_audit 로 옮긴다. 운영자 전용 SECURITY DEFINER 읽기·쓰기 함수(A안)로, 고객 RLS 는 열지 않고, 감사 로그를 읽은 사실도 기록한다(관리자 열람 감사)."
risk: high
owns:
  - "db/migrations/0040_operator_audit_read.sql"
  - "apps/admin/src/app/api/admin/audit-log/route.ts"
  - "apps/admin/src/app/api/admin/audit-log/route.test.ts"
  - "apps/admin/src/server/operatorAudit.ts"
  - "apps/admin/src/app/admin-logs/page.tsx"
  - "apps/admin/src/app/admin-logs/AdminLogsTable.tsx"
  - "apps/admin/src/app/admin-logs/adminLogsHelper.ts"
  - "apps/admin/src/app/audit-logs/page.tsx"
  - "apps/admin/src/components/companies/CompanyLogsTab.tsx"
  - "apps/admin/src/lib/auditLogger.ts"
  - "apps/admin/src/app/admin-logs/adminLogsPg.test.tsx"
  - "tests/pg/w4_adu1_operator_audit.test.ts"
  - "REPORT_PGR32-ADU1.md"
owns_source: "클로드 확인(11-10 12:40) — 통합 35ab780b. 조사: A:/lanes/ag-inv-adu/REPORT_AG-INV-ADU.md AD-U1 절, 클로드 서브에이전트 관리자 Postgres 접근 조사(관리자는 src/server/db/pool.ts 의 cobil_app 풀을 재사용, RLS 는 열지 않고 SECURITY DEFINER 함수만 호출 — apps/admin/src/app/api/v2/operator/context/route.ts:22). AdminLogs 사용처는 git grep 으로 확정: admin-logs/page.tsx:33,39, audit-logs/page.tsx:17, CompanyLogsTab.tsx:34, api/admin/audit-log/route.ts:23, lib/auditLogger.ts:25."
verify: "npx tsc --noEmit && npx vitest run -c apps/admin/vitest.config.mts apps/admin && npx vitest run -c vitest.pg.config.mts tests/pg/w4_adu1_operator_audit.test.ts tests/pg/w4_ad_operator_audit.test.ts tests/pg/w4_ad_operator.test.ts && node scripts/harness/modal-portal-guard.mjs && node scripts/harness/view-inline-guard.mjs"
attempt: 1
open:
  - none
---

포그라운드로만. 하위 에이전트 금지. 커밋하지 마라. BOM 없이. 비밀값·환경변수 값 출력 금지. 설계 문서는 읽지 마라.
**기능을 지우거나 항상 503 으로 바꾸거나 단언을 지우거나 느슨하게 하거나 시험 제한 시간을 늘려 통과시키는 것 금지(사장님 규칙). 못 고치면 파일:줄과 이유를 REPORT 에 적고 멈춘다.**

## 설계 (클로드가 정했다 — 다른 방식으로 바꾸지 마라)
- A안: 관리자 앱은 cobil_app 풀(src/server/db/pool.ts)로 접속하고, 운영자 전용 SECURITY DEFINER 함수만 호출한다. 함수 안에서 운영자가 ACTIVE 인지 다시 확인한다(선례 db/migrations/0035_operator_audit.sql:62-71 operator_company_context). BYPASSRLS 역할·새 DB 역할·app.begin_request 우회는 만들지 않는다.
- app.operator_audit(0035:2-9)에는 action·succeeded 만 있다. AdminLogs 의 target_id·details 를 담을 열을 추가한다.

## 할 일
1. **실패하는 시험 먼저** tests/pg/w4_adu1_operator_audit.test.ts(200줄 이하, 환경은 tests/pg/w4_ad_operator_audit.test.ts 의 준비 코드를 복사해 쓴다 — 그 파일은 고치지 마라):
   - (a) ACTIVE 운영자 auth_user_id 로 `app.operator_audit_search` 호출 → 미리 넣은 감사 행 3개가 created_at 내림차순으로 나온다.
   - (b) 운영자가 아닌 auth_user_id(무작위 uuid)와 SUSPENDED 운영자 → 0행.
   - (c) p_limit 0·-1·1000 → 각각 1·1·200 행 이하로 잘린다(1 미만은 1, 200 초과는 200).
   - (d) 키셋: 첫 호출 마지막 행의 (created_at, id) 를 p_before·p_before_id 로 넘기면 다음 행부터 겹침 없이 나온다.
   - (e) `app.record_operator_audit_target` 로 target_type 'company', target_id 'C-1', details 'x' 기록 → 행에 그대로 저장. details 501자 → false 반환·행 0. target_type 'Company!'(형식 위반) → false·행 0.
   - (f) cobil_app 으로 `SELECT * FROM app.operator_audit` 직접 조회 → 권한 오류(0035:27-28 REVOKE 유지 확인).
2. db/migrations/0040_operator_audit_read.sql 신규:
   - `ALTER TABLE app.operator_audit ADD COLUMN target_type text CHECK (target_type ~ '^[a-z][a-z0-9_]{0,39}$'), ADD COLUMN target_id text CHECK (char_length(target_id) <= 200), ADD COLUMN details text CHECK (char_length(details) <= 500);`
   - `CREATE INDEX ... ON app.operator_audit (created_at DESC, id DESC);`
   - `app.record_operator_audit_target(p_operator_id uuid, p_company_id uuid, p_action text, p_succeeded boolean, p_target_type text, p_target_id text, p_details text) RETURNS boolean` — 0035:31-58 record_operator_audit 와 같은 검사 순서·EXCEPTION WHEN OTHERS THEN RETURN false, 추가로 target_type 형식·길이 위반이면 false. SECURITY DEFINER SET search_path = app, pg_temp. GRANT EXECUTE TO cobil_app.
   - `app.operator_audit_search(p_auth_user_id uuid, p_before timestamptz, p_before_id uuid, p_limit int, p_company_id uuid) RETURNS TABLE(id uuid, operator_id uuid, operator_name text, company_id uuid, action text, succeeded boolean, target_type text, target_id text, details text, created_at timestamptz)` — LANGUAGE sql STABLE SECURITY DEFINER SET search_path = app, pg_temp. WHERE 에 `EXISTS (SELECT 1 FROM app.platform_operator WHERE auth_user_id = p_auth_user_id AND status = 'ACTIVE')`, p_company_id 가 NULL 이 아니면 그 회사만, p_before 가 있으면 `(created_at, id) < (p_before, p_before_id)`, ORDER BY created_at DESC, id DESC, LIMIT least(greatest(coalesce(p_limit,100),1),200). operator_name 은 platform_operator.display_name(0003_platform_auth.sql:7) LEFT JOIN. GRANT EXECUTE TO cobil_app.
3. apps/admin/src/server/operatorAudit.ts 에 함수 2개 추가(기존 recordOperatorAudit :9-22, logAuditEvent :24-53 은 그대로): `recordOperatorAuditTarget(client, {operatorId, companyId, action, succeeded, targetType, targetId, details})`, `searchOperatorAudit(client, {authUserId, before, beforeId, limit, companyId})`.
4. apps/admin/src/app/api/admin/audit-log/route.ts:
   - POST(:6-) 를 Firestore(:23 adminDb.collection('AdminLogs'))에서 recordOperatorAuditTarget 으로 바꾼다. 운영자 확인은 지금처럼 verifyAdmin(:9). action 은 actionType 을 대문자·밑줄로 바꾼 값(형식 0035:6 정규식에 안 맞으면 400 INVALID_REQUEST). false 반환이면 400.
   - GET 신설: verifyAdmin → searchOperatorAudit(쿼리 before, beforeId, limit, companyId) → 같은 트랜잭션에서 recordOperatorAuditTarget(action 'AUDIT_LOG_READ', target_type 'operator_audit', succeeded true) → COMMIT → `{ rows, next: {before, beforeId} | null }`. 운영자 아님 → 403(verifyAdmin 이 던지는 것 그대로).
5. 화면 3곳을 GET /api/admin/audit-log 로 바꾼다(firebase/firestore import 와 collection(db,'AdminLogs') 제거): admin-logs/page.tsx:33,39, audit-logs/page.tsx:17, components/companies/CompanyLogsTab.tsx:34(회사 탭은 companyId 쿼리). 요청은 관리자 앱이 다른 /api/admin 호출에 쓰는 인증 헤더 방식을 그대로 쓴다(같은 파일들이나 lib/auditLogger.ts:25 의 fetch 를 보고 맞춘다). 날짜·검색 필터는 adminLogsHelper.ts filterAdminLogs 를 계속 쓴다(필드 이름을 새 행 모양에 맞춘다). 더 보기 버튼은 next 로 다음 쪽을 부른다.
6. 관리자 앱 시험: apps/admin/src/app/api/admin/audit-log/route.test.ts 에 GET·POST 시험(풀은 목으로, 목은 SQL 문자열에 함수 이름이 있을 때만 결과를 준다): GET 이 읽기 기록을 남긴다(record 함수 호출 1회), 운영자 아님 403, POST 형식 위반 400. apps/admin/src/app/admin-logs/adminLogsPg.test.tsx: 가짜 fetch 가 GET /api/admin/audit-log 일 때만 행을 주고, 표에 행 3개가 보이며 Firestore 를 import 하지 않는다(vi.mock('firebase/firestore') 로 호출 0회 단언).
7. 검증(포그라운드, Postgres 127.0.0.1:5432 확인 후): npx tsc --noEmit, `npx vitest run -c apps/admin/vitest.config.mts apps/admin`, `npx vitest run -c vitest.pg.config.mts tests/pg/w4_adu1_operator_audit.test.ts tests/pg/w4_ad_operator_audit.test.ts tests/pg/w4_ad_operator.test.ts`. 요약 줄 원문을 REPORT 최종 검증 절에. 기존 Firestore AdminLogs 의 과거 기록 이관은 이번 범위가 아니다 — REPORT "남은 일"에 적는다.

## 금지
- BYPASSRLS 역할, 새 DB 역할, 새 풀·환경변수, app.begin_request 우회, 고객 RLS 정책 변경.
- 0035_operator_audit.sql 등 기존 마이그레이션 수정, record_operator_audit(0035:31) 시그니처 변경, 0040 이외 번호.
- operator_audit 를 cobil_app 이 직접 SELECT/INSERT 하게 GRANT 하는 것.
- GET 에서 읽기 기록(AUDIT_LOG_READ) 생략, 서버 주입 없이 화면이 Firestore 를 계속 읽는 것.
- details 에 요청 본문 전체·토큰·이메일을 넣는 것(auditLogger 호출부가 넘기는 details 문자열만).
