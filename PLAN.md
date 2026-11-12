---
intent: "PGR65B-MODGATE: 서버가 v2 요청마다 경로·리소스·본문으로 W4 모듈을 판정해 산 모듈만 통과시키고(표에 없으면 403 MODULE_UNMAPPED, 행 없으면 꺼짐, READ_ONLY 는 GET 만), 묶음 보정으로 KST 날짜 경계 결함(세션 TZ 가 UTC 면 하루 경계가 KST 18:00 으로 밀림)을 고친다"
risk: high
design: "docs/design/module-activation/PRD.md, SPEC.md(하단 '검수 반영 R1~R7' 이 앞 절보다 우선), FLOW.md, WIREFRAME.md — 이번 범위 SPEC F2 + R2 + 시험 T2-1~T2-4. F1·R1·R3·R7(Q1)·F6 은 PGR65A(병합 aea6c081), F3·F4·R4·R5·R7(Q2) 는 PGR65C, R6(me/flags access_mode·SubscriptionGuard·화면) 은 다음 계약"
owns:
  - src/server/modules/routeModuleMap.ts
  - src/server/modules/resourceModuleMap.ts
  - src/server/modules/assertRouteModules.ts
  - src/server/modules/readModules.ts
  - src/server/modules/checkModule.ts
  - src/server/modules/catalog.ts
  - src/server/http/defineRoute.ts
  - src/server/portal/w4/definePortalRoute.ts
  - src/server/hr/w4/selfAttendance.ts
  - src/server/analytics/w4/bi.ts
  - src/server/modules/routeModuleMap.test.ts
  - src/server/modules/moduleGate.test.ts
  - src/server/http/__tests__/defineRouteModule.test.ts
  - tests/pg/pgr65b_module_gate.test.ts
  - tests/pg/pgr65b_kst_boundary.test.ts
  - tests/pg/wl4_modules.test.ts
  - tests/pg/pgr4_h_before_tx.test.ts
  - tests/pg/wl4_modules_routes.test.ts
  - tests/pg/auth.test.ts
  - tests/pg/w4_c_integration.test.ts
  - tests/pg/pgr65a_module_purchase.test.ts
  - tests/pg/pgr65a_module_access.test.ts
  - tests/pg/pgr65a_module_guard.test.ts
  - tests/pg/pgr55_portal_summary_posted.test.ts
  - tests/pg/w4_u_http.test.ts
  - tests/pg/aal2_sensitive.test.ts
  - tests/pg/branch_scope_pen.test.ts
  - tests/pg/w4_purchase_order_form.test.ts
  - tests/pg/pgr2b_party_flow.test.ts
  - tests/pg/pgr2b_item_preset.test.ts
  - tests/pg/pgr2c_export.test.ts
  - tests/pg/pgr2a_read_core.test.ts
  - tests/pg/w4_h_public_apply.test.ts
  - tests/pg/w4_n_planning.test.ts
  - tests/pg/w4_f_journal.test.ts
  - tests/pg/pgr50_self_attendance_state.test.ts
  - tests/pg/pgr55_self_attendance_noperm.test.ts
  - tests/pg/w4_d_bi.test.ts
  - tests/pg/w4_d_http.test.ts
  - REPORT_PGR65B-MODGATE.md
owns_source: "클로드 조사(레인 기준 rebuild/pgr35-all HEAD aea6c081). 바뀌는 함수와 호출부 전부: (1) defineRoute(src/server/http/defineRoute.ts:20, 시그니처 불변·동작 변경) — src/app/api/v2 아래 route.ts 250개 중 defineRoute 를 직접 import 하는 파일 200개(grep -rl \"server/http/defineRoute\" src --include=*.ts | grep -v test), 래퍼 4곳 financeRoute src/server/finance/w4/schema.ts:67, productionRoute src/server/production/w4/schema.ts:171, publicRecruitingRoute src/server/hr/w4/recruitingPublic.ts:17(hrRoute 로 감쌈, hrRoute 사용 라우트 17개), 그리고 r/d 동적 라우트 src/app/api/v2/r/[resource]/route.ts·[id]/route.ts·[id]/cancel·[id]/transition, src/app/api/v2/d/[doc]/route.ts:16·[id]/confirm/route.ts:16·[id]/lines/route.ts — 이 라우트 파일들은 고치지 않는다(경로에서 판정). defineRoute 를 쓰지 않는 v2 라우트(me/flags, me, me/session, onboarding/*, invites/accept, impersonation/sessions/[id]/end, portal/invites/accept, billing/payments/webhook, files/upload/[token], recruiting/public/resolve, cron/* 4개)는 이번 판정 밖이다. (2) definePortalRoute(src/server/portal/w4/definePortalRoute.ts:9) — 호출부 portal 라우트 11개(documents/[id]/download, invoices, invoices/[id], ledger, me, orders, orders/[id], shipments, shipments/[id], shipments/[id]/delivery-note, summary). (3) assertModuleEnabled(src/server/modules/checkModule.ts:11, 4번째 인자 method 추가·생략 시 'POST' 로 취급) — 호출부 defineRoute.ts:70, :91(이번에 assertRouteModules 로 옮김), 새 assertRouteModules.ts, definePortalRoute.ts(새), 시험 tests/pg/wl4_modules_routes.test.ts:15,233,263, src/server/http/__tests__/defineRouteModule.test.ts:42,70,96,119. (4) isModuleEnabled(readModules.ts:46) — 호출부 checkModule.ts:18 하나(이번에 readModuleAccess 로 교체, isModuleEnabled 는 남김). (5) readCompanyModules(readModules.ts:12, 반환형 불변) — 호출부 src/server/auth/readFeatureFlags.ts:10(→ src/app/api/v2/me/flags/route.ts) 하나 + 시험 tests/pg/wl4_modules.test.ts:187, tests/pg/wl4_modules_routes.test.ts:221. (6) getDefaultModuleFlags(catalog.ts:168) — 호출부 readModules.ts:16 하나. W4_MODULES·ALL_W4_MODULE_IDS 를 import 하는 곳은 readModules.ts 와 tests/pg/wl4_modules.test.ts:16 뿐(apps/admin 0건 — 관리자 앱 정렬 영향 없음). (7) KST 보정: recordSelfAttendance·listSelfAttendanceToday(selfAttendance.ts:68,90) 호출부 src/app/api/v2/hr/me/attendance/route.ts:13,22 하나씩. getBiAnalytics(bi.ts:21) 호출부 src/app/api/v2/analytics/bi/route.ts:11, src/server/analytics/w4/exports.ts:48. 마이그레이션 없음(DB 변경 없음 — access_mode 칸은 0060, cobil_app SELECT 권한은 0037:17 의 표 단위 grant 가 새 칸까지 덮는다)."
tests_checked: "시험 DB 전 모듈 부여: scripts/db/migrate.mjs 는 process.env.COBIL_TEST_GRANT_ALL_MODULES === '1' 이고 app.company_feature_module·app.company 가 있을 때 AFTER INSERT ON app.company 트리거 test_grant_all_modules(W4 18행 enabled=true, access_mode 기본 'ON')를 만들고, vitest.pg.config.mts test.env 에 COBIL_TEST_GRANT_ALL_MODULES: '1' 이 있다(PGR65A). 그래서 PG 시험의 시드 회사는 모두 18개 모듈이 켜진 채로 시작하고, 경로 판정이 바뀌어도 기존 라우트 시험은 통과한다. 예외(깨지는 기존 시험, 각각 §6 에서 지정한 줄만 고친다): src/server/http/__tests__/defineRouteModule.test.ts:95-116(module 없는 /api/v2/test 를 200 으로 기대 — 이제 표에 없는 경로라 403), tests/pg/wl4_modules.test.ts:184-192(행 없는 회사 전부 true 기대), :194-205·:207-229(이 파일은 :67-68 에서 트리거 변수를 꺼 I 행이 없는데 I true 기대), :279-305(I 행 없음), :307-331(/api/v2/common/test 는 표에 없음), tests/pg/pgr4_h_before_tx.test.ts:14(/api/hook 은 표에 없음, 201 기대). 안 깨지는 것 확인: tests/pg/auth.test.ts(/api/test 지만 단언 전부 401 :83,99,114,130,145 — 인증 실패가 모듈 판정보다 먼저), tests/pg/wl4_modules_routes.test.ts(모듈 끄고 403 기대·:268 은 module 선언 + 목킹 503), tests/pg/w4_c_integration.test.ts:29,36(modules: expect.any(Object)), pgr65a_* 3개(billing 경로 = B 늘 켜짐, G3 는 src 에 시험 변수 누출 금지 문자열 검사). checkModule 이름이 들어간 src/app/api/**·src/lib/**·src/services/** 시험 약 70개는 checkModuleEntitlement 등 다른 파일이라 무관(grep 원문 확인). selfAttendance·definePortalRoute 를 import 하는 시험은 없고, w4/bi 는 tests/pg/w4_d_bi.test.ts 하나. owns 의 기존 시험 중 고치는 것은 위 3개 파일의 지정 줄뿐이고 나머지는 회귀 확인용(수정 금지). 전체 PG 시험(87개 파일+)은 클로드가 검수 때 원격 검증으로 돈다."
verify: npx tsc --noEmit -p . && npm run typecheck:strict && npx vitest run src/server/modules/routeModuleMap.test.ts src/server/modules/moduleGate.test.ts src/server/http/__tests__/defineRouteModule.test.ts && npx vitest run -c vitest.pg.config.mts tests/pg/pgr65b_module_gate.test.ts tests/pg/pgr65b_kst_boundary.test.ts tests/pg/wl4_modules.test.ts tests/pg/wl4_modules_routes.test.ts tests/pg/auth.test.ts tests/pg/pgr4_h_before_tx.test.ts tests/pg/w4_c_integration.test.ts tests/pg/pgr65a_module_purchase.test.ts tests/pg/pgr65a_module_access.test.ts tests/pg/pgr65a_module_guard.test.ts tests/pg/pgr55_portal_summary_posted.test.ts tests/pg/w4_u_http.test.ts tests/pg/aal2_sensitive.test.ts tests/pg/branch_scope_pen.test.ts tests/pg/w4_purchase_order_form.test.ts tests/pg/pgr2b_party_flow.test.ts tests/pg/pgr2b_item_preset.test.ts tests/pg/pgr2c_export.test.ts tests/pg/pgr2a_read_core.test.ts tests/pg/w4_h_public_apply.test.ts tests/pg/w4_n_planning.test.ts tests/pg/w4_f_journal.test.ts tests/pg/pgr50_self_attendance_state.test.ts tests/pg/pgr55_self_attendance_noperm.test.ts tests/pg/w4_d_bi.test.ts tests/pg/w4_d_http.test.ts && node scripts/harness/line-guard.mjs && node scripts/harness/kst-guard.mjs && node scripts/harness/error-leak-guard.mjs && node scripts/harness/test-collection-guard.mjs && npm run lint
attempt: 1
open:
  - "포털 RLS 전제: definePortalRoute 는 begin_request 없이 app.current_company_id 만 set_config 한다(src/server/portal/w4/definePortalRoute.ts:70-72). app.company_feature_module 의 RLS(db/migrations/0037_feature_modules.sql:20-22)는 app.current_company_id() 함수(0001_init.sql:3402-3430, app.ctx_verified 필요)를 쓰므로 cobil_app 연결이면 행이 안 보여 포털 전부가 MODULE_DISABLED 가 된다. 기존 포털 쿼리(예 src/server/portal/w4/orders.ts:12-18 app.sales_order)도 같은 연결·같은 RLS 라 운영 연결 역할을 정하는 문제는 이 계약 이전부터 있다. 포털 시험은 setPool({ user: 'postgres' })로 돈다(tests/pg/pgr55_portal_summary_posted.test.ts:57). 이번 계약은 기존 포털 쿼리와 같은 연결로 판정하고, 운영 포털 DB 역할은 사장님 결정 없이 클로드가 별도 조사 건으로 남긴다."
