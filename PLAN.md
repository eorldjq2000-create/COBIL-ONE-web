---
intent: "PGR71-PORTALCTX: 고객 포털 v2 가 운영 역할 cobil_app(nobypassrls)으로 돌면 RLS 컨텍스트가 없어 전부 403/0건이다. 새 SECURITY DEFINER app.portal_begin_request 로 포털 요청 컨텍스트(request_context 행 + ctx_verified)를 세워 cobil_app 에서 포털이 동작하게 한다"
risk: high
base: "edb9559c"
owns:
  - db/migrations/0063_portal_begin_request.sql
  - src/server/portal/w4/auth.ts
  - src/server/portal/w4/definePortalRoute.ts
  - tests/pg/pgr71_portal_cobil_app.test.ts
  - REPORT_PGR71-PORTALCTX.md
owns_source: "클로드 조사(레인 rebuild/pgr35-all HEAD 8a6630f3). resolvePortalPrincipal 호출부는 src/server/portal/w4/definePortalRoute.ts:69 하나뿐(grep -rn resolvePortalPrincipal src tests scripts). verifyPortalAuth(auth.ts:7) 는 호출부 0. definePortalRoute 호출부 12곳(모두 src/app/api/v2/portal 아래): documents/[id]/download/route.ts:7, invoices/route.ts:5, invoices/[id]/route.ts:4, ledger/route.ts:7, me/route.ts:6, me/route.ts:14, orders/route.ts:5, orders/[id]/route.ts:4, shipments/route.ts:5, shipments/[id]/delivery-note/route.ts:4, shipments/[id]/route.ts:4, summary/route.ts:4. definePortalRoute 의 시그니처와 핸들러에 넘기는 session(PortalSessionContext, types.ts:25-34) 모양은 바꾸지 않으므로 호출부 12곳은 수정하지 않는다. GUC app.current_company_id, app.portal_principal_id, app.portal_party_id 를 읽는 SQL 은 db/migrations 전체에 없다(grep). 수정 파일 2개 + 새 파일 3개."
tests_checked: "포털 라우트를 부르는 시험 13개(grep -rln api/v2/portal tests): tests/pg/pgr47_portal_ledger_statement, pgr48_portal_ledger_boundary, pgr50_portal_bundle, pgr55_portal_summary_posted, pgr58_portal_admin_guard, pgr65b_module_gate, w4_u_auth, w4_u_documents, w4_u_http, w4_u_invites, w4_u_patch_me, w4_u_scope, w4_u_summary_delivery. 전부 setPool user postgres(슈퍼유저, RLS 우회)라 결함을 못 잡았다. 전부 수정 금지, verify 포함. w4_u_auth.test.ts:100-118 은 principal 없음과 SUSPENDED, REVOKED 를 403 으로, w4_u_http.test.ts:132-142 는 임의 uuid x-portal-principal-id 위조를 403 으로 단언한다(변경 후에도 같아야 한다). tests/pg/sec_hardening.test.ts:50-76 은 app 스키마의 모든 SECURITY DEFINER 함수가 PUBLIC 실행 차단과 search_path 고정인지 전수 검사한다(고정 목록이 아니라 수정 불필요, owns 밖, verify 포함). tests/e2e/w4/u-server.spec.ts 는 Playwright 라 verify 밖."
verify: npx tsc --noEmit -p . && npm run typecheck:strict && npx vitest run -c vitest.pg.config.mts tests/pg/pgr71_portal_cobil_app.test.ts tests/pg/pgr47_portal_ledger_statement.test.ts tests/pg/pgr48_portal_ledger_boundary.test.ts tests/pg/pgr50_portal_bundle.test.ts tests/pg/pgr55_portal_summary_posted.test.ts tests/pg/pgr58_portal_admin_guard.test.ts tests/pg/pgr65b_module_gate.test.ts tests/pg/w4_u_auth.test.ts tests/pg/w4_u_documents.test.ts tests/pg/w4_u_http.test.ts tests/pg/w4_u_invites.test.ts tests/pg/w4_u_patch_me.test.ts tests/pg/w4_u_scope.test.ts tests/pg/w4_u_summary_delivery.test.ts tests/pg/sec_hardening.test.ts && node scripts/harness/line-guard.mjs && node scripts/harness/kst-guard.mjs && node scripts/harness/error-leak-guard.mjs && node scripts/harness/test-collection-guard.mjs && npm run lint
attempt: 1
open:
  - none
