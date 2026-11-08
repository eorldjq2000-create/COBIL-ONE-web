# PGR11-SECFIX 실행 보고

## 범위와 실행 조건

- 계약: `PLAN.md`, attempt 1. 하위 에이전트 없이 실행.
- 허용 파일: `db/migrations/0030_sec_hardening.sql`, `tests/pg/sec_hardening.test.ts`, 본 보고서.
- 기존 0001~0029 및 scripts는 수정하지 않는다. 커밋·push·배포 없음.
- 시험은 포그라운드로 실행하며 새 파일은 UTF-8 BOM 없이 저장한다.
- 시작 시 기존 미추적 파일 `.handoff-snapshot.json`이 있었으며 건드리지 않는다.
- 지정된 Supabase Postgres 스킬과 security-privileges, security-rls-basics, security-rls-performance 참고 파일을 읽었다.

## 실패하는 시험 먼저

0030이 없는 상태에서 `tests/pg/sec_hardening.test.ts`부터 작성했다.
기존 migrate 함수를 호출해 임의 이름의 새 DB에 0001~0029 전체를 적용하고, 종료 시 그 DB를 삭제한다.

실행 명령:

```text
npx.cmd vitest run -c vitest.pg.config.mts --configLoader native tests/pg/sec_hardening.test.ts
```

결과: exit 1, 1개 시험 파일 실패, **15개 중 3개 실패 / 12개 통과**.

| 단언 | 0030 적용 전 관측 |
| --- | --- |
| SECURITY DEFINER의 PUBLIC EXECUTE 0개 | 11개가 실행 가능하여 실패 |
| 모든 SECURITY DEFINER에 search_path 설정 | count_references 1개 누락으로 실패 |
| app 일반·파티션 테이블의 RLS 활성화 | 통과 |
| postgres가 이후 만든 app.__sec_probe()의 PUBLIC EXECUTE 차단 | true가 나와 실패, finally에서 함수 삭제 |
| 0003~0006의 cobil_app 명시적 EXECUTE 11건 유지 | 11건 모두 통과 |

첫 실패에서 실제로 반환된 함수:

```text
app.claim_realtime_signals(integer)
app.complete_realtime_signal(uuid,uuid,boolean)
app.count_references(regclass,uuid,uuid)
app.emit_realtime_signal()
app.end_impersonation(uuid,uuid,uuid)
app.next_document_no(text,uuid,date)
app.record_impersonation_read(uuid,uuid,text,uuid,text)
app.resolve_identity(uuid)
app.seed_retention_defaults(uuid)
app.start_impersonation(uuid,uuid,bytea,text[],integer)
app.store_exchange_rates(date,jsonb,text)
```

환경상 기본 `npx`는 PowerShell의 npx.ps1 실행 정책에 막혔다.
`npx.cmd`는 Vite 설정 번들 임시 파일을 공유 node_modules에 쓸 수 없어 EPERM으로 시작하지 못했다.
설정·패키지를 수정하지 않고 지원되는 `--configLoader native` 옵션을 사용해 위의 실제 단언 실패를 확인했다.

## 0030 전문

```sql
-- Schema-scoped defaults cannot remove PostgreSQL's global PUBLIC EXECUTE default.
revoke execute on all functions in schema app from public;
alter default privileges for role postgres revoke execute on functions from public;

-- Pin every current SECURITY DEFINER function, including count_references.
do $$
declare
  routine record;
begin
  for routine in
    select p.oid, p.oid::regprocedure as signature
    from pg_catalog.pg_proc p
    join pg_catalog.pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'app' and p.prosecdef
    order by p.oid
  loop
    if routine.oid = 'app.uuidv7()'::regprocedure then
      -- uuidv7 calls the pgcrypto function public.gen_random_bytes.
      execute format('alter function %s set search_path = pg_catalog, app, public',
                     routine.signature);
    else
      execute format('alter function %s set search_path = pg_catalog, app',
                     routine.signature);
    end if;
  end loop;
end;
$$;
```