---

# PGR65B-MODGATE 서버 모듈 판정(F2·R2) + KST 날짜 경계 보정

## 확정 사실 (클로드 조사 끝 — 다시 조사하지 마라)
- 판정 지점은 `src/server/http/defineRoute.ts`(197줄) 두 곳: 대리 접속 `:66-74`(지금 `definition.module` 있을 때만 `:68-72`), 일반 `:77-105` authorize 안 `:90-92`(멤버십 확인 `:78-88` 뒤, 권한 can() `:93-103` 앞). 스키마 검증 `:58-64`는 authorize 보다 먼저 돈다(그래서 쿼리 스키마가 있는 GET 은 빈 쿼리로 부르면 모듈 판정 전에 400 이 난다).
- 지금 동작: `src/server/modules/readModules.ts:16` 기본값 전부 true(`catalog.ts` defaultEnabled 18개 전부 true), `:33-36` 표 없음(42P01)이면 전부 켜짐, `:52` 등록 안 된 모듈 키는 통과, `:56` `!== false`. `checkModule.ts:16-25` 는 HttpError 가 아닌 오류를 503 `MODULE_CHECK_FAILED` 로 바꾼다(`tests/pg/wl4_modules_routes.test.ts:224-237` 이 이것을 검사 — 유지).
- 서버 표 `app.company_feature_module`(PK company_id·module_id, enabled, PGR65A 가 더한 `access_mode text not null default 'ON' check in ('ON','READ_ONLY')` `db/migrations/0060_module_purchase.sql:5`). cobil_app 은 자기 회사 행 SELECT 만(`0037_feature_modules.sql:17-22`).
- W4 id 18개(`src/server/modules/catalog.ts:4-22`). 늘 켜짐 = C, B, Z, X, AD(PRD 대응표). 판매 모듈 대응: core→I,G,D / scm→L,T / production→N / sales→S,P,U / finance→F / hr→H / approval→A / qms→Q.
- 리소스 등록부(`src/server/resources/index.ts:19-31`)는 도메인 하위 파일 46개에서 자원 이름 238개를 모은다. `bank_budget_payroll_*.ts` 는 `resource('<table>', …)` 도우미로 이름을 `<table 의 _ 를 - 로>s` 로 만든다(`bank_budget_payroll_fields.ts:15-21`). 문서 등록부 `src/server/documents/index.ts:20-31` getDocument 는 header 가 리소스 이름(`purchase-orders`, `purchase-requisitions`; `sales-quotations` 문서는 어디서도 등록되지 않는다).
- 가져오기 대상 등록부 `src/server/import/targets/registry.ts:6-10` = party, item, journal_entry. 내보내기 표 `src/app/api/v2/exports/route.ts:5-13` ALLOWED_EXPORT_TABLES = party, item, sales_order, shipment, journal_entry, journal_line, stock_balance. `imports/route.ts` 는 POST 만(본문 target_type), `import-presets/route.ts` 는 POST(본문 target_type)·GET, `imports/[id]/{mapping,preview,validate,rollback,run}` 은 본문에 대상이 없고 `app.import_job.target_type`(`db/migrations/0001_init.sql:3074-3079`)에 있다.
- v2 최상위 디렉터리 39개와 2단 경로 목록은 §2 표에 전부 반영했다(`find src/app/api/v2 -name route.ts` 250개).
- 포털: `definePortalRoute.ts:68` resolvePortalPrincipal, `:70-72` set_config 3줄, catch `:113-124` 가 HttpError 를 그대로 응답으로 바꾼다. 파일 129줄.
- 시험 DB 는 COBIL_TEST_GRANT_ALL_MODULES 트리거로 회사 INSERT 때 W4 18행이 켜진다(`scripts/db/migrate.mjs`, `vitest.pg.config.mts` test.env). `tests/pg/wl4_modules.test.ts:67-68` 만 변수를 꺼서 행이 없다.
- 시험 도구: `tests/pg/fixtures/pgr3_0_fixture.ts` initTestDb(prefix)·createTestToken(authUserId)(aal2 토큰, `:26-39`)·makeReq({method,url,token,companyId,body,idemKey})(`:147-`)·cleanupTestDb·adminConfig. SeedData(`tests/pg/fixtures/seed.ts:4-23`) companyAId·userAId·memberAId·branchAId·companyBId·userBId·memberBId·partyId. 오류 단언 형태 `(await res.json()).error.code`.
- KST 결함(클로드 확정): `(X)::date AT TIME ZONE 'Asia/Seoul'` 은 date → 세션 TimeZone 자정 timestamptz → 서울 지역 timestamp 로 해석돼 세션 TZ 가 UTC 이면 하루 경계가 KST 18:00 으로 밀린다. 저장소 어디에도 연결 세션 timezone 설정이 없다(운영 DB 기본 UTC). 결함 줄: `src/server/hr/w4/selfAttendance.ts:46`, `:100`, `:101`, `src/server/analytics/w4/bi.ts:94`, `:95`. 서버 함수는 client 를 인자로 받으므로(`listSelfAttendanceToday(ctx)` ctx.client `selfAttendance.ts:90-91`, `recordSelfAttendance(ctx)` `:68-69`, `getBiAnalytics(client, …)` `bi.ts:21-22`) 시험에서 `SET TIME ZONE 'UTC'` 를 건 연결을 직접 넣어 통째로 부를 수 있다.
- 줄 수 래칫: `node scripts/harness/line-guard.mjs` 는 200줄 넘는 src 파일 수를 래칫한다. defineRoute.ts 197줄 → 수정 뒤 200줄 이하. catalog.ts 190줄, definePortalRoute.ts 129줄, selfAttendance.ts 113줄, bi.ts 174줄.

