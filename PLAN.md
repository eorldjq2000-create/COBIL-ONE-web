---
intent: "PGR65C-MODLINK: 모듈 간 연결 L1~L4 를 관련 모듈을 모두 샀을 때만 돌게 하고(꺼지면 그 단계만 건너뜀), 연결이 새로 켜지면 과거 출하·결재를 소급 연결하고, SCM 만 산 회사도 수주 없이 직접 출하를 등록하게 한다"
risk: high
base: "aea6c081"
owns:
  - db/migrations/0061_shipment_direct.sql
  - src/lib/subscription/moduleLinks.ts
  - src/lib/subscription/moduleLinks.test.ts
  - src/server/modules/hasModules.ts
  - src/server/modules/moduleBackfill.ts
  - src/app/api/v2/cron/module-backfill/route.ts
  - src/server/logistics/w4/directShipment.ts
  - src/app/api/v2/shipments/direct/route.ts
  - src/server/logistics/w4/shipment.ts
  - src/server/logistics/w4/picking.ts
  - src/server/engines/approval/completion.ts
  - src/server/purchasing/shortage.ts
  - src/server/finance/createSalesJournalEntry.ts
  - tests/pg/fixtures/pgr65c_env.ts
  - tests/pg/pgr65c_links.test.ts
  - tests/pg/pgr65c_direct_shipment.test.ts
  - tests/pg/pgr65c_backfill.test.ts
  - tests/pg/pgr65c_purchasing.test.ts
  - tests/pg/sec_hardening.test.ts
  - REPORT_PGR65C-MODLINK.md
owns_source: "클로드 조사(bdba072f): 기존 수정 5개 = shipment.ts(createShipment :24-100, shipmentAction :102-188), picking.ts(pickingPreview :8-47), completion.ts(:44-52), shortage.ts(:6-12), createSalesJournalEntry.ts(:6-54). 새 파일 14개 = 0061 마이그레이션, moduleLinks.ts·moduleLinks.test.ts, hasModules.ts, moduleBackfill.ts, cron/module-backfill/route.ts, directShipment.ts, shipments/direct/route.ts, tests/pg/fixtures/pgr65c_env.ts, pgr65c_* 시험 4개, REPORT. 호출부 grep: createShipment → src/app/api/v2/shipments/route.ts:11 하나. shipmentAction → shipments/[id]/{instruct,confirm,cancel}/route.ts:7 셋. pickingPreview → src/app/api/v2/shipments/picking/route.ts:7 하나. completeApproval → src/server/engines/approval/decision.ts:151 하나(반환값을 쓰지 않음). createRequisitionFromShortage → src/app/api/v2/purchasing/requisitions/from-shortage/route.ts:12 하나. createSalesJournalEntry → shipment.ts:89, :165 둘(+ 이번에 directShipment.ts·moduleBackfill.ts). 이 다섯 파일을 import 하거나 원문을 읽는 기존 시험은 없다(grep -rln 로 logistics/w4/shipment, w4/picking, approval/completion, purchasing/shortage, createSalesJournalEntry 를 src tests apps 의 *.test.* 에서 찾은 결과 0). PGR65B 소유(defineRoute·readModules·checkModule·routeModuleMap·catalog.ts·definePortalRoute·resources/domains)와 겹치는 파일 없음."
tests_checked: "라우트로 바뀐 함수를 타는 PG 시험: tests/pg/w4_l_shipment.test.ts, w4_l_atomicity.test.ts, pgr3_3_flow_logistics.test.ts, e2e.test.ts, concurrency.test.ts, pgr2c_sales_order_limit.test.ts(출하), w4_p_http.test.ts(from-shortage), w4_a_atomicity.test.ts:33·w4_purchase_order_lifecycle.test.ts·w4_p_approval.test.ts(결재→발주 ISSUED), pgr3_2_registry.test.ts:92-107(shipment 칸 대조), w4_bs2_autopay_renewal.test.ts(cron 인증 본보기) — 모두 verify 포함, 수정 금지. 시험 DB 는 PGR65A 의 COBIL_TEST_GRANT_ALL_MODULES 트리거로 W4 18개가 모두 켜져 있어 연결이 켜진 상태로 돈다. src/server/logistics/w4/logistics.test.ts 는 schema.ts 만 보고 이번에 schema.ts 를 바꾸지 않으므로 verify 포함·수정 금지. src/lib/subscription/apiModuleGate.coverage.test.ts 는 새 v2 라우트 2개가 '/api/v2' EXEMPT(apiModuleGate.ts:10)로 해석되는지 보므로 verify 포함·수정 금지."
verify: npx tsc --noEmit -p . && npm run typecheck:strict && npx vitest run src/lib/subscription/moduleLinks.test.ts src/lib/subscription/apiModuleGate.coverage.test.ts src/server/logistics/w4/logistics.test.ts && npx vitest run -c vitest.pg.config.mts tests/pg/pgr65c_links.test.ts tests/pg/pgr65c_direct_shipment.test.ts tests/pg/pgr65c_backfill.test.ts tests/pg/pgr65c_purchasing.test.ts tests/pg/w4_l_shipment.test.ts tests/pg/w4_l_atomicity.test.ts tests/pg/pgr3_3_flow_logistics.test.ts tests/pg/e2e.test.ts tests/pg/concurrency.test.ts tests/pg/pgr2c_sales_order_limit.test.ts tests/pg/w4_p_http.test.ts tests/pg/w4_p_approval.test.ts tests/pg/w4_a_atomicity.test.ts tests/pg/w4_purchase_order_lifecycle.test.ts tests/pg/pgr3_2_registry.test.ts tests/pg/w4_bs2_autopay_renewal.test.ts tests/pg/sec_hardening.test.ts && node scripts/harness/line-guard.mjs && node scripts/harness/kst-guard.mjs && node scripts/harness/error-leak-guard.mjs && node scripts/harness/route-params-guard.mjs && node scripts/harness/test-collection-guard.mjs && npm run lint
attempt: 1
open:
  - "none — 클로드 확정(aea6c081): PGR65A 는 0060 을 썼고 claim_module_activation_events 는 만들지 않았다 → 이 계약 §2 의 0061 에서 만든다. 0060 이 발행하는 modules_activated payload 키는 modules, newLinks, subscriptionId, validTo, actorId(회원 id, 0060_module_purchase.sql:106-112). app.begin_request 는 회원 id·인증 사용자 id 둘 다 받는다(0031_branch_scope.sql:94 이하, m.id = p_user_id or m.auth_user_id = p_user_id)."