---

# PGR71-PORTALCTX 포털 요청 컨텍스트를 cobil_app 에서 성립시키기

## 확정 사실 (클로드 조사 끝 — 다시 조사하지 마라)
- 운영 풀 역할: `src/server/db/pool.ts:8` `user: 'cobil_app'`. 역할 속성 `db/migrations/0001_init.sql:16` nosuperuser nobypassrls.
- 지금 흐름: `src/server/portal/w4/definePortalRoute.ts:67` BEGIN → `:69` resolvePortalPrincipal → `:71-73` set_config('app.portal_principal_id', 'app.current_company_id', 'app.portal_party_id') → `:74` assertModuleEnabled. app.begin_request 를 부르지 않는다.
- `app.current_company_id()`(`db/migrations/0001_init.sql:3402-3433`, 이후 재정의 없음)는 GUC `app.ctx_verified`='true' + `app.company_id` + `app.request_id` + `app.request_context` 에 (id=request_id, company_id) 행이 있을 때만 회사 id 를 낸다. GUC `app.current_company_id` 는 읽지 않는다.
- 회사 열이 있는 모든 표는 `0001_init.sql:3883-3897` 루프로 FORCE RLS + 정책 `company_branch_scope`: `company_id = app.current_company_id()`, branch_id 열이 있으면 `and (branch_id is null or app.current_company_wide() or branch_id = any(app.current_allowed_branch_ids()))`. `app.company` 는 `0001_init.sql:3901-3903` company_self 정책. portal_principal, party, company 에 포털 전용 정책은 없다. `db/migrations/0045_portal_principal_display_name.sql:1` 은 display_name 열 추가 1줄뿐이고 포털 함수, 정책은 0001, 0033(감사 가림 목록), 0045 어디에도 없다.
- 그래서 cobil_app 에서는 `src/server/portal/w4/auth.ts:16-29` 조회가 0행 → `auth.ts:31-33` 403. 포털 시험 13개는 모두 user postgres 라 RLS 를 우회했다.
- `app.current_company_wide()`(`0001_init.sql:3465-3473`), `app.current_allowed_branch_ids()`(`0001_init.sql:3455-3463`), `app.current_actor_id()`(`0001_init.sql:3435-3443`)도 ctx_verified='true' 일 때만 GUC 를 읽는다.
- 원형 `app.begin_request`(`db/migrations/0031_branch_scope.sql:94-204`): security definer, `set search_path = pg_catalog, app, pg_temp`, `0031_branch_scope.sql:179-181` `insert into app.request_context (id, company_id, user_id, branch_id)`, `0031_branch_scope.sql:184-200` set_config(…, true) 로 app.company_id, app.actor_id, app.request_id, app.ctx_verified, app.branch_id, app.allowed_branch_ids, app.company_wide. 권한 `0031_branch_scope.sql:207-208` revoke from public / grant to cobil_app. 함수는 마이그레이션 실행자 postgres 소유라 함수 안 조회, 삽입이 RLS 를 받지 않는다(`0001_init.sql:4284-4294` 는 표와 시퀀스만 cobil_owner 로 옮긴다).
- `app.request_context`(`0001_init.sql:46-54`): id, company_id NOT NULL, user_id uuid NOT NULL(FK 없음), branch_id, impersonator_id, impersonation_session_id, created_at. cobil_app 은 SELECT 만(`0001_init.sql:4311-4312`).
- 지금 auth.ts 가 검사하는 조건(그대로 옮길 대상, 더하지도 빼지도 마라):
  ① `pp.auth_user_id = 인증 사용자` 이고 party(같은 회사), company 조인이 성립하는 행 전부(`auth.ts:16-29`). 0행 → 403 '활성 포털 계정(principal)이 없습니다'(`auth.ts:31-33`).
  ② 헤더 `x-portal-principal-id` 가 있으면 그 id 로 거르고 0행이면 403 '지정된 포털 계정에 접근할 수 없습니다'(`auth.ts:35`, `auth.ts:39-43`).
  ③ ② 헤더가 없고 `x-company-id` 가 있으면 그 회사 행이 있을 때만 그 회사로 좁힌다(없으면 안 좁힘, `auth.ts:36`, `auth.ts:44-49`).
  ④ 남은 후보 중 status='ACTIVE' 첫 행, 없으면 403 '비활성화되었거나 정지된 포털 계정입니다'(`auth.ts:51-54`).
  회사, 거래처의 활성 여부는 지금 auth.ts 가 검사하지 않으므로 이번에도 넣지 않는다(보고서 '남은 일'에 적기만).