## §0 할 일 1번: 실패하는 시험부터
아래 새 시험 4개를 먼저 쓰고 돌려 실패를 확인한 뒤(실패 이름을 보고서에 적는다) §1 부터 구현한다.

### `src/server/modules/routeModuleMap.test.ts` (기본 vitest, node — T2-1 정적·T2-2)
1. `T2-1 정적: v2 route.ts 250개 전부 해석된다`: `fs.readdirSync` 재귀로 `src/app/api/v2` 아래 `route.ts` 를 모은다(개수 `toBeGreaterThanOrEqual(250)`). 파일 경로에서 `src/app` 을 떼고 `/route.ts` 를 뗀 것을 pathname 으로 쓴다. 대괄호 구간 치환: `[resource]` → `getAllResources()` 이름 전부(각각 따로 판정), `[doc]` → `'purchase-orders'`, `'purchase-requisitions'` 둘(`getDocument('purchase-requisitions')` 를 먼저 한 번 불러 등록), 그 밖의 `[...]` → `'00000000-0000-4000-8000-000000000001'`. input: pathname 이 `/api/v2/imports` 면 `{ target_type: 'party' }`, `/api/v2/import-presets` 면 `{ target_type: 'item' }`, `/api/v2/exports` 면 `{ scope: { tables: ['party'] } }`, 그 밖은 undefined. `resolveRouteModules({ pathname, input })` 의 kind 가 `'unmapped'` 인 pathname 목록이 `[]` 와 같다(`toEqual([])`).
2. `리소스 표 = 등록부`: `Object.keys(RESOURCE_MODULES).sort()` 가 `getAllResources().map(r => r.name).sort()` 와 같고(`toEqual`), 값은 전부 `ALL_W4_MODULE_IDS` 안에 있다.
3. `T2-2 표에 없는 경로`: `'/api/v2/common/test'`, `'/api/v2/test'`, `'/api/test'`, `'/api/v2/engines/unknown'`, `'/api/v2/r/no-such-resource'`, `'/api/v2/d/no-such-doc'` → kind `'unmapped'`. `'/api/v2/imports'` + input `{ target_type: 'zzz' }` → `'unmapped'`. `'/api/v2/exports'` + `{ scope: { tables: ['party', 'zzz'] } }` → `'unmapped'`.
4. `판정 순서`: declared `'F'` + pathname `'/api/v2/inventory/x'` → `{ kind: 'modules', ids: ['F'] }`. declared 없음 + `'/api/v2/r/journal-entries'` → ids `['F']`. `'/api/v2/d/purchase-orders/00000000-0000-4000-8000-000000000001/confirm'` → ids `['P']`. `'/api/v2/engines/approval/act'` → `['A']`, `'/api/v2/engines/payroll/x'` → `['H']`, `'/api/v2/engines/mrp/x'` → `['N']`, `'/api/v2/engines/vat/x'` → `['F']`, `'/api/v2/portal/summary'` → `['U']`, `'/api/v2/billing/rights'` → `['B']`, `'/api/v2/me/test'` → `['C']`, `'/api/v2/exports'` + `{ scope: { tables: ['shipment', 'journal_entry', 'journal_line'] } }` → ids `['L', 'F']`(중복 제거, 입력 순서), `'/api/v2/exports/company'` → `['Z']`, `'/api/v2/import-presets'` + undefined → `['Z']`, `'/api/v2/imports/00000000-0000-4000-8000-000000000001/run'` → `{ kind: 'import_job', jobId: '00000000-0000-4000-8000-000000000001' }`, `'/api/v2/imports/not-a-uuid/run'` → ids `['C']`.

### `src/server/modules/moduleGate.test.ts` (기본 vitest, node — 가짜 client)
가짜 client = `{ query: vi.fn() }`. 각 시험 앞에 `vi.restoreAllMocks()`.
1. `늘 켜짐은 조회 없이 ON`: `assertModuleEnabled(fake, 'co', 'B', 'POST')` resolve, `fake.query` 호출 0회.
2. `행 없음 = 꺼짐`: query → `{ rows: [] }` → `assertModuleEnabled(fake, 'co', 'L', 'GET')` 가 `{ status: 403, code: 'MODULE_DISABLED' }` 로 reject.
3. `enabled=false = 꺼짐`: rows `[{ enabled: false, access_mode: 'ON' }]` → 403 MODULE_DISABLED.
4. `READ_ONLY`: rows `[{ enabled: true, access_mode: 'READ_ONLY' }]` → method 'GET', 'HEAD' 는 resolve, 'POST'·'PATCH'·'DELETE' 와 method 생략은 `{ status: 403, code: 'MODULE_READ_ONLY' }`.
5. `등록 안 된 키 = 꺼짐`: `assertModuleEnabled(fake, 'co', 'NOPE', 'GET')` → 403 MODULE_DISABLED, query 0회.
6. `표 없음(42P01) = 503`: query 가 `Object.assign(new Error('x'), { code: '42P01' })` 를 throw → `assertModuleEnabled(...'L','GET')` 는 `{ status: 503, code: 'MODULE_STATE_UNAVAILABLE' }`, `readCompanyModules(fake, 'co')` 도 같은 값으로 reject.
7. `readCompanyModules 기본값`: rows `[]` → C·B·Z·X·AD 만 true, 나머지 13개 false. rows `[{ module_id: 'f', enabled: true, access_mode: 'READ_ONLY' }]` → F true.
8. `getDefaultModuleFlags`: C·B·Z·X·AD 만 true, 나머지 false. `ALWAYS_ON_W4_MODULE_IDS` 가 `['C','B','Z','X','AD']`.
9. `assertRouteModules import_job`: `vi.spyOn(checkModule, 'assertModuleEnabled').mockResolvedValue(undefined)`(`import * as checkModule from './checkModule'`). query → `{ rows: [{ target_type: 'journal_entry' }] }`, req = `new Request('http://localhost/api/v2/imports/00000000-0000-4000-8000-000000000001/run', { method: 'POST' })` → `assertRouteModules(fake, 'co', { req, input: {} })` 뒤 spy 가 `(fake, 'co', 'F', 'POST')` 로 1회 호출. rows `[]` → `'C'` 로 1회. rows `[{ target_type: 'zzz' }]` → `{ status: 403, code: 'MODULE_UNMAPPED' }` reject, spy 0회.
10. `assertRouteModules 표 없음`: req `http://localhost/api/v2/common/x`(GET) → `{ status: 403, code: 'MODULE_UNMAPPED' }`, spy 0회.