---

# PGR65C-MODLINK 모듈 간 연결 장치 + 직접 출하 + 소급 cron

설계 원문: `docs/design/module-activation/PRD.md`, `SPEC.md` F3·F4 와 하단 "검수 반영" R4·R5·R7(Q2) — R 절이 F 절보다 우선한다.

## 확정 사실 (클로드 조사 끝 — 다시 조사하지 마라)
- 판매 모듈 → W4 대응표(PRD.md:38-49, 사장님 승인): core → I,G,D / scm → L,T / production → N / sales → S,P,U / finance → F / hr → H / approval → A / qms → Q. 늘 켜짐 = C,B,Z,X,AD. 판매 모듈 id 타입은 `src/lib/subscription/moduleCatalog.ts:1` `BaseModuleId`, W4 id 목록은 `src/server/modules/catalog.ts:163` `ALL_W4_MODULE_IDS`(18개).
- 연결(PRD.md:51-56): L1 주문→출하 = sales+scm, L2 출하→매출 전표 = scm+finance, L3 결재→발주 = approval+sales, L4 자재 부족→구매요청 = production+sales.
- 서버 판정 표 `app.company_feature_module`(`db/migrations/0037_feature_modules.sql:4-11`, PK (company_id, module_id), cobil_app 은 자기 회사 행 SELECT 만 :17-23). PGR65A 가 `access_mode text not null default 'ON'` 칸을 더한다. **`src/server/modules/readModules.ts` 는 행이 없으면 켜짐으로 보는 옛 동작(:16, :52, :56)이고 PGR65B 가 고친다 — 연결 판정에 쓰지 마라.**
- L1 지점: 수주 기반 출하 생성 `src/server/logistics/w4/shipment.ts:24-28`(createShipment, 부분 출하는 :28 에서 `reservation.ts:110` createPartialShipment 로 감), 피킹 `src/server/logistics/w4/picking.ts:8-11`(pickingPreview). 확정 `shipment.ts:102-188`(shipmentAction)과 수주 상태 갱신(:96-97, :183-186)은 막지 않는다(SPEC R5).
- L2 지점: `shipment.ts:89-92`, `:165-170` 의 createSalesJournalEntry 호출 두 곳.
- L3 지점: `src/server/engines/approval/completion.ts:44-52` processApprovedOrder 호출. 호출부는 `src/server/engines/approval/decision.ts:151` 하나이고 반환값을 버린다(:152 는 updateInstance 결과를 돌려줌).
- L4 지점: `src/server/purchasing/shortage.ts:6-14` createRequisitionFromShortage 진입.
- 전표 함수 `src/server/finance/createSalesJournalEntry.ts`: 날짜를 `:26` 에서 todayKst() 로 고정, 적요 `:49` `매출전표 (출고: …)`, 멱등 키 `:50` `shipment:<id>:journal`(unique `db/migrations/0001_init.sql:1519` → 중복이면 PG 23505). 마감이면 `src/server/finance/w4/period.ts:12-29` assertOpenDate 가 HttpError code `PERIOD_CLOSED`(409)를 던진다(`src/server/finance/w4/schema.ts:50-52` reject). 금액 0 이하면 `INVALID_SALES_AMOUNT`(:22-25).
- 출하 표 `db/migrations/0001_init.sql:866-877`: **`sales_order_id uuid` 는 NULL 허용**(not null 아님), FK 없음. `shipment_line`(:880-887) 의 `sales_order_line_id uuid` 도 NULL 허용. 그러나 거래처 칸과 행 단가·금액 칸이 없다 → 직접 출하·소급 전표에 쓸 칸을 마이그레이션으로 더한다(§2).
- 부가세 계산 `src/server/finance/tax.ts:11-15` calculateTaxAmount(client, companyId, supply) → bigint(10%, 회사 설정 반올림, 기본 버림). 수주가 같은 함수를 쓴다(`src/server/sales/pricing.ts:103`).
- outbox 표 `db/migrations/0001_init.sql:1487-1503`: status PENDING·LEASED·RETRY·DELIVERED·DEAD, attempt_count, available_at, leased_until, last_error. cobil_app 은 SELECT·INSERT·UPDATE 가능(`0001_init.sql:4315-4322`), 회사 RLS 있음.
- cron 본보기 `src/app/api/v2/cron/subscription-renewal/route.ts:1-24`: POST 만, `requireCronSecret(req)`(`src/server/cron/requireCronSecret.ts:9`, 헤더 `x-cron-secret`, 없거나 틀리면 401 UNAUTHORIZED, env 없으면 500 CRON_NOT_CONFIGURED), 실패는 ERROR_MESSAGES 표 + formatErrorResponse. **vercel.json 에 등록돼 있지 않다**(grep 'v2' vercel.json 0건) → 새 cron 도 vercel.json 을 건드리지 않는다. 회사 가로지르기 방식 `src/server/billing/autopay/renewal.ts:13-24`(getPool 로 목록 → 건마다 `withRequest({ user_id: <actor_member_id>, companyId }, client => …)`; begin_request 는 member id 를 받는다 `db/migrations/0031_branch_scope.sql:107-111`).
- 결재 발주 처리 `src/server/purchasing/approval.ts:4-85` processApprovedOrder(client, companyId, memberId, orderId, approvalInstanceId): 인스턴스 APPROVED·문서 PO 확인, 발주 DRAFT 만 ISSUED, 공급사 비활성이면 400 INACTIVE_SUPPLIER(:67-69).
- 시험 도구: `tests/pg/fixtures/w4_l_env.ts`(openLogistics, logisticsRequest, logisticsCounts, closeLogistics), `tests/pg/fixtures/w4_l_seed.ts:9-28` seedShipment(입고 20 + 수주 [3,2]×1000 + 승인, legacyBody 반환), `tests/pg/fixtures/w4_p_db.ts`(initPurchasingDb, withAdmin), `tests/pg/fixtures/w4_p_api.ts:20-32` callFromShortage·`:90` callSubmitOrder. 오류 단언 형태 `(await res.json()).error.code`(`tests/pg/w4_l_atomicity.test.ts:33`). cron 시험 본보기 `tests/pg/w4_bs2_autopay_renewal.test.ts:23,192-193`(`process.env.CRON_SECRET = cronKey`, `new Request('http://localhost/api/v2/cron/…', { method: 'POST', headers: { 'x-cron-secret': cronKey } })`). 시드 회계기간 2020-01-01~2030-12-31 OPEN(`tests/pg/fixtures/seed.ts:98-108`), 계정 108·401·255 valid_from 2020-01-01(:111-117). 월 마감은 `app.module_closing_lock`(`0001_init.sql:1437-1446`)에 `module_type='ACCOUNTING'`, `lock_year_month` 를 넣으면 assertOpenDate 가 PERIOD_CLOSED 를 던진다(period.ts:25-28).
- 줄 수 제한: `node scripts/harness/line-guard.mjs` 는 200줄 넘는 src 파일 수를 래칫한다. shipment.ts 는 지금 188줄 — **이번 수정 뒤에도 200줄 이하**.