- 반환 모양 `PortalSessionContext`(`src/server/portal/w4/types.ts:25-34`): principalId, companyId, partyId, authUserId, status, partyName, companyName. 핸들러는 이 session 을 그대로 받는다(`definePortalRoute.ts:88-94`).
- 오류 처리: `definePortalRoute.ts:115-126` 은 HttpError 면 그 status, code, message, 그 밖은 500.
- 포털 쿼리의 거래처 경계(같은 회사 다른 거래처 차단)는 RLS 가 아니라 각 쿼리의 조건에 달려 있다. 전수 확인 결과 수정 대상 없음:

| 파일:줄 | 표 | 경계 조건 |
|---|---|---|
| src/server/portal/w4/orders.ts:15, :24, :42 | sales_order | party_id = $2(session.partyId) |
| src/server/portal/w4/orders.ts:53-54 | sales_order_line | :42 에서 party 로 걸러 찾은 주문 id |
| src/server/portal/w4/invoices.ts:16, :25, :45 | tax_invoice | customer_party_id = $2 OR supplier_party_id = $2 |
| src/server/portal/w4/invoices.ts:58-59 | tax_invoice_line | :45 로 찾은 id |
| src/server/portal/w4/ledger.ts:20, :29, :68 | open_item(+journal) | oi.party_id = $2 |
| src/server/portal/w4/shipments.ts:17, :27, :47 | shipment ⋈ sales_order | so.party_id = $2 |
| src/server/portal/w4/shipments.ts:58-59 | shipment_line | :47 로 찾은 id |
| src/server/portal/w4/summary.ts:20, :28, :45 | sales_order, shipment, open_item | party_id = $2 |
| src/server/portal/w4/summary.ts:39-43 | open_item_allocation | 회사만 거르지만 :45 party 로 거른 oi 에 LEFT JOIN |
| src/server/portal/w4/deliveryNote.ts:29 | shipment ⋈ sales_order ⋈ party | so.party_id = $2 |
| src/server/portal/w4/deliveryNote.ts:48 | shipment_line | :29 로 찾은 shipment id |
| src/server/portal/w4/documents.ts:34, :82, :96 | portal_document_access | portal_principal_id = $2(거래처보다 좁음) |
| src/server/portal/w4/principals.ts:21 | portal_principal | pp.id = principalId |
| src/app/api/v2/portal/me/route.ts:25 | portal_principal UPDATE | id = principalId |
| src/server/portal/w4/settings.ts:8 | company_setting | 회사 설정(거래처 무관) |

- 시험 도구: `tests/pg/fixtures/pgr3_0_fixture.ts` 의 initTestDb(`pgr3_0_fixture.ts:71`), createTestToken(`pgr3_0_fixture.ts:26`), makeReq(`pgr3_0_fixture.ts:147`, 임의 헤더 인자 없음 → 헤더 위조 요청은 `new Request` 로 직접, 본보기 `tests/pg/w4_u_http.test.ts:133-141`), cleanupTestDb(`pgr3_0_fixture.ts:138`). 시드 본보기 `tests/pg/pgr50_portal_bundle.test.ts:57-100`(postgres Client 로 portal_principal, party, open_item 삽입. open_item 은 `SET session_replication_role = 'replica'` 안에서, 줄은 `tests/pg/fixtures/portal_posted_lines.ts:5` insertPostedLines). sales_order 삽입 본보기 `tests/pg/pgr2a_read_core.test.ts:57-62`(branch_id = seed.branchAId 포함). cobil_app 풀 본보기 `tests/pg/pgr50_access_log_download.test.ts:56`. `vitest.pg.config.mts:18` COBIL_TEST_GRANT_ALL_MODULES='1' 이라 assertModuleEnabled 'U' 는 통과한다.

