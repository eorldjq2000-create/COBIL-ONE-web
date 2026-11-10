---
intent: "PGR41-ACL — 개인정보 접속기록 쓰기. v2 는 app.access_log 에 한 줄도 쓰지 않아 개인정보 안전성 확보조치 기준 제8조 접속기록이 비어 있다. 개인정보 자원을 범용 v2 경로로 조회하면 접속기록 1행을 남기게 한다(ZU1 접속기록 화면 보정의 선행)."
risk: high
owns:
  - "db/migrations/0046_access_log_write.sql"
  - "src/server/audit/personalDataTables.ts"
  - "src/server/audit/recordAccess.ts"
  - "src/app/api/v2/r/[resource]/route*"
  - "src/app/api/v2/r/[resource]/[id]/route*"
  - "tests/pg/pgr41_access_log_write.test.ts"
  - "REPORT_PGR41-ACL.md"
owns_source: "클로드 확인(11-11 00:20, 레인은 rebuild/pgr35-all 2f3ff393). 표 app.access_log 는 db/migrations/0001_init.sql:3280-3292(access_type, resource_type, resource_id, request_id not null, occurred_at 기본값). 앱 롤 cobil_app 은 access_log 에 SELECT 만 있다(0001_init.sql:4311-4312) — 그래서 SECURITY DEFINER 함수가 필요하다. 함수 선례는 db/migrations/0038_company_export.sql:56-90 app.log_company_export_download(current_request_id, current_actor_id, app.impersonator_id 설정 사용, grant execute to cobil_app). access_log 는 감사 트리거 제외 대상이고(0001_init.sql:3885) append-only(0001_init.sql:4274). 범용 조회는 src/app/api/v2/r/[resource]/route.ts:33-60(목록 GET)과 src/app/api/v2/r/[resource]/[id]/route.ts:37-52(단건 GET), 둘 다 defineRoute 의 withRequest 트랜잭션 안에서 handler 가 돈다(src/server/http/defineRoute.ts:143-162). 시험 도우미는 tests/pg/fixtures/pgr3_2_seed.ts:67 initPg32, :120 api, :138 countRows. MFA 없는 개인정보 자원 예는 party-contacts(src/server/resources/domains/master2_party.ts:57-60)."
verify: "npx tsc --noEmit && npx vitest run && npx vitest run -c vitest.pg.config.mts tests/pg/pgr41_access_log_write.test.ts tests/pg/aal2_sensitive.test.ts tests/pg/branch_scope_pen.test.ts tests/pg/pgr2c_retention_defaults.test.ts && node scripts/harness/line-guard.mjs"
attempt: 1
open:
  - "목록 조회는 행마다가 아니라 요청당 1행(resource_id null, access_type 'LIST')으로 남긴다 — 행 수가 많아도 기록 폭증을 막기 위한 클로드 결정. 다운로드(내보내기) 기록은 0038 이 audit_event 에 이미 남기므로 이 계약 범위 밖."
---

# PGR41-ACL — 개인정보 접속기록 쓰기

## 할 일 1 — 실패하는 PG 시험 먼저
새 파일 `tests/pg/pgr41_access_log_write.test.ts`. initPg32 로 환경을 만들고(prefix 'pgr41acl'), party_contact 1행을 관리자 연결(withAdmin)로 시드한다. it 블록 5개:
1. `'개인정보 자원 단건 조회는 access_log 에 READ 1행을 남긴다'` — `GET /api/v2/r/party-contacts/{id}` 200, 그 뒤 관리자 연결로 `SELECT access_type, resource_type, resource_id, actor_id, request_id FROM app.access_log` 재조회 결과 1행, access_type 'READ', resource_type 'party_contact', resource_id 는 시드 id, actor_id not null, request_id 빈 문자열 아님.
2. `'개인정보 자원 목록 조회는 요청당 LIST 1행(resource_id null)을 남긴다'` — 목록 GET 200, access_log 증가분 정확히 1, resource_id null.
3. `'개인정보가 아닌 자원 조회는 access_log 를 남기지 않는다'` — `GET /api/v2/r/items` 목록 200(파일 pgr3_2_seed 가 등록하는 자원 중 item 표 자원 이름을 src/server/resources/domains 에서 확인해 쓴다), access_log 증가분 0.
4. `'조회가 404 로 실패하면 access_log 를 남기지 않는다'` — 없는 uuid 로 단건 GET 404, 증가분 0.
5. `'앱 롤은 access_log 에 직접 INSERT 할 수 없다'` — 앱 롤 연결(cobil_app)에서 `INSERT INTO app.access_log ...` 가 42501 로 거부된다(이미 있는 권한 설계 확인용, 이 계약이 권한을 넓히지 않았다는 증거).
REPORT 에 수정 전 실패 출력 한 줄을 붙인다.