## §0 할 일 1번: 전제 확인 + 실패하는 시험부터
1. 전제 확인(하나라도 0건이면 코드를 쓰지 말고 멈춰 보고서에 적는다):
   - `grep -n "access_mode" db/migrations/*.sql` → company_feature_module 에 access_mode 를 더하는 줄.
   - `grep -n "claim_module_activation_events" db/migrations/*.sql` → 0건이어야 한다(이 계약 §2 의 0061 에서 처음 만든다). 1건 이상이면 멈춘다.
   - `grep -n "COBIL_TEST_GRANT_ALL_MODULES" scripts/db/migrate.mjs vitest.pg.config.mts` → 둘 다 1건 이상.
   - `ls db/migrations` 의 최신 번호가 0060 인지 본다. 0060 이 아니면 §2 파일을 "최신 번호 +1" 로 만들고 보고서에 실제 이름을 적는다.
2. 시험 공용 도구 `tests/pg/fixtures/pgr65c_env.ts`(새, 80줄 이하):
   - `setW4(admin: Client, companyId: string, moduleIds: string[], enabled: boolean)` → `UPDATE app.company_feature_module SET enabled=$3, updated_at=clock_timestamp() WHERE company_id=$1 AND module_id = ANY($2::text[])`, 그 뒤 `SELECT count(*)` 로 바뀐 행 수가 moduleIds.length 와 같은지 확인하고 다르면 throw.
   - `setAccessMode(admin, companyId, moduleIds, mode: 'ON' | 'READ_ONLY')` 같은 방식.
   - `insertActivation(admin, companyId, actorMemberId, newLinks: string[])` → `INSERT INTO app.outbox_event (id, company_id, topic, aggregate_type, aggregate_id, dedupe_key, payload) VALUES (app.uuidv7(), $1, 'modules_activated', 'company', $1, $2, $3::jsonb) RETURNING id` (dedupe_key = crypto.randomUUID(), payload = `{ modules: [], newLinks, actorId: actorMemberId }` — 키 이름은 0060 이 발행하는 것과 같은 `actorId`), id 반환.
   - `runBackfill(secret: string)` → `POST`(module-backfill route) 호출, `{ status, json }` 반환.
3. 아래 시험 4개(각 200줄 이하)를 먼저 쓰고, §1 전에 돌려 실패하는 이름을 보고서에 적는다. 각 시험 파일 beforeAll 에서 모듈을 바꿨으면 그 시험 끝에 `setW4(..., true)`·`setAccessMode(..., 'ON')` 로 되돌린다.

### `tests/pg/pgr65c_links.test.ts` (openLogistics)
| 이름 | 입력 | 기대 |
|---|---|---|
| T3-1 | seedShipment 뒤 `setW4(A, ['F'], false)`, `POST /api/v2/shipments` legacyBody(전량) | 201, `body.shipment.status` 'SHIPPED', `body.journal_entry` null, `body.skippedLinks` toEqual ['L2']; `SELECT count(*) FROM app.journal_entry WHERE source_type='SHIPMENT' AND source_id=<출하 id>` 0; stock_movement 증가 2; sales_order status 'FULFILLED' |
| T3-1b | F 켜고 `setAccessMode(A, ['F'], 'READ_ONLY')`, 새 seedShipment 전량 출하 | T3-1 과 같음(skippedLinks ['L2'], 전표 0) |
| T3-1c | F 끔, 부분 출하(lines 1행 수량 '1') → instruct → confirm(`tests/pg/w4_l_shipment.test.ts:131-151` 순서 그대로) | confirm 200, status 'SHIPPED', `skippedLinks` ['L2'], 그 출하 전표 0, sales_order 'PARTIALLY_FULFILLED' |
| T3-2 | 전부 켬, 새 seedShipment 전량 출하 | 201, `body.journal_entry.status` 'POSTED', `expect(body).not.toHaveProperty('skippedLinks')`, 그 출하 전표 1 |
| L1-a | 새 seedShipment 뒤 `setW4(A, ['S','P','U'], false)`, 전량 출하 POST | 409, error.code 'LINK_DISABLED'; logisticsCounts 의 shipments·lines·movements·journals 그대로; sales_order 'APPROVED' 그대로 |
| L1-b | 같은 상태, 부분 출하 POST(lines 1행) | 409 LINK_DISABLED, shipments 그대로 |
| L1-c | 같은 상태, `GET /api/v2/shipments/picking?sales_order_id=<id>&from_location_id=<loc>` | 409 LINK_DISABLED |
| L1-d | 전부 켠 채 부분 출하 PLANNED 생성 → S,P,U 끔 → instruct → confirm | instruct 200, confirm 200, status 'SHIPPED', sales_order 'PARTIALLY_FULFILLED'(확정·수주 상태 갱신은 막지 않음) |