### `tests/pg/pgr65b_module_gate.test.ts` (PG — T2-1 실제 요청·T2-2·T2-3·T2-4·포털·가져오기)
셋업: `env = await initTestDb('pgr65b_gate')`, `admin = new Client({ ...adminConfig, database: env.testDbName })` 연결, `tokenA = await createTestToken(env.seed.userAId)`, `tokenB = await createTestToken(env.seed.userBId)`. 회사 B 를 '행 없는 회사'로 만든다: `DELETE FROM app.company_feature_module WHERE company_id = $1`(companyBId). 이 파일 시간 제한 `{ timeout: 180000 }`. afterAll: admin.end, `cleanupTestDb(env.testDbName)`. 응답 코드 읽기 도우미 `codeOf(res) = (await res.clone().json().catch(() => ({})))?.error?.code`. `MODULE_CODES = ['MODULE_DISABLED', 'MODULE_UNMAPPED', 'MODULE_READ_ONLY', 'MODULE_STATE_UNAVAILABLE']`.
1. `G1 (T2-1 실제 요청, r 전부)`: `getAllResources()` 이름마다 `GET` 함수(`src/app/api/v2/r/[resource]/route.ts`)를 `makeReq({ method: 'GET', url: '/api/v2/r/' + name, token: tokenB, companyId: companyBId })`, `{ params: Promise.resolve({ resource: name }) }` 로 부른다. `RESOURCE_MODULES[name]` 가 `ALWAYS_ON_W4_MODULE_IDS` 에 있으면 코드가 MODULE_CODES 에 없다, 아니면 status 403·코드 `MODULE_DISABLED`. 같은 이름을 tokenA·companyAId 로 부르면 코드가 MODULE_CODES 에 없다. 실패한 이름 목록을 모아 마지막에 `toEqual([])` 한 번으로 단언한다.
2. `G2 (T2-1 실제 요청, d)`: `POST` 함수(`d/[doc]/[id]/confirm/route.ts`)를 doc `purchase-orders`·`purchase-requisitions` 마다 body `{ row_version: 1 }`, id `crypto.randomUUID()` 로 부른다. 회사 B → 403 `MODULE_DISABLED`. 회사 A → 코드가 MODULE_CODES 에 없다.
3. `G3 (T2-2)`: `defineRoute({ method: 'GET', readOnly: true, handler: async () => { ran = true; return { ok: true }; } })` 를 `/api/v2/common/test`, tokenA·companyAId 로 부른다 → 403 `MODULE_UNMAPPED`, `ran === false`.
4. `G4 (T2-3 READ_ONLY)`: `UPDATE app.company_feature_module SET access_mode = 'READ_ONLY' WHERE company_id = $1 AND module_id = 'I'`(companyAId). (a) GET 시험 라우트(`defineRoute({ method: 'GET', readOnly: true, handler: async () => ({ ok: true }) })`)를 `/api/v2/inventory/probe` 로 → 200 `{ ok: true }`. (b) POST 시험 라우트(`defineRoute({ method: 'POST', handler: async () => { ran = true; return { ok: true }; } })`)를 `/api/v2/inventory/probe`, idemKey `key` 로 → 403 `MODULE_READ_ONLY`, `ran === false`, `SELECT count(*)::int AS n FROM app.outbox_event WHERE company_id = $1 AND topic = 'idempotency' AND dedupe_key = $2`([companyAId, key]) 가 0. (c) 실제 라우트 `GET /api/v2/r/items`(tokenA) → 코드가 MODULE_CODES 에 없다. finally 에서 access_mode 를 'ON' 으로 되돌린다.
5. `G5 (T2-4 행 없는 회사 + 늘 켜짐)`: `GET` 함수(`src/app/api/v2/billing/rights/route.ts`)를 `/api/v2/billing/rights`, tokenB·companyBId 로 → 코드가 MODULE_CODES 에 없다. GET 시험 라우트를 `/api/v2/me/probe`, tokenB·companyBId 로 → 200 `{ ok: true }`.
6. `G6 (가져오기·내보내기 본문 판정)`: 회사 B 로 `POST` (`src/app/api/v2/imports/route.ts`) body `{ target_type: 'journal_entry', source_system: 'test', file_name: 'a.csv', mime: 'text/csv', content_base64: 'YQ==' }` → 403 `MODULE_DISABLED`. 회사 B 로 `POST` (`src/app/api/v2/exports/route.ts`) body `{ scope: { tables: ['shipment'] } }` → 403 `MODULE_DISABLED`. `Object.keys(EXPORT_TABLE_MODULES).sort()` 가 `[...ALLOWED_EXPORT_TABLES].sort()`(exports/route.ts 에서 import)와 같다.
7. `G7 (포털 U)`: 맨 마지막 시험. `setPool({ database: env.testDbName, user: 'postgres' })`. pgr55 셋업(`tests/pg/pgr55_portal_summary_posted.test.ts:60-75`)과 같은 방식으로 party 1개와 portal_principal(companyAId, ACTIVE, 새 authUserId) 1개를 넣고 `portalToken = await createTestToken(authUserId)`. `GET`(`src/app/api/v2/portal/summary/route.ts`)을 `makeReq({ method: 'GET', url: '/api/v2/portal/summary', token: portalToken, companyId: companyAId })` 로 → 코드가 MODULE_CODES 에 없다. `UPDATE app.company_feature_module SET enabled = false WHERE company_id = $1 AND module_id = 'U'` 뒤 같은 요청 → 403 `MODULE_DISABLED`. `SET enabled = true, access_mode = 'READ_ONLY'` 뒤 같은 GET → 코드가 MODULE_CODES 에 없다.