## §0 할 일 1번: 실패하는 시험부터
새 파일 `tests/pg/pgr71_portal_cobil_app.test.ts`(200줄 이하)를 먼저 쓰고, §1 전에 돌려 P1, P2 가 실패(403)하는 것을 보고서에 적는다.

셋업: `env = await initTestDb('pgr71_ctx')`. 시드는 postgres Client(`new Client({ ...adminConfig, database: env.testDbName })`)로만 넣는다. 라우트 호출 전 `setPool({ host: '127.0.0.1', port: 5432, user: 'cobil_app', database: env.testDbName })`. 시드 내용:
- 회사 A 거래처 둘: party1 = env.seed.partyId, party2 = 새 party(회사 A, party_code 'PT-71-2').
- 회사 B 거래처 partyB = 새 party(env.seed.companyBId, party_code 'PT-71-B').
- principal: P1(회사 A, party1, authU1, ACTIVE), P2(회사 A, party2, authU2, ACTIVE), PB(회사 B, partyB, authUB, ACTIVE), PX(회사 A, party1, authUX, SUSPENDED). 토큰은 createTestToken(authU1), createTestToken(authU2), createTestToken(authUX).
- sales_order: SO1(회사 A, branch_id = env.seed.branchAId, party1, 'SO-71-1'), SO2(회사 A, branch_id = env.seed.branchAId, party2, 'SO-71-2'). branch_id 를 꼭 넣는다(지점 RLS 조건까지 통과하는지 보는 것이다).
- open_item: insertPostedLines(client, env.seed.companyAId, env.seed.arAccountId, [party1, party2]) 로 줄 2개 → replica 안에서 OI1(party1, AR, 1000, OPEN), OI2(party2, AR, 2000, OPEN).

| 이름 | 요청 | 기대 |
|---|---|---|
| P1 | authU1 토큰으로 GET /api/v2/portal/orders, GET /api/v2/portal/ledger | 둘 다 200. orders rows 의 id 배열 = [SO1], total = 1. ledger rows 의 id 배열 = [OI1] |
| P2 | authU2 토큰으로 GET orders, GET ledger, GET /api/v2/portal/orders/{SO1} | orders, ledger 는 200 이고 id 배열이 각각 [SO2], [OI2](SO1, OI1 없음). orders/{SO1} 은 404 |
| P3 | authU1 토큰 + 헤더 `x-portal-principal-id: PB.id` 로 GET orders(`new Request` 직접) | 403, body.error.code = 'FORBIDDEN' |
| P4 | authUX 토큰으로 GET orders | 403, body.error.code = 'FORBIDDEN' |
| P5 | cobil_app Client 직접(라우트 없이): BEGIN → `select set_config('app.company_id', $1, true), set_config('app.ctx_verified', 'true', true), set_config('app.request_id', gen_random_uuid()::text, true)`($1 = companyA) → `select count(*)::int from app.portal_principal` 와 `select count(*)::int from app.sales_order` → ROLLBACK | 둘 다 0(request_context 행 없는 위조 GUC 는 통하지 않는다) |
| P6 | cobil_app Client 직접: `select app.portal_begin_request($1, null, null)`($1 = authUX) | 오류 code '42501', message 'PORTAL_PRINCIPAL_INACTIVE' |

P5, P6 의 cobil_app Client 는 `new Client({ host: '127.0.0.1', port: 5432, user: 'cobil_app', database: env.testDbName })`. afterAll 에서 Client 둘 end, closePool, cleanupTestDb(env.testDbName).

## §1 새 마이그레이션 `db/migrations/0063_portal_begin_request.sql`
0062 는 다른 계약 예약이라 쓰지 않는다. 파일 끝 개행, BOM 없음. 아래 SQL 을 그대로 쓴다.

