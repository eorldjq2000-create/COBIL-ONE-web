---
intent: "PGR38-SVC — A/S 부품 출고·수리 완료 v2 서버 신설과 화면 연결. 화면(src/app/[lang]/service/page.tsx:94-100,121,132)은 v2 경로를 먼저 부르고 실패하면 옛 Firestore 경로로 조용히 넘어가는데 v2 서버가 없어 늘 옛 경로로 갔다. 시험(tests/pg/w4_service_tickets.test.ts)은 없는 입력 형식으로 전이를 부르고, 실행 중인 서버(127.0.0.1:3000)를 fetch 해 연결 실패를 503 으로 삼켰다."
risk: high
owns:
  - "src/app/api/v2/service/tickets/[id]/parts/route.ts"
  - "src/app/api/v2/service/tickets/[id]/complete/route.ts"
  - "src/server/service/ticketWork.ts"
  - "src/server/service/ticketWork.test.ts"
  - "src/app/[lang]/service/page.tsx"
  - "src/app/[lang]/service/__tests__/service_tickets.ui.test.tsx"
  - "tests/pg/w4_service_tickets.test.ts"
  - "tests/pg/w4_service_parts_complete.test.ts"
  - "REPORT_PGR38-SVC.md"
owns_source: "클로드 확인(11-10 21:00, 조사 에이전트 보고 + 직접 확인) — 합류 레인 pgr35-all a4c47772. 표 db/migrations/0001_init.sql:2567 service_ticket(status RECEIVED/TRIAGED/ASSIGNED/IN_SERVICE/COMPLETED/CLOSED/CANCELLED), :2592 service_part_usage(service_ticket_id, item_id, quantity 양수, stock_movement_id not null unique), :2602-2610 service_charge(charge_type, amount_krw 0 이상, tax_amount_krw, journal_entry_id), :699-708 stock_location(warehouse_id, location_type INTERNAL/TRANSIT/QC/SUBCONTRACT/CUSTOMER/SCRAP). 자원 src/server/resources/domains/groupware_service_service.ts:64-96(resourceType service_ticket, 전이표 :87-93 RECEIVED→TRIAGED→ASSIGNED→IN_SERVICE→COMPLETED), :99-150 부품·청구 자원은 readOnly. 재고 출고 함수 src/server/inventory/movement.ts:5-27 executeStockMovement(client, companyId, branchId, input, idempotencyKey) → src/server/inventory/posting.ts:26 postStockMovement(재고 부족 409 INSUFFICIENT_STOCK, 멱등키 회사 단위 unique). 성공 본문은 handler 반환값 그대로(src/server/http/defineRoute.ts:153-163), 오류 본문 {error:{code,message}}(src/server/http/errors.ts:13-21). 전이 경로 본문 strict {from,to}(src/app/api/v2/r/[resource]/[id]/transition/route.ts:19-24). 시드 창고·위치 tests/pg/fixtures/seed.ts:17-18,132-140(warehouseId, locationId INTERNAL). 고정 멱등키 선례 src/app/[lang]/production/mrp/components/MrpCreateProductionOrderButton.tsx 의 idempotencyRef."
verify: "npx tsc --noEmit && npx vitest run src/server/service && npx vitest run -c vitest.ui.config.mts src/app/[lang]/service/__tests__/service_tickets.ui.test.tsx && npx vitest run -c vitest.pg.config.mts tests/pg/w4_service_tickets.test.ts tests/pg/w4_service_parts_complete.test.ts && node scripts/harness/modal-portal-guard.mjs && node scripts/harness/view-inline-guard.mjs"
attempt: 1
open:
  - none
---

포그라운드로만. 하위 에이전트 금지. 커밋하지 마라. BOM 없이. 비밀값 출력 금지.
**시험 안에서 표 구조 변경 금지, 시험의 오류 삼키기 금지, 단언 약화·skip 금지, 마이그레이션 추가 금지. 못 고치면 파일:줄과 이유를 REPORT 에 적고 멈춘다.**