### `tests/pg/pgr65b_kst_boundary.test.ts` (PG — KST 보정)
1. 셋업 A: `envA = await createAttendanceEnv()`(`tests/pg/fixtures/pgr5_attendance_fixture.ts:17`), `await envA.admin.query("SET TIME ZONE 'UTC'")`. 본인 직원 행을 `tests/pg/pgr50_self_attendance_state.test.ts:17-21` 과 같은 INSERT 로 넣는다(employee_no 'EMP_KST_A'). 출근 사건 1건: `INSERT INTO app.attendance_event (company_id, branch_id, employee_id, event_type, occurred_at, source, idempotency_key) VALUES ($1, $2, $3, 'CLOCK_IN', (date_trunc('day', now() AT TIME ZONE 'Asia/Seoul') + interval '1 second') AT TIME ZONE 'Asia/Seoul', 'MOBILE', $4) RETURNING id`.
2. `K1 SQL 식`: UTC 세션에서 `SELECT ((now() AT TIME ZONE 'Asia/Seoul')::date::timestamp AT TIME ZONE 'Asia/Seoul') = (to_char(now() AT TIME ZONE 'Asia/Seoul', 'YYYY-MM-DD') || ' 00:00:00+09')::timestamptz AS fixed, ((now() AT TIME ZONE 'Asia/Seoul')::date AT TIME ZONE 'Asia/Seoul') = (to_char(now() AT TIME ZONE 'Asia/Seoul', 'YYYY-MM-DD') || ' 00:00:00+09')::timestamptz AS legacy` → fixed true, legacy false(세션이 UTC 라 옛 식이 틀린다는 것을 함께 고정).
3. `K2 오늘 목록(selfAttendance.ts:100-101)`: `listSelfAttendanceToday({ client: envA.admin, companyId: envA.seed.companyAId, memberId: envA.seed.memberAId } as any)` 의 events 에 1번 사건 id 가 있다.
4. `K3 중복 출근(selfAttendance.ts:46)`: `recordSelfAttendance({ client: envA.admin, companyId, memberId, branchId: envA.seed.branchAId, input: { event_type: 'CLOCK_IN' }, idempotencyKey: crypto.randomUUID() } as any)` 가 `{ status: 409, code: 'ALREADY_CLOCKED_IN' }` 로 reject.
5. 셋업 B: `envB = await initKpiEnv()`(`tests/pg/fixtures/pgr7_kpi_env.ts:49`), `await envB.db.query("SET TIME ZONE 'UTC'")`. 매출 수 합계 도우미 `sum(params) = (await getBiAnalytics(envB.db as any, envB.seed.companyAId, envB.seed.memberAId, null, biQuerySchema.parse(params))).rows.reduce((a, r) => a + r.count, 0)`(`biQuerySchema` 는 `src/server/analytics/w4/schemas.ts`).
6. `K4 시작 경계(bi.ts:94)`: `UPDATE app.sales_order SET created_at = '2026-03-10 00:00:01+09' WHERE company_id = $1`. `all = sum({ dimension: 'status', metric: 'order_count' })` 는 0 보다 크고, `sum({ dimension: 'status', metric: 'order_count', start_date: '2026-03-10', end_date: '2026-03-10' })` 가 all 과 같다.
7. `K5 끝 경계(bi.ts:95)`: `UPDATE app.sales_order SET created_at = '2026-03-11 00:00:01+09' WHERE company_id = $1`. 같은 기간(2026-03-10~2026-03-10) 합계가 0.
8. `K6 원문`: `src/server/hr/w4/selfAttendance.ts`·`src/server/analytics/w4/bi.ts` 원문에 `/::date\s+AT TIME ZONE/` 와 `/\+ 1\)\s+AT TIME ZONE/` 가 0건.
9. afterAll: `destroyAttendanceEnv(envA)`, `closeKpiEnv(envB)`. UPDATE app.sales_order 가 트리거로 거부되면 시험을 바꾸지 말고 멈춰 오류 원문을 보고서에 적는다.

## §1 판정 표 `src/server/modules/resourceModuleMap.ts` (새)
`import type { W4ModuleId } from './catalog';` 다음, 모듈별 이름 배열 `const BY_MODULE: Record<string, readonly string[]>` 를 아래 그대로 적고, `export const RESOURCE_MODULES: Readonly<Record<string, W4ModuleId>>` 를 BY_MODULE 를 펼쳐 만든다(같은 이름이 두 번 나오면 모듈 로드 때 `throw new Error('리소스 모듈 중복: ' + name)`). 한 줄에 여러 이름을 적어 파일 200줄 이하.
- I: parties items uoms uom-conversions item-templates item-barcodes party-sites party-contacts party-bank-accounts party-roles stock-movements stock-movement-allocations stock-balances inventory-valuation-layers abc-xyz-analyses warehouses stock-locations inventory-lots inventory-serials inventory-reservations inventory-counts inventory-count-lines
- C: departments
- S: crm-leads crm-activities crm-opportunities crm-stage-histories price-lists price-rules sales-targets sales-quotations sales-quotation-lines sales-contracts sample-requests sales-orders sales-order-lines sales-fulfillment-links sales-returns sales-return-lines
- P: purchase-recommendation-queues purchase-requisitions purchase-requisition-lines request-for-quotes supplier-quotes purchase-orders purchase-order-lines goods-receipts goods-receipt-lines purchase-matches
- L: carriers vehicles drivers shipments shipment-lines dispatch-sheets freight-costs parcel-contracts parcel-issues
- T: trade-documents letter-of-credits import-shipments customs-declarations landed-costs landed-cost-allocations edi-partners edi-item-maps edi-documents edi-acknowledgements
- N: subcontract-orders subcontract-order-lines subcontract-material-issues subcontract-receipts subcontract-settlements engineering-change-orders eco-impacts drawing-revisions equipment toolings maintenance-plans maintenance-work-orders downtime-events maintenance-costs demand-forecasts forecast-buckets mps-plans mps-items mrp-runs mrp-requirements crp-runs crp-loads production-orders production-operations production-materials production-outputs wip-events cost-runs cost-components boms bom-components routings routing-operations
- Q: quality-holds calibrations quality-certificates quality-claims quality-specs quality-spec-items quality-inspections quality-results nonconformances capas ehs-incidents ehs-risks ehs-inspections ehs-reviews ehs-actions warranty-contracts service-tickets service-visits service-part-usages service-charges
- F: bank-accounts bank-transactions bank-reconciliations fixed-assets depreciation-schedules asset-events budgets budget-lines budget-commitments cash-flow-plans cash-flow-items expense-claims expense-lines corporate-cards card-transactions card-claims fiscal-years accounting-periods module-closing-locks accounts accounting-dimensions journal-entries journal-lines open-items open-item-allocations exchange-rate-snapshots tax-invoices tax-invoice-lines tax-transmission-attempts vat-returns vat-return-lines tax-codes
- H: insurance-profiles insurance-events insurance-ledgers withholding-filings year-end-settlements pay-components payroll-runs payroll-results payroll-result-lines employees employment-contracts attendance-events attendance-days leave-requests leave-ledgers evaluation-cycles evaluations job-postings candidates applications statutory-educations education-registrations education-records resignations severance-pays download-logs shift-patterns shift-assignments leave-policies
- A: approval-definitions approval-definition-steps approval-instances approval-step-instances approval-actions approval-delegations
- G: boards board-posts calendar-events calendar-participants meetings message-threads messages message-reads collaboration-tasks doc-folders doc-documents doc-versions helpdesk-tickets helpdesk-comments helpdesk-assignments helpdesk-faqs rental-assets rental-contracts rental-billing-schedules rental-invoice-links rental-deposits projects project-members project-tasks timesheets
- Z: notification-inboxes device-tokens system-notices privacy-requests support-access
- D: ai-policies ai-interactions ai-feedbacks ai-usage-ledgers
- B: billing-accounts plan-versions subscriptions entitlements seat-assignments subscription-invoices payments refunds token-ledgers coupons coupon-redemptions token-holds token-refund-requests
- U: portal-principals portal-invites portal-document-accesses
(§0 routeModuleMap.test.ts 2번이 등록부 238개와 정확히 같은지 대조한다 — 이름이 빠지거나 남으면 이 표를 등록부 원문 이름에 맞춘다.)