```sql
create function app.portal_begin_request(
  p_auth_user_id uuid,
  p_principal_id uuid default null,
  p_company_id uuid default null
) returns jsonb
language plpgsql security definer set search_path = pg_catalog, app, pg_temp as $$
declare
  v_row record;
  v_req_id uuid;
begin
  if p_auth_user_id is null or not exists (
    select 1 from app.portal_principal pp
    join app.party p on p.id = pp.party_id and p.company_id = pp.company_id
    join app.company c on c.id = pp.company_id
    where pp.auth_user_id = p_auth_user_id
  ) then
    raise exception 'PORTAL_NO_PRINCIPAL' using errcode = '42501';
  end if;

  if p_principal_id is not null and not exists (
    select 1 from app.portal_principal pp
    join app.party p on p.id = pp.party_id and p.company_id = pp.company_id
    join app.company c on c.id = pp.company_id
    where pp.auth_user_id = p_auth_user_id and pp.id = p_principal_id
  ) then
    raise exception 'PORTAL_PRINCIPAL_FORBIDDEN' using errcode = '42501';
  end if;

  select pp.id as principal_id, pp.company_id, pp.party_id, pp.auth_user_id, pp.status,
         p.legal_name as party_name, c.legal_name as company_name
    into v_row
  from app.portal_principal pp
  join app.party p on p.id = pp.party_id and p.company_id = pp.company_id
  join app.company c on c.id = pp.company_id
  where pp.auth_user_id = p_auth_user_id
    and pp.status = 'ACTIVE'
    and (p_principal_id is null or pp.id = p_principal_id)
    and (
      p_principal_id is not null or p_company_id is null
      or pp.company_id = p_company_id
      or not exists (
        select 1 from app.portal_principal q
        join app.party qp on qp.id = q.party_id and qp.company_id = q.company_id
        join app.company qc on qc.id = q.company_id
        where q.auth_user_id = p_auth_user_id and q.company_id = p_company_id
      )
    )
  order by pp.created_at, pp.id
  limit 1;

  if not found then
    raise exception 'PORTAL_PRINCIPAL_INACTIVE' using errcode = '42501';
  end if;

  v_req_id := app.uuidv7();
  insert into app.request_context (id, company_id, user_id, branch_id)
  values (v_req_id, v_row.company_id, v_row.principal_id, null);

  perform set_config('app.company_id', v_row.company_id::text, true);
  perform set_config('app.actor_id', '', true);
  perform set_config('app.request_id', v_req_id::text, true);
  perform set_config('app.ctx_verified', 'true', true);
  perform set_config('app.branch_id', '', true);
  perform set_config('app.company_wide', 'true', true);
  perform set_config('app.allowed_branch_ids', '{}', true);
  perform set_config('app.portal_principal_id', v_row.principal_id::text, true);
  perform set_config('app.portal_party_id', v_row.party_id::text, true);

  return jsonb_build_object(
    'principalId', v_row.principal_id, 'companyId', v_row.company_id,
    'partyId', v_row.party_id, 'authUserId', v_row.auth_user_id,
    'status', v_row.status, 'partyName', coalesce(v_row.party_name, ''),
    'companyName', coalesce(v_row.company_name, '')
  );
end; $$;

revoke all on function app.portal_begin_request(uuid, uuid, uuid) from public;
grant execute on function app.portal_begin_request(uuid, uuid, uuid) to cobil_app;
```
- 인자가 셋인 이유: `auth.ts:36`, `auth.ts:44-49` 의 `x-company-id` 좁히기를 그대로 옮기기 위해서다(두 인자로 줄이면 기존 동작이 사라진다).
- 반환이 jsonb 인 이유: `returns table(company_id …)` 는 plpgsql 안에서 같은 이름 열과 모호성 오류를 낸다.
- `app.company_wide = 'true'`: 포털 거래처는 회사의 모든 지점에서 생긴 자기 거래처 행을 봐야 한다(SO1, SO2 처럼 branch_id 가 있는 주문). 거래처 경계는 위 표의 쿼리 조건이 지킨다.
- `app.actor_id = ''`: 포털 사용자는 member 가 아니다. current_actor_id() 는 NULL, audit_event.actor_id 는 NULL 허용(`0001_init.sql:3266`).
- request_context.user_id 에는 principal id 를 넣는다(NOT NULL, FK 없음).