## 확정된 규칙 (이대로 구현)
- 두 경로 모두 `defineRoute({ method:'POST', action:'update', resourceType:'service_ticket', schema, successStatus:200, handler })`, id 는 `ctx.params.id`. 티켓은 `SELECT ... FOR UPDATE` 로 잠근다. 행 없음(다른 회사 포함) → 404 NOT_FOUND.
- **부품 출고** 입력(strict): `{ warehouse_id: uuid, location_id?: uuid, parts: [{ item_id: uuid, item_name?: string(최대 200, 서버는 쓰지 않음), qty: 정수 1~100000, unit_price: 정수 0~10000000000, lot_id?: uuid }] (1~20개), note?: string(최대 1000) }`.
  - 티켓 상태가 ASSIGNED·IN_SERVICE 가 아니면 409 INVALID_STATE.
  - 출고 위치: location_id 가 있으면 그 행의 warehouse_id 가 입력 warehouse_id 와 같아야 한다(다르거나 없으면 400 LOCATION_MISMATCH). 없으면 그 창고의 location_type 'INTERNAL' 위치 중 code 오름차순 첫 행, 없으면 400 LOCATION_REQUIRED.
  - 부품마다 `executeStockMovement(ctx.client, ctx.companyId, ctx.branchId, { item_id, from_location_id, quantity: qty, unit_price, movement_type:'ISSUE', source_type:'SERVICE_TICKET', source_id: 티켓 id, lot_id }, \`${ctx.idempotencyKey}:part:${i}\`)` 후 service_part_usage 1행(service_ticket_id, item_id, quantity, stock_movement_id). 하나라도 실패(재고 부족 409 INSUFFICIENT_STOCK 등)하면 트랜잭션 전체 되돌림.
  - 티켓이 ASSIGNED 면 IN_SERVICE 로, row_version + 1.
  - 응답 `{ ticket: <티켓 행>, part_usages: [<이번에 만든 행>] }`.
- **수리 완료** 입력(strict): `{ labor_minutes: 정수 0~100000, labor_rate?: 정수 0~10000000(기본 0), note?: string(최대 1000) }`.
  - 티켓 상태가 IN_SERVICE 가 아니면 409 INVALID_STATE.
  - 공임 = `Math.floor(labor_minutes * labor_rate / 60)`(정수 연산), 공임 > 0 이면 service_charge 1행(charge_type 'LABOR', amount_krw 공임, tax_amount_krw `Math.floor(공임 / 10)`, journal_entry_id null).
  - 티켓을 COMPLETED 로, row_version + 1. 응답 `{ ticket, labor_charge: <행 또는 null> }`.
- 청구(charge)·배정 경로는 이번 범위가 아니다.

## 할 일
1. **실패하는 시험 먼저.** src/server/service/ticketWork.test.ts — 공임 계산 함수 `laborAmount(minutes, rate)`·`laborTax(amount)` 단위 시험: (60, 50000) → 50000·5000, (90, 50000) → 75000, (1, 59) → 0(내림), (0, 50000) → 0, (59, 1) → 0.
2. **서버 모듈** src/server/service/ticketWork.ts(`issueServiceParts`, `completeServiceTicket`, `laborAmount`, `laborTax`)와 경로 2개.
3. **기존 시험 다시 쓰기** tests/pg/w4_service_tickets.test.ts(앞쪽 보증·목록·생성 단언은 그대로 유지):
   - 배정: `api.transition` 본문 `{ from:'RECEIVED', to:'TRIAGED' }` → 200, 이어서 `{ from:'TRIAGED', to:'ASSIGNED' }` → 200, 각각 DB status 단언.
   - 재고 준비: 시험 안에서 src/app/api/v2/inventory/movements/route.ts 의 POST 를 직접 import 해 seed.itemId 를 seed.locationId 로 RECEIPT 5개(unit_price 10000) 입고 → 201.
   - 부품: 127.0.0.1:3000 fetch 를 없애고 새 parts 경로 모듈을 정적 import 해 직접 호출. 본문 `{ warehouse_id: env.seed.warehouseId, parts:[{ item_id: env.seed.itemId, qty:1, unit_price:10000 }] }` → 200, body.ticket.status 'IN_SERVICE', service_part_usage 1행, 그 위치 stock_balance.on_hand 5 → 4.
   - 완료: complete 경로 직접 호출 `{ labor_minutes:60, labor_rate:50000 }` → 200, body.ticket.status 'COMPLETED', service_charge LABOR 1행 amount_krw 50000·tax_amount_krw 5000.
   - 연결 실패를 503 으로 바꾸는 catch 는 남기지 않는다.