## 할 일 2 — 마이그레이션
`db/migrations/0046_access_log_write.sql` 새 파일:
```sql
create or replace function app.record_access(p_access_type text, p_resource_type text, p_resource_id uuid)
returns void
language plpgsql security definer set search_path = pg_catalog, app, pg_temp as $$
begin
  if p_access_type not in ('READ', 'LIST') then
    raise exception 'invalid access_type %', p_access_type using errcode = '22023';
  end if;
  if app.current_company_id() is null then
    raise exception 'no request context' using errcode = '42501';
  end if;
  insert into app.access_log (company_id, branch_id, actor_id, impersonator_id, access_type, resource_type, resource_id, request_id)
  values (
    app.current_company_id(),
    nullif(current_setting('app.branch_id', true), '')::uuid,
    app.current_actor_id(),
    nullif(current_setting('app.impersonator_id', true), '')::uuid,
    p_access_type, p_resource_type, p_resource_id,
    coalesce(app.current_request_id()::text, app.uuidv7()::text)
  );
end $$;
revoke all on function app.record_access(text, text, uuid) from public;
grant execute on function app.record_access(text, text, uuid) to cobil_app;
```
`app.branch_id` 설정 이름이 begin_request 에서 실제로 쓰는 이름인지 0001_init.sql 의 `function app.begin_request` 본문에서 확인하고, 다르면 그 이름으로 바꾸고 REPORT 에 줄 번호를 적는다. `app.current_company_id` 함수 이름도 같은 방식으로 확인한다.

## 할 일 3 — 서버
- `src/server/audit/personalDataTables.ts` 새 파일: `export const PERSONAL_DATA_TABLES: ReadonlySet<string> = new Set(['employee','employment_contract','candidate','application','attendance_day','attendance_event','leave_request','leave_ledger','evaluation','education_record','resignation','severance_pay','party_contact','party_bank_account','privacy_request']);`
- `src/server/audit/recordAccess.ts` 새 파일: `export async function recordAccessIfPersonal(client: PoolClient, table: string, resourceType: string, accessType: 'READ' | 'LIST', resourceId: string | null): Promise<void>` — PERSONAL_DATA_TABLES 에 없으면 바로 반환, 있으면 `SELECT app.record_access($1, $2, $3)` 를 `[accessType, resourceType, resourceId]` 로 실행. 오류는 잡지 않는다(기록 실패 시 조회도 실패해야 한다 — 기록 없는 개인정보 조회 금지).
- `src/app/api/v2/r/[resource]/[id]/route.ts` GET handler: 행을 찾은 뒤 반환 직전에 `await recordAccessIfPersonal(ctx.client, def.table, def.resourceType, 'READ', id)`.
- `src/app/api/v2/r/[resource]/route.ts` GET handler: 목록 조회 성공 뒤 반환 직전에 `await recordAccessIfPersonal(ctx.client, def.table, def.resourceType, 'LIST', null)`.
- PATCH·POST·transition·cancel 은 손대지 않는다(쓰기는 audit_event 트리거가 이미 기록).

## 보고
`REPORT_PGR41-ACL.md` 에 할 일 1 수정 전 실패 출력 한 줄, begin_request 의 지점 설정 이름 확인 줄 번호, 수정 후 PG 시험 파일별 통과 건수 줄, verify 각 명령 exit code.

## 금지
- access_log 에 cobil_app INSERT 권한을 grant 하는 것 금지(0001_init.sql:4311-4312 설계 유지). 쓰기는 app.record_access 함수로만.
- recordAccessIfPersonal 안에서 try/catch 로 기록 실패를 삼키는 것 금지.
- 개인정보 판정을 resource 이름 정규식이나 열 이름 추측으로 하는 것 금지 — PERSONAL_DATA_TABLES 표 이름 허용목록만.
- 목록 조회에서 행마다 기록하는 것 금지(요청당 1행).
- 기존 시험(aal2_sensitive, branch_scope_pen, pgr2c_retention_defaults)의 블록 삭제나 단언 완화 금지, 시험 안에서 ALTER·CREATE 금지.
- 0001~0045 마이그레이션 파일 수정 금지.
- owns 밖 수정 금지. 커밋하지 않는다.
