---
intent: PGR11-SECFIX — 새 DB(Postgres) 함수 권한 구멍을 막는다. SECURITY DEFINER 함수 11개가 PUBLIC 실행 가능(Supabase 에선 비로그인 anon 도 호출 가능)하고, count_references 는 search_path 가 고정되지 않았다. 원인: 0002 의 `alter default privileges in schema app revoke ... from public` 은 Postgres 전역 기본 권한을 회수하지 못해 0003 이후 만든 함수가 전부 PUBLIC 실행 가능으로 생겼다.
risk: medium
bundle: 같은 원인의 DB 권한 보정 묶음(권한 회수·search_path·회귀 시험)
owns:
  - db/migrations/0030_sec_hardening.sql
  - tests/pg/sec_hardening.test.ts
  - REPORT_PGR11-SECFIX.md
owns_source: 클로드 확인(11-08 16:10) — 마이그레이션 29개를 빈 DB cobil_rlsaudit 에 적용 후 pg_proc 조회로 PUBLIC 실행 가능 SECURITY DEFINER 11개(claim_realtime_signals complete_realtime_signal count_references emit_realtime_signal end_impersonation next_document_no record_impersonation_read resolve_identity seed_retention_defaults start_impersonation store_exchange_rates)와 search_path 미고정 1개(count_references, 0004_import_engine.sql:103) 확인. proacl 에 PUBLIC 실행 항목(=X/postgres) 존재.
verify: npx tsc --noEmit -p . && npx vitest run -c vitest.pg.config.mts && git diff --quiet HEAD -- db/migrations/0001_init.sql db/migrations/0002_hardening.sql db/migrations/0003_platform_auth.sql db/migrations/0004_import_engine.sql db/migrations/0005_hardening2_retention.sql db/migrations/0006_realtime_fx.sql scripts
attempt: 1
open:
  - none
---

포그라운드로만. 하위 에이전트 금지. 커밋하지 마라(클로드가 검수 후 커밋). BOM 없이.
**이미 적용된 마이그레이션 파일(0001~0029)은 절대 수정 금지**(체크섬이 바뀌어 기존 DB 마이그레이션이 깨진다). 고치는 것은 새 파일 0030 하나로만.
먼저 읽을 것: C:/Users/cs376/.agents/skills/supabase-postgres-best-practices/SKILL.md 와 그 references 중 security 관련 파일. 단 "UPDATE 정책에 WITH CHECK 가 없으면 소유자 변경 가능" 설명은 틀렸다(Postgres 는 USING 을 새 행 검사에도 쓴다) — 따르지 마라.
개발 DB 는 WSL Postgres(127.0.0.1, user postgres). PG 시험은 `npx vitest run -c vitest.pg.config.mts`.

## 실패하는 시험 먼저 (할 일 1번)
`tests/pg/sec_hardening.test.ts` 를 먼저 쓰고, 0030 없이 돌려 실패하는 것을 REPORT 에 기록한다. 시험은 새 DB 를 만들어 전체 마이그레이션을 적용한 뒤(기존 tests/pg 의 DB 생성·migrate 패턴을 그대로 따른다) 아래를 단언한다:
1. app 스키마의 SECURITY DEFINER 함수 중 `has_function_privilege('public', oid, 'EXECUTE')` 가 참인 것 0개.
2. app 스키마의 SECURITY DEFINER 함수 전부 proconfig 에 `search_path=` 가 있다.
3. app 스키마의 모든 테이블(relkind r,p) relrowsecurity 참.
4. 마이그레이션 적용 **뒤에** 시험이 postgres 로 새 함수 `app.__sec_probe()` 를 만들면 그 함수도 PUBLIC 실행 불가(전역 기본 권한이 회수됐는지 확인). 끝나면 지운다.
5. cobil_app 은 원래 받던 함수 실행 권한을 그대로 갖는다(0003·0004·0005·0006 의 `grant execute ... to cobil_app` 대상 전부 — 마이그레이션 파일에서 grep 으로 목록을 뽑아 시험 안에서 하나씩 has_function_privilege('cobil_app', ...) 참 확인).

## 할 일
2. `db/migrations/0030_sec_hardening.sql`:
   - `revoke execute on all functions in schema app from public;`
   - `alter default privileges for role postgres revoke execute on functions from public;` (IN SCHEMA 없이 — 전역 기본 권한 회수)
   - app 스키마의 SECURITY DEFINER 함수 전부에 `set search_path = pg_catalog, app` 적용(do 블록으로 pg_proc 를 돌며 `alter function ... set search_path` — 함수 본문이 public 스키마 객체를 쓰면 `pg_catalog, app, public` 으로; 본문을 읽고 판단해 REPORT 에 근거).
   - count_references 는 위 일괄 적용에 포함되는지 확인.
   - cobil_app 실행 권한은 건드리지 않는다(시험 5번이 지킨다).
3. 전체 PG 시험을 돌려 기존 시험이 깨지지 않음을 확인(깨지면 원인을 REPORT 에 적고 0030 쪽을 고친다 — 기존 시험의 단언은 바꾸지 마라).
4. REPORT_PGR11-SECFIX.md: 실패 먼저 기록, 0030 전문, 적용 후 1~5 결과, PG 시험 전체 결과 숫자, 함수별 search_path 판단 근거.