### `tests/pg/pgr65c_direct_shipment.test.ts` (openLogistics)
beforeAll: 입고 `POST /api/v2/stock-receipts` `{ item_id, to_location_id: locationId, quantity: 20, unit_price: 1000 }`(w4_l_seed.ts:10-13 그대로). SCM 단독 = `setW4(A, ['S','P','U','F','N','H','A','Q'], false)`.
본문 기본값 `body0 = { party_id: env.seed.partyId, from_location_id: env.seed.locationId, lines: [{ item_id: env.seed.itemId, quantity: '2', unit_price: 1500 }] }`.

| 이름 | 입력 | 기대 |
|---|---|---|
| D1 | SCM 단독, `POST /api/v2/shipments/direct` body0 | 201, `body.shipment` 의 status 'SHIPPED'·sales_order_id null·party_id = partyId, `body.journal_entry` null, `body.skippedLinks` ['L2']; DB shipment 행 sales_order_id NULL·party_id·status SHIPPED·shipped_at NOT NULL; shipment_line 1행 sales_order_line_id NULL·quantity '2.000000'·unit_price '1500.0000'·supply_amount_krw '3000'·tax_amount_krw '300'; stock_movement 1행 movement_type 'ISSUE'·source_type 'SHIPMENT'·quantity '2.000000'·amount_krw '3000'; stock_balance(item, location, lot NULL) on_hand 2 감소; sales_order 수 그대로 |
| D2 | `setW4(A, ['F'], true)`(영업은 꺼진 채), body0 | 201, `body.journal_entry.status` 'POSTED', skippedLinks 없음; journal_entry source_id = 출하 id 1행, 그 전표 journal_line 차변 합 3300·대변 합 3300 |
| D3 | lines 수량 '1000' | 409 INSUFFICIENT_STOCK; logisticsCounts 의 shipments·lines·movements·journals 그대로 |
| D4 | 다섯 가지: `lines: []` / 같은 item_id 2행 / unit_price 0 / unit_price -1 / body0 에 `sales_order_id` 추가 | 다섯 모두 400; counts 그대로 |
| D5 | party_id = crypto.randomUUID() | 409 INVALID_REFERENCE; counts 그대로 |
| D6 | D1 의 출하(전표 없음)를 두고 `setW4(A, ['F'], true)`, `insertActivation(A, memberAId, ['L2'])`, runBackfill | 200; D1 출하 전표 1행, 그 전표 차변 합 3300, posting_date = shipped_at 의 KST 날짜; 이벤트 status 'DELIVERED' |

### `tests/pg/pgr65c_backfill.test.ts` (openLogistics, `process.env.CRON_SECRET = crypto.randomUUID()`)
준비: F 끔 → seedShipment + 전량 출하 2번(출하 X, Y: 둘 다 SHIPPED·전표 없음). 관리자로 `UPDATE app.shipment SET shipped_at='2026-01-15T10:00:00+09:00' WHERE id=X`, `shipped_at='2026-02-10T10:00:00+09:00' WHERE id=Y`, `INSERT INTO app.module_closing_lock (company_id, module_type, lock_year_month) VALUES (A, 'ACCOUNTING', '2026-01-01')`. 그다음 F 켬.

| 이름 | 입력 | 기대 |
|---|---|---|
| T4-1 | `insertActivation(A, memberAId, ['L2'])`, runBackfill | 200; X·Y 전표 각 1행. Y 전표 posting_date '2026-02-10', description 이 '[소급 생성]' 으로 시작하지 않음. X 전표 posting_date = `todayKst()`, description 이 '[소급 생성] 매출전표' 로 시작. 이벤트 status 'DELIVERED', attempt_count 0 |
| T4-2 | 새 이벤트 `['L2']` 다시, runBackfill | 200; X·Y 전표 수 각 1 그대로, 전체 journal_entry 수 그대로; 새 이벤트 'DELIVERED' |
| T4-3 | `INSERT INTO app.purchase_recommendation_queue (id, company_id, item_id, recommended_quantity, requirement_date, status) VALUES (…, 10, '2026-11-10', 'ORDERED')`, 이벤트 `['L1','L4']`, runBackfill | 200; shipment 수·purchase_requisition 수 그대로, 그 추천 status 'ORDERED' 그대로, X·Y 의 sales_order status 'FULFILLED' 그대로; 이벤트 'DELIVERED' |
| T4-6 | 이벤트 하나 넣고 헤더 없이 POST / `x-cron-secret: 'wrong'` 으로 POST | 둘 다 401 error.code 'UNAUTHORIZED'; 그 이벤트 status 'PENDING', attempt_count 0 |
| T4-7 | F 를 끈 채 이벤트 `['L2']`, 전표 없는 SHIPPED 출하 1건 추가 생성 뒤 runBackfill | 200; 그 출하 전표 0(isLinkEnabled 가 false 면 소급하지 않음), 이벤트 'DELIVERED' |

### `tests/pg/pgr65c_purchasing.test.ts` (initPurchasingDb, `process.env.CRON_SECRET = crypto.randomUUID()`)
PO 준비는 `tests/pg/w4_p_approval.test.ts:21-44` 그대로(관리자 INSERT purchase_order DRAFT + line, `callSubmitOrder(poId, { token: env.tokenA, companyId: A, body: { row_version: 1 } })` → instanceId), 승인은 :54-58 그대로(`UPDATE app.approval_instance SET status='APPROVED'`). completeApproval 직접 호출 인자: `ctx = { client: c, companyId: A, memberId: env.seed.memberAId, idempotencyKey: crypto.randomUUID() } as any`, `instance = { id: instanceId, document_id: poId, document_type: <approval_instance.document_type 조회값>, requester_id: env.seed.memberAId, status: 'APPROVED' } as any`, `source = { id: poId, document_type: <같은 값>, branch_id: null, version: 1 } as any`, `actionId = crypto.randomUUID()`.