## §2 `src/server/portal/w4/auth.ts` 의 resolvePortalPrincipal(`auth.ts:11-65`) 본문 교체
시그니처 `(client, authUserId, req?) => Promise<PortalSessionContext>` 는 유지한다. 본문 순서:
1. 파일 상단 상수 `const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;`
2. authUserId 가 UUID_RE 에 안 맞으면 DB 를 부르지 않고 `throw new HttpError(403, 'FORBIDDEN', '활성 포털 계정(principal)이 없습니다')`(PG 22P02 → 500 방지).
3. `const rawPrincipal = req?.headers.get('x-portal-principal-id') || null;` 값이 있고 UUID_RE 에 안 맞으면 DB 를 부르지 않고 `throw new HttpError(403, 'FORBIDDEN', '지정된 포털 계정에 접근할 수 없습니다')`(지금은 걸러서 0행 → 같은 403).
4. `const rawCompany = req?.headers.get('x-company-id') || null;` UUID_RE 에 안 맞으면 null 로 넘긴다(지금은 일치 행이 없어 안 좁힘 → 같은 결과).
5. `const res = await client.query('SELECT app.portal_begin_request($1, $2, $3) AS s', [authUserId, principalId, companyId])` 를 try 로 감싼다. catch 에서 `err?.code === '42501'` 이고 message 가 아래 셋 중 하나면 해당 HttpError(403, 'FORBIDDEN', 기존 문구)를 던지고, 그 밖의 오류는 그대로 다시 던진다(→ definePortalRoute 의 500).

| SQL message | HttpError message(auth.ts 기존 문구 그대로) |
|---|---|
| PORTAL_NO_PRINCIPAL | 활성 포털 계정(principal)이 없습니다 |
| PORTAL_PRINCIPAL_FORBIDDEN | 지정된 포털 계정에 접근할 수 없습니다 |
| PORTAL_PRINCIPAL_INACTIVE | 비활성화되었거나 정지된 포털 계정입니다 |

6. `return res.rows[0].s as PortalSessionContext;`(jsonb 키가 `types.ts:25-34` 필드명과 같다).
- verifyPortalAuth(`auth.ts:7-9`)는 그대로 둔다.

## §3 `src/server/portal/w4/definePortalRoute.ts`
- `definePortalRoute.ts:71-73` set_config 세 줄만 지운다(함수가 같은 트랜잭션 안에서 이미 세팅한다). `definePortalRoute.ts:67` BEGIN, `definePortalRoute.ts:69` resolvePortalPrincipal 호출, `definePortalRoute.ts:74` assertModuleEnabled 는 그대로. 다른 줄은 바꾸지 않는다.

## §4 보고서 `REPORT_PGR71-PORTALCTX.md`
§0 실패 출력(P1, P2 403), 수정 후 verify 전체 출력 끝 30줄, 바꾼 파일 목록, '남은 일' 두 줄: ① 회사, 거래처 비활성 시 포털 차단은 지금도 없다(사업 결정 필요) ② `src/app/api/v2/portal/invites/accept/route.ts:49-52` 는 definePortalRoute 를 안 타고 컨텍스트 없이 portal_invite 를 조회하므로 cobil_app 에서 0행이 된다(이번 범위 밖, 다음 계약).

## 금지
- 포털 시험 13개(tests_checked 목록)와 `tests/pg/sec_hardening.test.ts` 수정 금지. 새 시험의 라우트 호출을 postgres 풀로 돌리기 금지(cobil_app 풀만).
- RLS 끄기, `alter table … disable row level security` 또는 `no force row level security`, `set row_security = off`, cobil_app 에 BYPASSRLS 부여, cobil_app 에 표 직접 권한(예: GRANT INSERT ON app.request_context) 추가 금지.
- `alter function app.portal_begin_request … owner to cobil_owner` 금지(cobil_owner 는 표 소유자라 FORCE RLS 를 받아 함수 안 조회가 0행이 된다).
- 함수 안 `exception when others` 금지. auth.ts catch 에서 모든 오류를 403 으로 삼키기 금지(위 표의 세 message 만 403).
- `definePortalRoute.ts:71-73` 외의 definePortalRoute 줄 수정 금지, `auth.ts:7-9` verifyPortalAuth 수정 금지.
- 포털 쿼리 파일(orders.ts, invoices.ts, ledger.ts, shipments.ts, summary.ts, deliveryNote.ts, documents.ts, principals.ts, settings.ts) 수정 금지 — 위 표대로 거래처 조건이 이미 있다.
- 기능 삭제, 단언 완화, skip, 503 으로 막기 금지. 0062 번호 사용 금지. 커밋 금지(클로드가 검수 후 커밋).