## §2 경로 판정 `src/server/modules/routeModuleMap.ts` (새, 순수 함수 — DB·process.env 접근 금지)
1. import: `W4ModuleId` type(`./catalog`), `RESOURCE_MODULES`(`./resourceModuleMap`), `getDocument`(`@/server/documents`).
2. `export const ROUTE_PREFIX_MODULES: Readonly<Record<string, W4ModuleId>>` — 키는 `/api/v2/` 뒤 경로 구간(1단 또는 2단):
   ai:D, analytics:D, billing:B, crm:S, cron:X, destruction-jobs:Z, edi:T, `engines/approval`:A, `engines/attendance`:H, `engines/payroll`:H, `engines/bankrec`:F, `engines/budget`:F, `engines/depreciation`:F, `engines/vat`:F, `engines/withholding`:F, `engines/openitem`:F, `engines/valuation`:F, `engines/mrp`:N, `engines/crp`:N, `engines/costing`:N, exchange-rates:F, files:Z, finance:F, groupware:G, hr:H, impersonation:C, inventory:I, invites:C, journal-entries:F, ledger:F, legal-holds:Z, logistics:L, me:C, onboarding:C, operations:Z, portal:U, production:N, purchasing:P, qms:Q, recruiting:H, sales:S, sales-orders:S, service:Q, shipments:L, stock-receipts:I, trade:T. (`engines` 1단 키는 넣지 않는다 — engines/<표에 없는 것> 은 표 없음.)
3. `export const IMPORT_TARGET_MODULES: Readonly<Record<string, W4ModuleId>> = { party: 'I', item: 'I', journal_entry: 'F' }`.
4. `export const EXPORT_TABLE_MODULES: Readonly<Record<string, W4ModuleId>> = { party: 'I', item: 'I', sales_order: 'S', shipment: 'L', journal_entry: 'F', journal_line: 'F', stock_balance: 'I' }`.
5. `export type RouteModuleResolution = { kind: 'modules'; ids: string[] } | { kind: 'import_job'; jobId: string } | { kind: 'unmapped' }`.
6. `export function resolveRouteModules(args: { declared?: string; pathname: string; input?: unknown }): RouteModuleResolution` 처리 순서(먼저 걸리는 것이 답):
   1. `args.declared` 가 비어 있지 않은 문자열이면 `{ kind: 'modules', ids: [args.declared] }`(대문자로 바꾸지 않는다 — checkModule 이 정규화한다).
   2. pathname 이 `/api/v2/` 로 시작하지 않으면 unmapped. `segs = pathname.slice('/api/v2/'.length).split('/').filter(Boolean)`. segs 가 비면 unmapped.
   3. segs[0] === 'r': `RESOURCE_MODULES[segs[1]]` 가 있으면 그 하나, 없으면 unmapped.
   4. segs[0] === 'd': `const doc = segs[1] ? getDocument(segs[1]) : null;` doc 이 있고 `RESOURCE_MODULES[doc.header]` 가 있으면 그 하나, 아니면 unmapped.
   5. segs[0] === 'imports': segs.length === 1 이면 input 의 `target_type` 문자열을 IMPORT_TARGET_MODULES 로 찾아 있으면 그 하나, 없으면 unmapped. segs.length ≥ 2 이면 segs[1] 이 `/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i` 면 `{ kind: 'import_job', jobId: segs[1] }`, 아니면 ids `['C']`(핸들러가 400/404 를 낸다).
   6. segs[0] === 'import-presets': input 에 `target_type` 문자열이 있으면 IMPORT_TARGET_MODULES 로(없는 값이면 unmapped), target_type 이 없으면 ids `['Z']`.
   7. segs[0] === 'exports': segs.length === 1 이고 input.scope.tables 가 배열이면 원소마다 EXPORT_TABLE_MODULES 로 바꿔 순서대로 중복 제거(하나라도 없는 값이면 unmapped). segs.length === 1 인데 tables 가 배열이 아니면 unmapped. segs.length ≥ 2(company, [id], [id]/download) 이면 ids `['Z']`.
   8. 접두어: `segs.slice(0, 2).join('/')` 키가 ROUTE_PREFIX_MODULES 에 있으면 그 값, 아니면 `segs[0]` 키, 둘 다 없으면 unmapped.
7. 파일 200줄 이하.

## §3 판정 실행 `src/server/modules/assertRouteModules.ts` (새)
```ts
export async function assertRouteModules(
  client: PoolClient, companyId: string,
  args: { declared?: string; req: Request; input: unknown }
): Promise<void>
```
1. `const r = resolveRouteModules({ declared: args.declared, pathname: new URL(args.req.url).pathname, input: args.input });`
2. `r.kind === 'unmapped'` → `throw new HttpError(403, 'MODULE_UNMAPPED', '모듈 대응표에 없는 경로입니다')`.
3. `r.kind === 'import_job'` → `SELECT target_type FROM app.import_job WHERE id = $1 AND company_id = $2`([r.jobId, companyId]). 행이 없으면 ids `['C']`. 있으면 `IMPORT_TARGET_MODULES[target_type]` 하나, 표에 없으면 위 2 와 같은 403 MODULE_UNMAPPED.
4. ids 마다 순서대로 `await assertModuleEnabled(client, companyId, id, args.req.method)` — `import { assertModuleEnabled } from './checkModule'` 로 부른다(시험의 vi.spyOn 이 잡도록 다른 이름으로 감싸지 마라).

## §4 상태 조회·판정 (`readModules.ts`, `checkModule.ts`, `catalog.ts`)
1. `src/server/modules/catalog.ts`:
   - defaultEnabled 를 false 로: I(:47), S(:54), P(:61), L(:68), T(:75), N(:82), Q(:89), F(:96), H(:103), A(:110), G(:117), U(:124), D(:138). C·B·Z·X·AD 는 true 그대로.
   - `:163` 다음 줄에 `export const ALWAYS_ON_W4_MODULE_IDS: readonly W4ModuleId[] = ['C', 'B', 'Z', 'X', 'AD'];`. `:166` 주석 "모든 W4 모듈의 기본값(전부 true)" → "W4 모듈 기본값(늘 켜짐 C·B·Z·X·AD 만 true, 판매 모듈은 결제로 켜진다)".
2. `src/server/modules/readModules.ts`:
   - 새 함수 `export type ModuleAccess = 'ON' | 'READ_ONLY' | 'OFF';` `export async function readModuleAccess(client: PoolClient, companyId: string, moduleId: string): Promise<ModuleAccess>`: `normalizeModuleId(moduleId)` 가 null 이면 'OFF'. ALWAYS_ON 이면 조회 없이 'ON'. 아니면 `SELECT enabled, access_mode FROM app.company_feature_module WHERE company_id = $1 AND module_id = $2`([companyId, normalized]). 행 없음 또는 enabled false → 'OFF', access_mode 'READ_ONLY' → 'READ_ONLY', 그 밖 'ON'. 오류 code '42P01' → `throw new HttpError(503, 'MODULE_STATE_UNAVAILABLE', '모듈 상태를 확인할 수 없습니다')`, 그 밖 오류는 그대로 throw.
   - `readCompanyModules`(:12-41): 반환형 `Record<W4ModuleId, boolean>` 유지. 시작값 getDefaultModuleFlags()(이제 늘 켜짐만 true). SELECT 를 `SELECT module_id, enabled FROM app.company_feature_module WHERE company_id = $1` 그대로 두고 행 반영(:22-31) 유지(C 는 true 고정 — 늘 켜짐 5개 모두 true 고정으로 넓힌다). catch(:32-39): 42P01 이면 `return flags` 대신 위와 같은 HttpError 503 MODULE_STATE_UNAVAILABLE throw, 그 밖은 그대로 throw. 주석 :9-10 을 "행이 없는 모듈은 꺼짐, 늘 켜짐 5개는 항상 켜짐" 으로.
   - `isModuleEnabled`(:46-57): `return (await readModuleAccess(client, companyId, moduleId)) !== 'OFF';` 로 바꾼다(미등록 키 통과 :52·`!== false` :56 제거).
3. `src/server/modules/checkModule.ts`: `assertModuleEnabled(client, companyId, moduleId, method: string = 'POST')`. try 안에서 `access = await readModuleAccess(...)`(catch 는 지금처럼 HttpError 는 그대로, 그 밖은 503 MODULE_CHECK_FAILED). `access === 'OFF'` → 403 `MODULE_DISABLED` '비활성화된 모듈입니다'(기존 문구). `access === 'READ_ONLY'` 이고 `!['GET', 'HEAD'].includes(method.toUpperCase())` → `HttpError(403, 'MODULE_READ_ONLY', '읽기 전용 모듈입니다')`.