| 이름 | 입력 | 기대 |
|---|---|---|
| T3-3a | `setW4(A, ['A'], false)`, withAdmin 안에서 completeApproval | 반환 toEqual `{ skippedLinks: ['L3'] }`; purchase_order status 'DRAFT' |
| T3-3b | `setW4(A, ['A'], true)`, 같은 PO 로 completeApproval | 반환 status 'ISSUED'; purchase_order 'ISSUED' |
| T3-4a | 추천 2건 PENDING INSERT(`tests/pg/w4_p_http.test.ts:32-34` 그대로), `setW4(A, ['N'], false)`, `callFromShortage({ token: env.tokenA, companyId: A, body: { recommendation_ids: [q1, q2] } })` | 409, json.error.code 'LINK_DISABLED'; purchase_requisition 수 그대로; 두 추천 status 'PENDING' 그대로 |
| T3-4b | `setW4(A, ['N'], true)`, 같은 호출 | 201(기존 동작) |
| T4-4 | PO1 승인 + DRAFT, PO2 승인 후 processApprovedOrder 로 ISSUED. `insertActivation(A, memberAId, ['L3'])`, runBackfill | 200; PO1 'ISSUED', PO2 'ISSUED' 그대로(row_version 변화 없음); 이벤트 'DELIVERED' |
| T4-5 | PO3 승인 + DRAFT, 관리자로 그 공급사 `UPDATE app.party SET status='INACTIVE'`. 이벤트 `['L3']` → runBackfill 1회 | 이벤트 status 'RETRY', attempt_count 1, last_error 'INACTIVE_SUPPLIER'; PO3 'DRAFT' |
| T4-5b | 관리자로 그 이벤트 `available_at = clock_timestamp() - interval '1 second'` 로 두고 runBackfill, 한 번 더 같은 방식 | 2회 뒤 status 'RETRY' attempt_count 2, 3회 뒤 status 'DEAD' attempt_count 3; PO3 'DRAFT'. 끝나면 공급사 status 'ACTIVE' 로 되돌림 |

### `src/lib/subscription/moduleLinks.test.ts` (node)
- M1 `linkW4Modules('L1')` toEqual ['L','P','S','T','U'] / M2 'L2' → ['F','L','T'] / M3 'L3' → ['A','P','S','U'] / M4 'L4' → ['N','P','S','U'].
- M5 `Object.keys(SALES_MODULE_W4).sort()` toEqual `[...MODULE_IDS].sort()`(`moduleCatalog.ts:63`).
- M6 `[...Object.values(SALES_MODULE_W4).flat(), ...ALWAYS_ON_W4].sort()` toEqual `[...ALL_W4_MODULE_IDS].sort()`(`src/server/modules/catalog.ts:163`, 18개, 중복 없음).
- M7 `MODULE_LINKS.map(l => l.id)` toEqual ['L1','L2','L3','L4'], 각 requires 는 PRD.md:51-56 표 그대로.

## §1 연결 카탈로그와 판정 함수
1. `src/lib/subscription/moduleLinks.ts`(새, 순수 — import 는 `./moduleCatalog` 의 `BaseModuleId` 타입만):
   - `export const SALES_MODULE_W4: Readonly<Record<BaseModuleId, readonly string[]>>` = 확정 사실 첫 줄 대응표 그대로.
   - `export const ALWAYS_ON_W4 = ['C','B','Z','X','AD'] as const`.
   - `export type LinkId = 'L1' | 'L2' | 'L3' | 'L4'`.
   - `export const MODULE_LINKS: readonly { id: LinkId; requires: readonly BaseModuleId[]; labelKey: string }[]` = L1 ['sales','scm'] '주문→출하 자동 연결', L2 ['scm','finance'] '출하→매출 전표 자동 연결', L3 ['approval','sales'] '결재→발주 자동 연결', L4 ['production','sales'] '자재 부족→구매요청 연결'.
   - `export function linkW4Modules(id: LinkId): string[]` → requires 의 W4 id 를 펼쳐 중복 없이 정렬해 반환. 모르는 id 면 throw.
2. `src/server/modules/hasModules.ts`(새):
   - `export async function isLinkEnabled(client: Pick<PoolClient, 'query'>, companyId: string, linkId: LinkId): Promise<boolean>`: `const w4 = linkW4Modules(linkId)`; `SELECT count(DISTINCT module_id)::int AS n FROM app.company_feature_module WHERE company_id=$1 AND module_id = ANY($2::text[]) AND enabled AND access_mode='ON'`; `return rows[0].n === w4.length`. 행이 없으면 false. 오류는 삼키지 않는다(42P01 포함 그대로 throw).
   - `export async function requireLink(client, companyId, linkId): Promise<void>`: false 면 `throw new HttpError(409, 'LINK_DISABLED', '이 기능에 필요한 모듈을 모두 보유해야 합니다')`.