4. **새 PG 시험** tests/pg/w4_service_parts_complete.test.ts(200줄 이하): (a) 재고 5 에 qty 10 → 409 INSUFFICIENT_STOCK, service_part_usage 0행, on_hand 그대로, 티켓 status 그대로 / (b) RECEIVED 티켓 부품 → 409 INVALID_STATE, 부수 효과 0 / (c) ASSIGNED 티켓 완료 → 409 INVALID_STATE, service_charge 0행 / (d) 다른 창고 위치 location_id(시험 안에서 창고·위치 행 INSERT) → 400 LOCATION_MISMATCH, 부수 효과 0 / (e) 같은 멱등키·같은 본문 재전송 → 같은 응답, part_usage 1행·on_hand 1 감소만 / (f) 부품 2개 중 두 번째만 재고 부족 → 409, 첫 번째 출고도 되돌려져 part_usage 0행·on_hand 그대로 / (g) userNoPermId → 403, 부수 효과 0 / (h) labor_minutes -1 → 400 VALIDATION_ERROR.
5. **화면** src/app/[lang]/service/page.tsx: 부품(:121)·완료(:132)는 postFallback(:94-100) 을 쓰지 말고 `v2Fetch`(src/lib/v2/client.ts) 로 v2 경로만 부른다. 실패하면 `err.error?.message` 를 alert(없으면 지금 문구). 멱등키는 MrpCreateProductionOrderButton.tsx 의 idempotencyRef 방식으로 같은 시도(같은 티켓·같은 본문)의 재시도에 같은 키를 쓰고 성공 때 비운다. 청구(:143)는 이번에 바꾸지 않는다(postFallback 남음 — REPORT "남은 막음"에 파일:줄). 배정(:102-117)의 옛 경로 대체도 그대로 두고 REPORT 에 파일:줄로 적는다. 화면 시험 src/app/[lang]/service/__tests__/service_tickets.ui.test.tsx 를 돌려, 부품·완료가 옛 경로 대체를 기대해 깨지면 새 동작(v2 만 호출, 실패 시 오류 안내)에 맞게 고치고 단언 수를 줄이지 않는다. 그리고 이 파일에 시험 2개 추가: '부품 출고 v2 실패 시 옛 /api/service 경로를 부르지 않는다'(fetch 호출 목록에 '/api/service/tickets/' 로 시작하는 POST 0회, alert 1회), '같은 부품 출고를 실패 뒤 재시도하면 같은 Idempotency-Key'.
6. 검증(포그라운드, Postgres 127.0.0.1:5432 확인 후): verify 전체 요약 줄, 새·바뀐 시험 파일별 expect 수 전후를 REPORT 에.

## 금지
- 전이표(src/server/resources/domains/groupware_service_service.ts:87-93)·readOnly 자원 정의 변경, src/app/api/service/** 옛 경로 수정·삭제.
- 시험이 실행 중인 서버(127.0.0.1:3000)를 부르는 것, 실패를 다른 코드로 삼키는 것.
- 부품 출고를 재고 이동 없이 service_part_usage 만 쓰는 것(stock_movement_id 는 실제 출고 행이어야 한다).
- tests/pg/fixtures/** 수정, 마이그레이션 추가, owns 밖 파일 수정.