## §5 연결 (`defineRoute.ts`, `definePortalRoute.ts`)
1. `src/server/http/defineRoute.ts`:
   - `:14` import 를 `import { assertRouteModules } from '../modules/assertRouteModules';` 로 바꾼다(assertModuleEnabled import 는 다른 데서 안 쓰면 지운다).
   - `:68-72` 를 if 없이 `await withImpersonation(impersonationSessionId, client => assertRouteModules(client, companyId, { declared: definition.module, req, input }));` 로.
   - `:90-92` 를 if 없이 `await assertRouteModules(client, companyId, { declared: definition.module, req, input });` 한 줄로(멤버십 확인 뒤·can() 앞 위치 유지).
   - 그 밖의 줄은 바꾸지 마라. 파일 200줄 이하.
2. `src/server/portal/w4/definePortalRoute.ts`: `:72`(app.portal_party_id set_config) 다음 줄에 `await assertModuleEnabled(client, session.companyId, 'U', req.method);`, import `assertModuleEnabled` from `@/server/modules/checkModule`. 그 밖의 줄은 바꾸지 마라.

## §6 기존 시험 — 지정한 줄만 (판정이 바뀌어 옛 전제를 쓰던 곳)
1. `src/server/http/__tests__/defineRouteModule.test.ts:95-116` 의 `it('module 옵션이 없는 라우트: assertModuleEnabled 호출 없이 정상 실행' …)` 하나를 아래 두 it 로 바꾼다. 같은 파일 :1-94, :117-145 는 그대로.
   - `'module 옵션이 없고 표에 없는 경로(/api/v2/test): 403 MODULE_UNMAPPED, assertModuleEnabled·핸들러 미호출'`: 같은 GET 정의·요청, `res.status` 403, `body.error.code` 'MODULE_UNMAPPED', `assertSpy` not called, `handler` not called.
   - `'module 옵션이 없고 늘 켜짐 경로(/api/v2/me/test): C 로 판정 후 200'`: URL 만 `http://localhost/api/v2/me/test`, `assertSpy`(목킹 없이 spyOn) 가 `(expect.anything(), '33333333-3333-3333-3333-333333333333', 'C', 'GET')` 로 호출, status 200, handler 호출.
2. `tests/pg/wl4_modules.test.ts`:
   - `:184-192` it 제목을 `'(a) 행 없는 회사는 늘 켜짐 5개(C,B,Z,X,AD)만 true'` 로, 루프 단언 `:189` 을 `expect(modules[modId]).toBe(['C', 'B', 'Z', 'X', 'AD'].includes(modId));` 로. `:191` `expect(modules['C']).toBe(true)` 그대로.
   - `:195`(2(b) 첫 줄)·`:208`(2(c) 첫 줄) 앞에 각각 `await adminClient.query(\`SELECT app.set_company_feature_module($1, 'I', true)\`, [seed.companyAId]);` 한 줄 추가. 단언은 그대로.
   - `:280`(3(b) defineRoute 앞)에 같은 한 줄 추가. 단언 그대로.
   - `:317` URL `'http://localhost/api/v2/common/test'` → `'http://localhost/api/v2/me/test'`. 제목 `:307` 은 `'(c) module 옵션이 없는 라우트는 경로표로 판정한다(me → C 늘 켜짐)'`. 단언 그대로.
3. `tests/pg/pgr4_h_before_tx.test.ts:14` URL `'http://localhost/api/hook'` → `'http://localhost/api/v2/me/hook'`. 그 밖 그대로.

## §7 KST 날짜 경계 보정 (묶음)
1. `src/server/hr/w4/selfAttendance.ts:46` `(CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Seoul')::date AT TIME ZONE 'Asia/Seoul'` → `(CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Seoul')::date::timestamp AT TIME ZONE 'Asia/Seoul'`.
2. 같은 파일 `:100` 동일하게. `:101` `(((CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Seoul')::date + 1) AT TIME ZONE 'Asia/Seoul')` → `(((CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Seoul')::date + 1)::timestamp AT TIME ZONE 'Asia/Seoul')`.
3. `src/server/analytics/w4/bi.ts:94` `($${pIdx}::date AT TIME ZONE 'Asia/Seoul')` → `($${pIdx}::date::timestamp AT TIME ZONE 'Asia/Seoul')`. `:95` `(($${pIdx}::date + 1) AT TIME ZONE 'Asia/Seoul')` → `(($${pIdx}::date + 1)::timestamp AT TIME ZONE 'Asia/Seoul')`.
4. 이 5줄 말고 두 파일의 다른 줄은 바꾸지 마라. 연결 세션 timezone 을 바꾸는 코드(`SET TIME ZONE`, pool options)를 src 에 넣지 마라 — 식 자체를 세션 TZ 와 무관하게 고친다.