## §2 마이그레이션 `db/migrations/0061_shipment_direct.sql`(새, 번호는 §0 확인 1 기준)
```sql
-- PGR65C: 수주 없는 직접 출하(SCM 단독)와 소급 매출 전표에 쓰는 칸
ALTER TABLE app.shipment ADD COLUMN IF NOT EXISTS party_id uuid;
ALTER TABLE app.shipment_line ADD COLUMN IF NOT EXISTS unit_price numeric(20,4) CHECK (unit_price IS NULL OR unit_price >= 0);
ALTER TABLE app.shipment_line ADD COLUMN IF NOT EXISTS supply_amount_krw bigint CHECK (supply_amount_krw IS NULL OR supply_amount_krw >= 0);
ALTER TABLE app.shipment_line ADD COLUMN IF NOT EXISTS tax_amount_krw bigint CHECK (tax_amount_krw IS NULL OR tax_amount_krw >= 0);
```
같은 0061 파일 끝에 소급 이벤트 수령 함수를 아래 그대로 넣는다(outbox_event 는 회사 RLS 라 cron 이 회사를 가로질러 집으려면 definer 함수가 필요하다. LANGUAGE sql 로 쓰는 이유: plpgsql 의 RETURNS TABLE(id …) 는 칸 이름 id 와 충돌해 ambiguous 오류가 난다):
```sql
create or replace function app.claim_module_activation_events(p_limit integer)
returns table(id uuid, company_id uuid, payload jsonb, attempt_count integer)
language sql security definer set search_path = pg_catalog, app, pg_temp as $$
  with picked as (
    select e.id from app.outbox_event e
    where e.topic = 'modules_activated'
      and ((e.status in ('PENDING','RETRY') and e.available_at <= clock_timestamp())
           or (e.status = 'LEASED' and e.leased_until < clock_timestamp()))
    order by e.available_at, e.id
    limit least(greatest(coalesce(p_limit, 50), 1), 200)
    for update skip locked
  )
  update app.outbox_event o
     set status = 'LEASED', leased_until = clock_timestamp() + interval '5 minutes', updated_at = clock_timestamp()
    from picked
   where o.id = picked.id
  returning o.id, o.company_id, o.payload, o.attempt_count;
$$;
revoke all on function app.claim_module_activation_events(integer) from public;
grant execute on function app.claim_module_activation_events(integer) to cobil_app;
```
시험 추가(§0 의 `tests/pg/pgr65c_backfill.test.ts` 안): 같은 회사에 PENDING 이벤트 3개를 넣고 `claim_module_activation_events(2)` → 2행·두 행 status 'LEASED'·leased_until > now, 다시 `(10)` → 남은 1행만, 세 번째 호출 → 0행. topic 이 'other' 인 PENDING 이벤트는 집히지 않는다. 그리고 `tests/pg/sec_hardening.test.ts`(모든 SECURITY DEFINER 함수의 PUBLIC 실행 차단·search_path 고정 검사)를 verify 에 넣었다 — 수정 금지.
그 밖의 문장(NOT NULL·CHECK 묶음 제약·기존 행 UPDATE·인덱스)은 넣지 않는다. 수주 기반 출하는 이 칸을 NULL 로 둔다(shipment.ts·reservation.ts 의 INSERT 는 바꾸지 않는다).

## §3 연결 지점 적용
1. `src/server/logistics/w4/shipment.ts`:
   - import 에 `import { isLinkEnabled, requireLink } from '@/server/modules/hasModules';` 한 줄.
   - createShipment `:25` 다음 줄(readOrder 전)에 `await requireLink(client, companyId, 'L1');`. 전량·부분(:28) 모두 이 줄을 지난다.
   - `:89-92` 를 `const journal = await isLinkEnabled(client, companyId, 'L2') ? await createSalesJournalEntry({ …인자 그대로… }) : null;` 로 바꾼다. `:98-99` 반환 객체 끝에 `...(journal ? {} : { skippedLinks: ['L2'] })`.
   - shipmentAction `:165-170` 도 같은 방식(`ctx.client`, `ctx.companyId`), `:187` 반환에 같은 펼침. shipmentAction 에는 requireLink 를 넣지 않는다(R5).
   - 파일 200줄 이하.
2. `src/server/logistics/w4/picking.ts`: import 한 줄, `:10` requireSingleQuery 다음 줄에 `await requireLink(ctx.client, ctx.companyId, 'L1');`. logisticsOverview(:49-77)는 건드리지 않는다.
3. `src/server/engines/approval/completion.ts`: import 한 줄(`'../../modules/hasModules'`), `:44` if 블록 안 첫 줄에 `if (!(await isLinkEnabled(ctx.client, evidence.company_id, 'L3'))) return { skippedLinks: ['L3'] };`. STOCKTAKE 분기(:54-66)는 바꾸지 않는다. decision.ts 는 바꾸지 않는다(반환값을 버리므로 결재는 APPROVED, 발주는 DRAFT 로 남는다).
4. `src/server/purchasing/shortage.ts`: import 한 줄(`'../modules/hasModules'`), `:11` 함수 본문 첫 줄(:12 빈 목록 검사보다 앞)에 `await requireLink(client, companyId, 'L4');`.
5. `src/server/finance/createSalesJournalEntry.ts`: SalesJournalParams(:6-18)에 `postingDate?: string;`, `memoPrefix?: string;` 추가. `:26` → `const day = params.postingDate ?? todayKst();`. `:49` description → `` `${params.memoPrefix ?? ''}매출전표 (출고: ${params.shipmentDocNo})` ``. 기존 호출 shipment.ts 두 곳은 새 인자를 넘기지 않는다(동작 같음).

