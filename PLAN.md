---
intent: PGR12-SECFIX2 — 보안 2차 방어를 채운다. ① DB 지점 격리를 화면 헤더가 아니라 사용자 권한 범위에서 유도 ② 민감 API 서버측 MFA(AAL2) 강제 ③ 감사 로그에 민감값(암호문·해시·계좌·주민번호) 복사 금지 ④ 만료 토큰 거부 시험. 채점 3명 중 보안 최저 4점의 근거를 닫는다.
risk: high
bundle: 같은 보안 경계(요청 컨텍스트·권한·감사) 4건을 한 계약으로 묶음
owns:
  - db/migrations/0031_branch_scope.sql
  - src/server/auth/requireAal2.ts
  - src/server/http/defineRoute.ts
  - src/server/resources/types.ts
  - src/server/resources/registry.ts
  - src/server/resources/domains/**
  - src/app/api/v2/r/**
  - src/app/api/v2/engines/payroll/**
  - src/app/api/v2/engines/withholding/**
  - src/app/api/v2/engines/bankrec/**
  - src/app/api/v2/exports/**
  - tests/pg/branch_scope_pen.test.ts
  - tests/pg/aal2_sensitive.test.ts
  - tests/pg/audit_redaction.test.ts
  - tests/pg/auth.test.ts
  - tests/pg/**
  - scripts/db/migrate.mjs
  - .gitattributes
  - REPORT_PGR12-SECFIX2.md
owns_source: 클로드 확인(11-08 16:20) — begin_request(0001_init.sql:3475~3527)는 지점이 회사 소속인지만 확인, 지점 값은 화면 헤더 x-branch-id(defineRoute.ts:34), 없으면 app.company_wide=true(:3524). RLS 지점 조건은 0001_init.sql:3892 의 current_company_wide()·current_allowed_branch_ids(). 권한 범위는 app.permission_grant(scope_type COMPANY·BRANCH·ORG·SELF 와 scope_id, 0001_init.sql:193). requireAal2 사용처는 impersonation/sessions 1곳뿐(git grep). 감사 트리거 record_audit_event(0001_init.sql:3697)는 to_jsonb(new/old) 전체 복사. 민감 라우트는 git ls-files 로 payroll·withholding·bankrec·exports 열거. tests/pg/auth.test.ts 에 만료(exp 과거) 거부 시험 없음(git log -S 이력도 없음).
verify: npx tsc --noEmit -p . && npx vitest run -c vitest.pg.config.mts && node scripts/harness/line-guard.mjs && node scripts/harness/error-leak-guard.mjs && git diff --quiet HEAD -- db/migrations/0001_init.sql db/migrations/0002_hardening.sql db/migrations/0003_platform_auth.sql db/migrations/0030_sec_hardening.sql scripts/harness scripts/check_i18n.js
attempt: 5
prior_failure:
  - 4차 뒤 PG 1049건 중 1건 실패 — tests/pg/pgr4_h_import_storage.test.ts 는 권한 없는 멤버·다른 회사 업로드를 원래부터 500 으로 기대(:81·:93 부근). 권한 거부가 403 으로 바뀌면서 어긋남. 403 이 맞는 동작.
  - 3차가 다른 지점 접근 거부를 HTTP 500 으로 내보내고, 기존 시험 pgr5_valuation_security.test.ts 의 기대값을 403→500 으로 바꿔 맞췄다(시험 약화). 권한 거부는 403 이어야 한다.
  - 1·2차 REPORT 는 "전체 통과"라 했지만 클로드가 Postgres 가 떠 있는 상태로 PG 전체를 돌리니 31파일 107건 실패. 원인 ① 기존 시험이 aal1 토큰으로 급여·원천징수·은행대사·민감 리소스를 호출해 403 ② 기존 시험 픽스처 구성원에게 지점 권한이 없는데 지점 헤더를 보내 0031 이 예외 ③ 0031 회귀 — COMPANY 권한자가 지점 헤더를 보내도 company_wide=true 로 남아 화면의 지점 선택이 RLS 에서 무시됨.
  - 1차가 requireMfa 를 21개 리소스에 켜면서 일반 직원이 매일 쓰는 것(거래처 담당자 연락처·배송 기사·기기 푸시 토큰·AI 대화 기록)까지 GET 에 MFA 를 걸어 고객 무마찰 원칙을 어겼다. 이들의 민감 열은 redactRow 로 이미 응답에서 빠진다.
open:
  - none
---

## 5차 보정 (attempt 5) — 이 절만 하면 된다
시작 전 Postgres 확인, 끝날 때 PG 전체 Test Files·Tests 줄 원문을 REPORT 에.
1. 0031 의 begin_request 에서 "활성 소속(멤버십) 없음" 예외도 `errcode = '42501'` 로(다른 회사 토큰 → 403). 메시지에 user·company id 를 응답으로 내보내지 않는 것은 defineRoute 매핑이 이미 처리.
2. `tests/pg/pgr4_h_import_storage.test.ts` 에서 **권한 거부**(권한 없는 멤버·다른 회사) 단언만 500 → 403 으로 고친다. DB 실패 같은 진짜 서버 오류(500) 단언은 그대로. 바꾼 줄을 REPORT 에 파일:줄로.
3. PG 전체·tsc 포그라운드. 다른 시험이 500 을 권한 거부로 기대하고 있으면 같은 규칙으로 처리하고 목록을 REPORT 에.

## 4차 보정 (attempt 4) — 완료됨
시작 전 `wsl -d Ubuntu -u root -- service postgresql status` 로 Postgres 확인. 끝날 때 PG 전체 `Test Files`·`Tests` 줄 원문을 REPORT 에.
1. **권한 거부를 403 으로** — 0031 의 begin_request 권한 예외(지점 권한 없음 등)를 `raise exception ... using errcode = '42501'`(insufficient_privilege)로 바꾸고, `src/server/http/defineRoute.ts` 의 DB 오류 매핑(:169 근처)에서 SQLSTATE 42501 을 `HttpError(403, 'FORBIDDEN', ...)` 로 변환(메시지에 지점·구성원 id 를 내보내지 마라 — 오류 응답에 내부 식별자 노출 금지). `tests/pg/pgr5_valuation_security.test.ts` 의 그 단언을 **원래대로 403** 으로 되돌린다. branch_scope_pen.test.ts 에 HTTP 경로로 다른 지점 헤더 요청 시 403 + 응답 본문에 uuid 없음 시험 추가.
2. **마이그레이션 체크섬 줄바꿈 정규화(MIGFIX, 묶음)** — `scripts/db/migrate.mjs:80` 체크섬이 파일 원문 그대로라 윈도우(CRLF)·리눅스(LF) 체크아웃의 체크섬이 달라 "checksum mismatch" 로 거부된다(클로드 재현: 0030 이 LF 로 적용된 DB 에 CRLF 체크아웃이 거부됨). 체크섬은 `content.replace(/\r\n/g, '\n')` 기준으로 계산하고, 이미 기록된 옛 체크섬이 원문(CRLF 포함) 기준이면 그것도 일치로 인정(호환). 실행하는 SQL 은 정규화 전후 무관. 저장소 루트 `.gitattributes` 에 `db/migrations/*.sql text eol=lf` 추가. 시험 `tests/pg/migrate_checksum_eol.test.ts`: 같은 파일을 LF·CRLF 로 각각 적용 기록한 DB 에 반대 줄바꿈으로 다시 migrate 해도 통과, 내용이 실제로 바뀌면 여전히 mismatch.
3. owns 에 `scripts/db/migrate.mjs`, `.gitattributes`, `tests/pg/migrate_checksum_eol.test.ts` 추가로 간주.
4. PG 전체·tsc·verify 포그라운드. 단언 삭제·약화 금지.

## 3차 보정 (attempt 3) — 완료됨
**시작 전 반드시** `wsl -d Ubuntu -u root -- service postgresql status` 로 Postgres 가 떠 있는지 확인하라. 꺼져 있으면 시험 결과는 무효다. 끝날 때 PG 전체 실행 결과의 `Test Files`·`Tests` 줄 원문을 REPORT 에 붙여라 — 원문 없는 "전체 통과"는 허위 보고다.
1. **0031 회귀 수정** — 0031_branch_scope.sql 의 begin_request 에서: 지점 헤더가 오고 권한이 있으면(COMPANY 권한자 포함) `company_wide=false`, `allowed_branch_ids={헤더 지점}` 으로 좁힌다(이전 동작 유지). 헤더가 없을 때만 COMPANY 권한자는 company_wide=true, 아니면 권한 지점 집합. 0031 은 아직 통합에 안 들어갔으니 이 파일을 고쳐도 된다.
   - branch_scope_pen.test.ts 에 시험 추가: COMPANY 권한자가 지점 A 헤더로 요청하면 지점 B 행 0개.
2. **기존 시험 픽스처** — 실패하는 기존 시험 31파일을 하나씩 보고:
   - 민감 API 를 부르는 시험은 **aal2 토큰**으로 부르게 시험 도우미(토큰 생성 함수)를 고친다. 단언은 그대로.
   - 지점 헤더를 보내는데 구성원에게 권한이 없는 경우: 시험 의도가 "정상 사용자"면 픽스처에 맞는 BRANCH 또는 COMPANY 권한 행을 넣는다. 의도가 "권한 없는 사용자의 다른 지점 접근"이면 새 거부(예외·403)가 맞으므로 기대값을 거부로 바꾸고, 바꾼 시험마다 파일:줄과 이유를 REPORT 표로.
   - 단언 삭제·skip·조건 완화 금지.
3. owns 에 `tests/pg/**` 추가로 간주(기존 PG 시험 픽스처 수정 허용, 단 위 규칙 안에서만). src·다른 마이그레이션은 수정 금지.
4. PG 전체·tsc·verify 포그라운드. 실패 0 이 아니면 끝내지 말고 원인을 고친다.

## 2차 보정 (attempt 2) — 완료됨
- 아래 4개 리소스의 `requireMfa: true` 를 **뺀다**: `party-contacts`(master2_party.ts), `drivers`(inventory_logistics_logistics.ts), `device-tokens`(groupware_service_doc_noti.ts), `ai-interactions`(subscription_ai_portal_ai.ts).
- 나머지 17개는 유지(인사·급여·퇴직·계좌·법인카드·청구·포털 관리·개인정보 청구·지원 접근·EDI 비밀 참조).
- `tests/pg/aal2_sensitive.test.ts` 에 시험 1개 추가: aal1 토큰으로 `party-contacts` 목록 GET 이 200 이고 응답 행에 전화·이메일 계열 민감 열 값이 없음(고객 무마찰 + 열 보호 동시 확인). 기존 단언은 지우지 마라.
- REPORT_PGR12-SECFIX2.md 3절 표를 17개로 고치고 "MFA 를 걸지 않은 민감 열 리소스 4개와 이유(응답 열 가림으로 보호)" 절을 추가.
- verify 를 포그라운드로 다시 돌린다.

포그라운드로만. 하위 에이전트 금지. 시험은 포그라운드로. 커밋하지 마라(클로드가 검수 후 커밋). BOM 없이.
**이미 있는 마이그레이션(0001~0030)은 수정 금지** — 고치는 SQL 은 새 파일 0031 하나에만(create or replace 로 함수 재정의).
**기존 시험 단언 삭제·완화 금지.** 새 시험은 새 파일로.
먼저 읽을 것: C:/Users/cs376/.agents/skills/supabase-postgres-best-practices/SKILL.md 와 references 의 security 파일, C:/Users/cs376/.agents/skills/security-best-practices/references/javascript-typescript-nextjs-web-server-security.md. (supabase 스킬의 "UPDATE 정책에 WITH CHECK 없으면 소유자 변경 가능" 설명은 틀렸다 — 따르지 마라.)
개발 DB: WSL Postgres(127.0.0.1, user postgres). PG 시험: `npx vitest run -c vitest.pg.config.mts`.

## 할 일 1번 — 실패하는 시험 먼저
아래 3개 새 시험 파일과 auth.test.ts 의 새 it 1개를 먼저 쓰고, 고치기 전 실패를 REPORT 에 기록한다.
- `tests/pg/branch_scope_pen.test.ts`: 지점 A 의 BRANCH 범위 권한만 가진 직원이 ① 지점 헤더 없이 ② 지점 B 헤더로 ③ 지점 A 헤더로 begin_request 를 호출했을 때 — ①②는 지점 B 행 0개(①은 지점 A 만 보이거나 예외, ②는 예외), ③은 지점 A 행만. COMPANY 범위 권한자는 헤더 없이 전 지점. ORG·SELF 범위만 가진 사람은 company_wide 가 아님. 비로그인 역할(anon 이 없으면 PUBLIC 로 대체)이 app SECURITY DEFINER 함수를 호출하면 권한 거부.
- `tests/pg/aal2_sensitive.test.ts`: aal1 토큰으로 급여·원천징수·은행대사·내보내기·민감 리소스(아래 3번) API 호출 시 403 MFA_REQUIRED, aal2 토큰은 통과. 실제 HTTP 호출(기존 tests/pg 의 라우트 호출 패턴 그대로).
- `tests/pg/audit_redaction.test.ts`: 주민번호 암호문·HMAC·계좌 암호문이 있는 행을 넣고 고친 뒤 audit_event 의 before/after 에 그 열 값이 없음(키는 남기고 값은 '[REDACTED]' 또는 키 자체 제거 — 둘 중 하나로 고정해 REPORT 에 근거).
- `tests/pg/auth.test.ts` 에 it 하나 추가: exp 가 과거인 토큰 401 거부.

## 할 일
2. **0031_branch_scope.sql**: begin_request 재정의 — 활성 permission_grant(valid_from/valid_to) 기준으로 COMPANY 범위가 하나라도 있으면 company_wide=true, 아니면 company_wide=false 이고 allowed_branch_ids = BRANCH 범위 scope_id 집합(ORG 범위는 그 조직 단위가 지점에 속하면 그 지점 포함 — 스키마를 읽고 판단해 REPORT 에 근거). 헤더 지점이 오면 allowed 안에 있어야 하고(아니면 예외), app.branch_id 로만 쓴다. 0030 의 search_path 고정·PUBLIC 회수가 재정의 뒤에도 유지되게(함수 끝에 set search_path, revoke from public, grant to cobil_app).
3. **민감 API AAL2**: ResourceDef 에 `requireMfa?: boolean` 추가, 민감 리소스(행에 SENSITIVE_KEY_REGEX(src/server/resources/redact.ts) 에 걸리는 열이 있거나 급여·인사 개인정보·권한 부여·회원 역할을 다루는 것 — registry 를 읽고 목록을 REPORT 에)에 켠다. 범용 라우트 `src/app/api/v2/r/**` 와 payroll·withholding·bankrec·exports 라우트에서 requireAal2 를 호출. 고객 무마찰 원칙: 일반 업무 리소스에는 켜지 마라.
4. **감사 로그 민감값**: 0031 에서 record_audit_event 재정의 — to_jsonb 결과에서 열 이름이 `^encrypted_|_encrypted$|_ciphertext$|_hmac$|_hash$|secret|password|token|private_key|api_key|account_no|account_number|resident` 에 맞는 키의 값을 가린다.
5. 전체 PG 시험·verify 를 포그라운드로 돌리고 REPORT_PGR12-SECFIX2.md 에: 실패 먼저 기록, 0031 요지, 민감 리소스 목록과 근거, 시험 결과 숫자.