## 입력 변형별 기대 결과
| 회사 W4 행 상태 | 메서드 | 경로 | 기대 |
|---|---|---|---|
| 해당 모듈 enabled·ON | GET | 등록 경로(예 /api/v2/r/items → I) | 모듈 판정 통과(이후 권한·핸들러 결과) |
| 해당 모듈 enabled·ON | POST | 등록 경로 | 통과 |
| 해당 모듈 행 없음 | GET | 등록 경로 | 403 MODULE_DISABLED, 핸들러 미실행 |
| 해당 모듈 enabled=false | POST | 등록 경로 | 403 MODULE_DISABLED, 쓰기 0건 |
| 해당 모듈 READ_ONLY | GET/HEAD | 등록 경로 | 통과 |
| 해당 모듈 READ_ONLY | POST/PATCH/DELETE | 등록 경로 | 403 MODULE_READ_ONLY, 멱등 기록 포함 쓰기 0건 |
| 행 전혀 없음 | GET/POST | 늘 켜짐 경로(billing·me·files·operations·cron 등 B/C/Z/X) | 통과 |
| 아무 상태 | GET/POST | 표에 없는 경로(/api/v2/common/x, /api/v2/engines/unknown, 등록 안 된 r·d 이름, imports 의 모르는 target_type) | 403 MODULE_UNMAPPED(멤버십 확인 뒤), 핸들러 미실행 |
| 아무 상태 | 아무 메서드 | 정의에 module: 선언 | 선언값 하나로 판정(경로 무시) |
| 등록 안 된 모듈 키 선언(예 'NOPE') | 아무 메서드 | 아무 경로 | 403 MODULE_DISABLED |
| U 행 없음/enabled=false | GET | portal/** | 403 MODULE_DISABLED |
| U READ_ONLY | GET / POST | portal/** | GET 통과 / POST 403 MODULE_READ_ONLY |
| 표(app.company_feature_module) 없음 42P01 | 아무 메서드 | 늘 켜짐 아닌 경로 | 503 MODULE_STATE_UNAVAILABLE |
| DB 오류(42P01 외) | 아무 메서드 | 늘 켜짐 아닌 경로 | 503 MODULE_CHECK_FAILED |
| 인증 토큰 없음/불량 | 아무 메서드 | 아무 경로 | 401(모듈 판정보다 먼저) |
| 다른 회사 id(멤버십 없음) | 아무 메서드 | 아무 경로 | 403 FORBIDDEN(모듈 판정보다 먼저) |

## §8 끝내기
verify 를 포그라운드로 끝까지 돌려 exit 0 을 확인한다(PG 가 ECONNREFUSED 5432 면 멈추고 보고 — 코드를 바꿔 우회하지 마라). 실패하는 기존 시험이 owns 의 회귀 확인용 파일이면 그 시험을 고치지 말고 멈추고, 시험 이름·오류 원문을 보고서에 적는다. `REPORT_PGR65B-MODGATE.md`: 바뀐 파일과 줄 수, §0 구현 전 실패 이름, verify 단계별 결과(파일별 통과 수), 남은 막음 표(없으면 '없음'). 그다음 owns 파일과 PLAN.md 만 `git add` 하고 레인 브랜치에 커밋 1개: `git commit -m "feat(modules): PGR65B 서버 모듈 판정(경로·리소스·본문, fail-closed, 읽기 전용) + KST 날짜 경계 보정"`. push 금지.

## 설계 대비 정정 (SPEC 의 파일:줄·방식을 실제 코드로 맞춘 것 — 아래 정정과 다르게 구현 금지)
- 리소스 판정: R2 'r 리소스 정의에 module 필드(도메인 64개)' → 도메인 파일 46개를 고치지 않고 이름→모듈 표 1개(§1 resourceModuleMap.ts)로 하고, 등록부와 1:1 대조 시험(§0 routeModuleMap.test.ts 2번)으로 빠짐을 막는다. r 라우트는 경로 `/api/v2/r/<이름>` 에서 이름을 읽어 판정하므로 `src/app/api/v2/r/**` 파일은 고치지 않는다.
- 문서 판정: R2 'd 문서 header 에 module 필드(d/[doc]/route.ts:16)' → 문서의 header 는 이미 리소스 이름(`src/server/documents/domains/sample.ts:12`, `purchase-requisition.ts:14`)이라 같은 표로 판정한다. `src/app/api/v2/d/**` 무수정.
- imports/** 는 본문에 대상이 있는 POST /imports 만 본문으로, imports/[id]/** 는 `app.import_job.target_type` 조회로 판정한다(본문에 대상이 없다). import-presets GET·exports/company·exports/[id]/** 는 Z(설정·데이터 반출 — 해지 뒤에도 자기 데이터 반출은 열어 둔다, PRD '데이터 보존').
- R2 표에 없던 접두어 확정: service → Q(catalog Q '품질·A/S'), operations → Z, recruiting(공개 포함) → H(공개 지원 라우트도 x-company-id 회사로 defineRoute 를 탄다 `src/server/hr/w4/recruitingPublic.ts:17`), crm → S, edi → T, groupware → G, qms → Q, exchange-rates → F, destruction-jobs·legal-holds → Z.
- catalog 기본값: 지시 목록(I,S,P,L,N,Q,F,H,A)에 더해 T·G·U·D 도 false 로 한다. SPEC F2-5 'defaultEnabled 는 늘 켜짐 5개만 true' 와 PRD 대응표(T=scm, G·D=core, U=sales 로 모두 판매 모듈에 딸림)가 근거다. 기존 회사 이관(행 생성)은 하지 않는다(PRD '새로 시작', 성공 기준 7).
- 미등록 모듈 키: SPEC F2-3 은 행 없음만 다뤘다 → 정의에 선언된 등록 안 된 키도 꺼짐(403 MODULE_DISABLED)으로 한다(readModules.ts:52 통과 제거).
- READ_ONLY 판정은 checkModule 한 곳에서 한다(SPEC F2-4 그대로). method 인자를 생략한 호출은 쓰기로 본다(생략이 열림이 되지 않게).
- T2-1 '라우트별 대표 GET 실제 요청': defineRoute 는 스키마 검증(`defineRoute.ts:58-64`)이 모듈 판정보다 먼저라 쿼리 스키마가 있는 GET 은 빈 요청이 400 으로 끝난다. 그래서 실제 요청은 스키마가 없거나 맞출 수 있는 r 등록 자원 전부(238개)·d confirm·portal·imports·exports·billing·시험 라우트로 하고, 라우트 파일 250개 전부는 정적 해석 시험(경로→모듈)으로 덮는다.
- 마이그레이션: 지시는 0061 이었으나 이번 계약은 DB 를 바꾸지 않는다(access_mode 는 0060, 권한은 0037:17). 0061 은 PGR65C(`db/migrations/0061_shipment_direct.sql`)가 쓴다 — 번호 충돌 없음.
- KST 묶음: 조정 지시는 bi.ts:94 한 줄이었으나 `:95` 의 끝 경계 `(($n::date + 1) AT TIME ZONE 'Asia/Seoul')` 도 같은 결함이라 함께 고친다(한쪽만 고치면 기간 필터가 비대칭으로 하루 밀린다). 시험 K5 가 이 줄을 고정한다.
- me/flags 의 access_mode 반환(R6)은 이번 범위가 아니다. readCompanyModules 반환형은 유지하고 READ_ONLY 행은 true(켜짐)로 보인다.

## 금지
- 기능 삭제·항상 503/throw 로 바꾸기 금지. 모듈 판정을 시험 환경에서 끄는 분기(`process.env.VITEST`·`NODE_ENV`·`COBIL_TEST_GRANT_ALL_MODULES` 를 src 에서 읽기) 금지 — `tests/pg/pgr65a_module_guard.test.ts:79-128` 이 src 누출을 문자열로 검사한다.
- 판정 우회 금지: 표에 없는 경로를 통과시키는 기본값(예 접두어 못 찾으면 'C'·'X'), 42P01 을 켜짐으로 보는 처리, 미등록 키 통과, READ_ONLY 를 GET 외에 여는 처리, 정의에 `module: 'C'` 를 붙여 기존 라우트를 늘 켜짐으로 돌리기 금지.
- 기존 시험의 단언 삭제·완화·skip·기대값 변경 금지. 예외는 §6 에 적은 줄뿐이다: `src/server/http/__tests__/defineRouteModule.test.ts:95-116` 교체, `tests/pg/wl4_modules.test.ts:184-192`·:195·:208·:280·:307·:317, `tests/pg/pgr4_h_before_tx.test.ts:14`. owns 의 나머지 기존 시험은 회귀 확인용 — 수정 금지.
- `src/server/modules/checkModule.ts` 의 503 MODULE_CHECK_FAILED 변환(:19-22) 제거 금지(`tests/pg/wl4_modules_routes.test.ts:224-237`).
- 마이그레이션 추가·옛 마이그레이션(0001~0060) 수정 금지. `scripts/db/migrate.mjs`·`vitest.pg.config.mts` 수정 금지.
- 이번 범위 밖 파일 수정 금지: `src/app/api/v2/**`(라우트 파일 전부), `src/server/resources/**`, `src/server/documents/**`, `src/server/auth/readFeatureFlags.ts`, `src/app/api/v2/me/flags/**`, `src/components/SubscriptionGuard.tsx`, `src/app/[lang]/settings/billing/**`, `apps/admin/**`, `src/server/impersonation/routeGuard.ts`, `src/server/finance/w4/schema.ts`, `src/server/production/w4/schema.ts`, `src/server/hr/w4/schema.ts`, `src/server/hr/w4/recruitingPublic.ts`, `src/lib/subscription/**`. PGR65C 소유 파일(`src/lib/subscription/moduleLinks.ts`, `src/server/modules/hasModules.ts`, `src/server/modules/moduleBackfill.ts`, `src/server/logistics/w4/shipment.ts`, `src/server/logistics/w4/picking.ts`, `src/server/engines/approval/completion.ts`, `src/server/purchasing/shortage.ts`, `src/server/finance/createSalesJournalEntry.ts`, `db/migrations/0061_shipment_direct.sql`) 생성·수정 금지.
- 연결 세션 timezone 설정 추가 금지(§7-4). selfAttendance.ts:46,100,101 과 bi.ts:94,95 외 줄 수정 금지.
- owns 밖 커밋 금지, push 금지, 백그라운드 실행 금지, BOM 금지.