## §4 직접 출하
1. `src/server/logistics/w4/directShipment.ts`(새, 200줄 이하):
   - `createDirectShipmentSchema = z.object({ party_id: idSchema, from_location_id: idSchema, carrier_id: idSchema.optional(), tracking_no: z.string().trim().min(1).max(100).regex(/^[A-Za-z0-9_-]+$/).optional(), lines: z.array(z.object({ item_id: idSchema, quantity: quantitySchema, unit_price: z.union([z.number().int().min(1).max(Number.MAX_SAFE_INTEGER), z.string().regex(/^[1-9]\d{0,14}$/)]).transform(String) }).strict()).min(1).max(200).superRefine(같은 item_id 두 번이면 custom issue) }).strict()`. idSchema·quantitySchema 는 `./schema`(:6-10)에서 import. schema.ts 는 바꾸지 않는다.
   - `export async function createDirectShipment(ctx: RouteContext<z.infer<typeof createDirectShipmentSchema>>)` 순서:
     1. `const branch = ctx.branchId ?? null;` `await requireRowPermission(ctx, branch, 'shipment', 'create')`, `await requireLocation(ctx, input.from_location_id, branch)`(reservation.ts:15, :49).
     2. `validateItems(client, companyId, 품목 id 목록)`, `validatePartyAndCarrier(client, companyId, input.party_id, input.carrier_id, branch)`(reservation.ts:77, :63).
     3. 번호: `const today = todayKst()`, SHP 번호 → 행마다 MOV 번호(shipment.ts:47-50 순서 그대로).
     4. 재고 잠금·부족 검사: shipment.ts:51-61 의 쿼리·비교 그대로(부족이면 409 INSUFFICIENT_STOCK).
     5. 금액: 행마다 `supply = BigInt(new Big(quantity).times(unit_price).round(0, Big.roundDown).toFixed(0))`, `tax = await calculateTaxAmount(client, companyId, supply)`. 합계 supply·tax·합 중 하나라도 `BigInt(Number.MAX_SAFE_INTEGER)` 초과면 `dependencyBlocked('LOGISTICS_FINANCE_DECIMAL_CONTRACT_REQUIRED')`(shipment.ts:68-70 과 같음).
     6. INSERT: `app.shipment`(id, company_id, branch_id, document_no, carrier_id, sales_order_id NULL, party_id, tracking_no, status 'PLANNED', created_by, updated_by) → 행마다 `app.shipment_line`(sales_order_line_id NULL, item_id, quantity, unit_price, supply_amount_krw, tax_amount_krw) → `app.stock_movement`(shipment.ts:82-87 칸 그대로, unit_price = 입력 단가, amount_krw = 행 supply, idempotency_key `${shipmentId}:sm:${lineId}`).
     7. L2: `const journal = await isLinkEnabled(client, companyId, 'L2') ? await createSalesJournalEntry({ client, companyId, branchId: branch, user_id: ctx.user_id, shipmentId, shipmentDocNo: documentNo, partyId: input.party_id, supplyAmount: Number(supply), taxAmount: Number(tax), totalAmount: Number(supply + tax), idempotencyKey: ctx.idempotencyKey }) : null;`
     8. `UPDATE app.shipment SET status='SHIPPED', shipped_at=clock_timestamp(), updated_at=clock_timestamp(), updated_by=$3, row_version=row_version+1 WHERE company_id=$1 AND id=$2`. sales_order 는 읽지도 갱신하지도 않는다.
     9. 반환 `{ shipment: { id, document_no, sales_order_id: null, party_id, status: 'SHIPPED' }, journal_entry: journal, ...(journal ? {} : { skippedLinks: ['L2'] }) }`.
   - requireLink('L1') 를 부르지 않는다(SCM 단독 출하가 목적).
2. `src/app/api/v2/shipments/direct/route.ts`(새): `src/app/api/v2/shipments/route.ts:5-12` 와 같은 형태로 `export const POST = defineRoute({ method: 'POST', action: 'create', resourceType: 'shipment', schema: createDirectShipmentSchema, successStatus: 201, handler: createDirectShipment })`.

## §5 소급 cron
1. `src/server/modules/moduleBackfill.ts`(새, 200줄 이하) `export async function runModuleBackfill(limit = 50): Promise<BackfillSummary>`(`{ claimed, delivered, retried, dead, journalsCreated, journalsSkipped, ordersIssued, failures, errors }` 모두 number):
   1. `const { rows } = await getPool().query('SELECT id, company_id, payload, attempt_count FROM app.claim_module_activation_events($1)', [limit])`.
   2. 이벤트마다 `withRequest({ user_id: payload.actorId, companyId: company_id }, async client => { … })`(renewal.ts:23-24 방식). 안에서 `newLinks: string[] = payload.newLinks ?? []`, 건별 실패 수 `fail = 0`, 첫 오류 코드 `firstError`.
   3. L2(newLinks 에 'L2' 가 있고 `isLinkEnabled(client, company, 'L2')` 가 true 일 때만):
      - 대상: `SELECT s.id, s.document_no, s.branch_id, COALESCE(s.party_id, o.party_id) AS party_id, (COALESCE(s.shipped_at, s.updated_at) AT TIME ZONE 'Asia/Seoul')::date::text AS shipped_on FROM app.shipment s LEFT JOIN app.sales_order o ON o.company_id=s.company_id AND o.id=s.sales_order_id WHERE s.company_id=$1 AND s.status='SHIPPED' AND s.cancelled_at IS NULL AND NOT EXISTS (SELECT 1 FROM app.journal_entry j WHERE j.company_id=s.company_id AND j.source_type='SHIPMENT' AND j.source_id=s.id AND j.cancelled_at IS NULL) ORDER BY s.shipped_at, s.id LIMIT 500`.
      - 금액: `SELECT sl.quantity, sl.supply_amount_krw, sl.tax_amount_krw, ol.quantity AS order_qty, ol.supply_amount_krw AS order_supply, ol.tax_amount_krw AS order_tax FROM app.shipment_line sl LEFT JOIN app.sales_order_line ol ON ol.company_id=sl.company_id AND ol.id=sl.sales_order_line_id WHERE sl.company_id=$1 AND sl.shipment_id=$2 AND sl.cancelled_at IS NULL`. 수주행이 있으면 shipment.ts:149-151 과 같은 비율 계산(`new Big(order_supply).times(new Big(quantity).div(order_qty)).round()`), 없으면 행의 supply_amount_krw·tax_amount_krw. 합계가 0 이면 `journalsSkipped++` 하고 다음 건.
      - 건마다 `SAVEPOINT pgr65c_bf` → `createSalesJournalEntry({ client, companyId, branchId: s.branch_id, user_id: actor, shipmentId: s.id, shipmentDocNo: s.document_no, partyId: s.party_id, supplyAmount, taxAmount, totalAmount, idempotencyKey: null, postingDate: s.shipped_on })` → 성공이면 `RELEASE SAVEPOINT pgr65c_bf`, `journalsCreated++`.
        - HttpError 이고 code 'PERIOD_CLOSED' → `ROLLBACK TO SAVEPOINT pgr65c_bf` 뒤 같은 호출을 `postingDate: todayKst(), memoPrefix: '[소급 생성] '` 로 한 번 더(실패 처리 규칙은 아래 둘과 같음).
        - pg 오류 code '23505' → `ROLLBACK TO SAVEPOINT pgr65c_bf`, `journalsSkipped++`.
        - 그 밖의 오류 → `ROLLBACK TO SAVEPOINT pgr65c_bf`, `fail++`, firstError 가 비었으면 오류 code(없으면 'UNKNOWN').
   4. L3(newLinks 에 'L3' 가 있고 isLinkEnabled 가 true 일 때만): `SELECT ai.id AS instance_id, ai.document_id FROM app.approval_instance ai JOIN app.purchase_order po ON po.company_id=ai.company_id AND po.id=ai.document_id WHERE ai.company_id=$1 AND ai.status='APPROVED' AND ai.document_type IN ('PO','PURCHASE_ORDER') AND ai.cancelled_at IS NULL AND po.status='DRAFT' AND po.cancelled_at IS NULL ORDER BY ai.id LIMIT 500`. 건마다 SAVEPOINT → `processApprovedOrder(client, company, actor, document_id, instance_id)` → 성공 `ordersIssued++` / 실패 ROLLBACK TO SAVEPOINT, `fail++`, firstError.
   5. L1·L4 는 실행할 일이 없다(SPEC F4: 게이트가 열리면 미완료 건이 그대로 대상).
   6. 같은 트랜잭션 끝에서 이벤트 마감:
      - fail 0 → `UPDATE app.outbox_event SET status='DELIVERED', leased_until=NULL, last_error=NULL, updated_at=clock_timestamp() WHERE id=$1 AND company_id=$2 AND topic='modules_activated'`, `delivered++`.
      - fail > 0 → `next = attempt_count + 1`; `UPDATE app.outbox_event SET status=$3, attempt_count=$4, available_at=clock_timestamp() + interval '10 minutes', leased_until=NULL, last_error=$5, updated_at=clock_timestamp() WHERE id=$1 AND company_id=$2 AND topic='modules_activated'`(status = next >= 3 ? 'DEAD' : 'RETRY'), retried 또는 dead +1, `failures += fail`.
      - 모든 outbox UPDATE 에 `topic='modules_activated'` 조건을 넣는다(idempotency topic 이 같은 표를 쓴다, SPEC R4).
   7. withRequest 자체가 throw 하면(begin_request 실패 등) 두 번째 `withRequest` 로 6 의 실패 UPDATE 를 last_error = 오류 code 로 실행한다. 그것도 throw 하면 `errors++` 하고 다음 이벤트로 간다.