기존 객체와 이후 생성 객체의 권한은 별도 조치가 필요하며, 스키마별 기본 권한으로 전역 기본 권한을 회수할 수 없다.
근거: [PostgreSQL ALTER DEFAULT PRIVILEGES](https://www.postgresql.org/docs/current/sql-alterdefaultprivileges.html).
기존 migrate 실행기가 0030 전체와 체크섬 기록을 한 트랜잭션으로 처리한다. cobil_app 대상 GRANT/REVOKE는 추가하지 않았다.

## 함수별 search_path 판단 근거

0001~0029를 새 검사 DB에 적용한 뒤 pg_proc.prosrc와 proconfig를 조회하여 **44개**의 실제 SECURITY DEFINER 본문을 검토했다.
아래 A는 `pg_catalog, app`, P는 `pg_catalog, app, public`이다. 각 행은 app 스키마의 함수다.
uuidv7만 public.gen_random_bytes를 사용하므로 계약의 public 예외를 적용했다. 나머지는 app 명시 참조와 내장 함수만 사용한다.

| 함수 | 경로 | 본문에서 확인한 객체·동작 |
| --- | --- | --- |
| accept_invite(bytea,uuid,text,text) | A | app.member_invite, member, membership |
| assert_journal_entry_balanced() | A | app.check_journal_balanced 호출 |
| assert_journal_line_balanced() | A | app.check_journal_balanced 호출 |
| attendance_assert_open(date,date,uuid) | A | app 컨텍스트·권한 함수, module_closing_lock |
| begin_impersonation(uuid) | A | app 대리접속·멤버십·요청 테이블, set_config |
| begin_request(uuid,uuid,uuid) | A | app.member, membership, branch, request_context |
| can(uuid,text,jsonb) | A | app.permission_grant와 컨텍스트 함수 |
| check_journal_balanced(uuid) | A | app.journal_entry, journal_line |
| claim_realtime_signals(integer) | A | app.uuidv7, realtime_signal, 내장 시각 함수 |
| complete_realtime_signal(uuid,uuid,boolean) | A | app.realtime_signal, 내장 계산·시각 함수 |
| count_references(regclass,uuid,uuid) | A | pg_constraint/class/namespace/attribute, 동적 SQL은 %I.%I로 스키마 한정 |
| create_invite(text,uuid,bytea,integer) | A | app 권한 함수, org_unit, member_invite |
| current_actor_id() | A | current_setting, nullif와 uuid 형변환 |
| current_allowed_branch_ids() | A | current_setting, coalesce와 uuid[] 형변환 |
| current_company_id() | A | current_setting과 app.request_context |
| current_company_wide() | A | current_setting과 boolean 형변환 |
| current_request_id() | A | current_setting과 uuid 형변환 |
| emit_realtime_signal() | A | app.realtime_signal, NEW와 TG_* |
| end_impersonation(uuid,uuid,uuid) | A | app 대리접속·멤버십·권한 테이블 |
| enforce_scope_company() | A | app.branch, tax_unit |
| guard_attendance_day() | A | app.current_company_id, module_closing_lock |
| guard_module_closing_lock() | A | app.journal_entry, module_closing_lock |
| guard_open_accounting_period() | A | app.journal_entry, accounting_period |
| guard_payroll_result_immutability() | A | app.payroll_run |
| guard_payroll_result_line_immutability() | A | app.payroll_result, payroll_run |
| guard_posted_attendance_leave() | A | app.current_company_id, leave_ledger |
| lock_costing_inputs(uuid,uuid,date) | A | app 권한 함수 및 스키마 한정 원가 입력 테이블 잠금 |
| manage_company_setting(text,uuid,text,jsonb,uuid) | A | app 컨텍스트·권한·UUID 함수와 company_setting |
| manage_membership(text,uuid,uuid,uuid,text,date,date,uuid) | A | app 컨텍스트·권한·UUID 함수와 membership |
| manage_permission(text,uuid,uuid,text,text,text,uuid,uuid) | A | app 컨텍스트·권한·UUID 함수와 permission_grant |
| next_document_no(text,uuid,date) | A | app.current_company_id, next_document_number |
| protect_posted_journal() | A | app.journal_entry 및 OLD/NEW |
| protect_posted_stock() | A | OLD/NEW와 상태 비교만 사용 |
| record_audit_event() | A | app 컨텍스트·UUID 함수와 audit_event |
| record_impersonation_read(uuid,uuid,text,uuid,text) | A | app.impersonation_session/action, uuidv7 |
| reject_mutation() | A | 트리거 테이블명을 담은 예외 발생만 수행 |
| resolve_file_upload_context(bytea) | A | app.file_upload_session, file_object, octet_length |
| resolve_identity(uuid) | A | app.platform_operator, membership, member |
| revoke_invite(uuid) | A | app 컨텍스트·권한 함수와 member_invite |
| seed_retention_defaults(uuid) | A | app.company, retention_policy |
| start_impersonation(uuid,uuid,bytea,text[],integer) | A | app 대리접속 테이블, uuidv7, 내장 advisory lock |
| store_exchange_rates(date,jsonb,text) | A | app.company, exchange_rate_snapshot, 내장 JSON 처리 |
| touch_audit_columns() | A | NEW/OLD와 clock_timestamp만 사용 |
| uuidv7() | P | public.gen_random_bytes를 두 번 명시적으로 호출 |

참조처도 src/scripts/apps/packages에서 검색했다. 호출 인자·반환형을 바꾸지 않고 명시적 cobil_app 권한을 유지한다.
0003~0006의 `grant execute ... to cobil_app`를 rg로 추출한 11개 모두 시험의 grantedFunctions 목록과 대조했다.

## 적용 후 검증

- 회귀 시험 재실행: 위와 같은 명령, **exit 0 / 1개 파일 / 15개 모두 통과**.
- `npx.cmd tsc --noEmit -p .`: exit 0.
- `npx.cmd vitest run -c vitest.pg.config.mts --configLoader native`: **exit 0 / 200개 파일 / 1,029개 시험 통과**, 406.68초.
- 이어서 `git diff --quiet HEAD -- db/migrations/0001_init.sql db/migrations/0002_hardening.sql db/migrations/0003_platform_auth.sql db/migrations/0004_import_engine.sql db/migrations/0005_hardening2_retention.sql db/migrations/0006_realtime_fx.sql scripts`: exit 0. 전체 verify 연결 실행도 exit 0.
- `npx.cmd eslint tests/pg/sec_hardening.test.ts --max-warnings=0`: exit 0.
- 새 검증 DB에서 migrate 적용 28개, 재실행 0개. 현재 HEAD의 기존 SQL은 실제 27개다(0022·0024 없음). 계약의 29개 설명과 수량이 다르며 기존 파일을 추가·삭제하지 않았다.

| 계약 단언 | 적용 후 실제 결과 |
| --- | --- |
| 1. SECURITY DEFINER의 PUBLIC EXECUTE | 44개 중 0개 |
| 2. search_path 설정 | 44/44개 설정, A 43개 / P 1개, count_references 포함 |
| 3. app 일반·파티션 테이블 RLS | 284/284개 활성화 |
| 4. postgres가 이후 만든 함수 | app.__sec_probe() PUBLIC 실행 false, public.__sec_global_probe()도 false, 두 함수 삭제 |
| 5. cobil_app 기존 명시적 실행 권한 | 11/11개 유지; 원본 GRANT 목록과 시험 목록의 누락·추가 모두 0개 |

## 저장소 harness: 전체 통과 아님

`npm.cmd run harness`: **exit 1 / 16개 통과, 3개 실패**, 44.3초. 완료 조건인 19/19는 충족하지 못했다.

| 실패 게이트 | 실제 원인 |
| --- | --- |
| lint | owns 밖 기존 파일 4개의 no-restricted-syntax 경고 17건. --max-warnings=0에 걸림 |
| coverage | 공유 node_modules/.vite-temp에 Vite 번들 설정 파일을 쓸 수 없어 EPERM, 시험 시작 전 실패 |
| build | Turbopack root A:/lanes/pgr11-secfix 밖 junction 대상의 next/package.json을 해석하지 못해 실패 |

lint 위치: src/app/api/apply/route.success.test.ts:69, src/hooks/useEquipments.ts:43·53,
src/lib/demo/demoCompanyPurge.ts:29·31·45·64·77·83, tests/rules/impersonation.rules.test.ts:42·45·46·50·52·56·58·65.
나머지 16개(lint/coverage/build 제외)는 모두 PASS이며 typecheck:strict도 포함된다. 기존 파일·게이트·기준선은 수정하지 않았다.
prebuild가 자동 재생성한 slotManifest.generated.ts의 LF는 실행 전 CRLF 바이트로 복원했고 git status에서 해당 변경이 사라진 것을 확인했다.
보조 실행 `npx.cmd vitest run --coverage --configLoader native`: **exit 1**, 299.04초.
파일: 1,974개 통과 / 4개 실패 / 1개 건너뜀(총 1,979개). 시험: 12,137개 통과 / 11개 실패 / 1개 건너뜀(총 12,149개).
수정하지 않은 파일의 실패: tradeDocsRender.test.ts:94(준비 중 화면에 Google Gemini 문구 없음),
useBulkTransactionPaste.test.ts:36~185(준비 중 기능에 대한 기존 시험 8개), portalModal.logic.test.ts:152(en의 담당자 목록 키 누락),
rrnEntry.logic.test.ts:159(준비 중 대화상자에서 setValues({}) 원문을 기대). 단언·기능 플래그·번역을 바꾸지 않았다.
단언 실패로 coverage 임계값 통과는 확인하지 못했다. 설치된 vitest 4.1.12 / coverage-v8 4.1.10 버전 불일치 경고도 있었으며 패키지는 수정하지 않았다.

## 계약 경로에서 확인된 별도 보완점

현재 SQL은 계약대로 pg_temp를 명시하지 않는다. pg_temp를 끝에 쓰지 않으면 임시 테이블이 먼저 검색된다.
근거: [PostgreSQL SECURITY DEFINER 안전 작성](https://www.postgresql.org/docs/current/sql-createfunction.html#SQL-CREATEFUNCTION-SECURITY).
새 검증 DB에서 `SET LOCAL ROLE cobil_app; CREATE TEMP TABLE pg_constraint (dummy integer);` 후
`SELECT app.count_references('app.party'::regclass, <임의 UUID>, <임의 UUID>);`를 호출하면
**42703: column c.conrelid does not exist**로 실패한다. 임시 카탈로그 이름이 가려지는 것을 실제 확인했으며 ROLLBACK과 DB 삭제로 정리했다.
두 경로 끝에 pg_temp를 추가하는 안은 PLAN.md의 지정값을 바꾸므로 사용자에게 확인을 요청했다. 답변 전에는 적용하지 않았다.
기존 스킬의 UPDATE 정책/WITH CHECK 관련 오설명은 사용하지 않았고 RLS 정책도 수정하지 않았다.