2. `src/app/api/v2/cron/module-backfill/route.ts`(새): subscription-renewal/route.ts:1-24 를 그대로 본떠 `requireCronSecret(req)` → `const summary = await runModuleBackfill()` → `Response.json(summary, { status: 200 })`, 오류 처리·ERROR_MESSAGES 도 같은 모양. GET 은 만들지 않는다. vercel.json 은 바꾸지 않는다.

## §6 끝내기
verify 를 포그라운드로 끝까지 돌려 exit 0 을 확인한다(PG 가 ECONNREFUSED 5432 면 멈추고 보고 — 코드를 바꿔 우회하지 마라). `REPORT_PGR65C-MODLINK.md`: §0 전제 확인 결과(grep 원문 줄), 실제 마이그레이션 파일 이름, 바뀐 파일과 줄 수(shipment.ts 최종 줄 수 포함), §0 구현 전 실패 이름, verify 단계별 결과(파일별 통과 수), 남은 막음 표(없으면 '없음'). owns 파일과 PLAN.md 만 `git add` 하고 `git commit -m "feat(modules): PGR65C 모듈 간 연결·직접 출하·소급"`. push 금지.

## 금지
- 연결이 꺼졌을 때 본 동작을 실패시키기 금지: L2(`shipment.ts:89-92`, `:165-170`, 직접 출하)·L3(`completion.ts:44-52`)은 건너뛰기만 한다. 409 LINK_DISABLED 는 L1(`shipment.ts:25` 다음, `picking.ts:10` 다음)과 L4(`shortage.ts:11` 다음) 세 곳에만 넣는다. shipmentAction(`shipment.ts:102-188`)의 확정·수주 상태 갱신(:96-97, :183-186)에 requireLink 를 넣지 마라.
- 연결 판정에 `src/server/modules/readModules.ts`·`checkModule.ts`·`catalog.ts`(:168 getDefaultModuleFlags) 사용·수정 금지 — isLinkEnabled 는 company_feature_module 을 직접 읽는다. PGR65B 소유 파일(defineRoute.ts, readModules.ts, checkModule.ts, routeModuleMap.ts, catalog.ts, definePortalRoute.ts, src/server/resources/domains/**, src/server/modules/index.ts) 수정 금지.
- `process.env` 로 연결·직접 출하·소급 동작을 바꾸는 분기 금지(cron 비밀은 기존 requireCronSecret 만 쓴다). isLinkEnabled 에서 오류를 잡아 true·false 로 바꾸기 금지.
- 기능 삭제·무력화 금지: 수주 기반 출하·부분 출하·피킹·결재 완료·from-shortage 경로 삭제, 항상 409·503 반환, `dependencyBlocked` 새로 추가(§4-1-5 의 기존과 같은 금액 상한 1곳 제외) 금지.
- `src/server/logistics/w4/schema.ts`(createShipmentSchema :35-42), `reservation.ts`, `src/server/purchasing/approval.ts`, `src/server/engines/approval/decision.ts`, `src/server/finance/w4/*.ts`, PGR65A 마이그레이션, `vercel.json` 수정 금지. 이미 적용된 옛 마이그레이션 수정 금지.
- 기존 시험(tests_checked 의 파일 전부) 수정·단언 삭제·완화·`it.skip`·`it.todo` 금지. 새 시험의 기대값을 구현에 맞춰 바꾸기 금지 — 표의 값과 다르면 멈추고 보고한다.
- owns 밖 커밋 금지, push 금지, 백그라운드 실행 금지, BOM 금지.
