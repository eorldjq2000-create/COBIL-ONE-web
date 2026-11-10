---
intent: "PGR38-US — 고객 포털 v2 서버 2개 신설: 대시보드 요약(GET /api/v2/portal/summary)과 거래명세서(GET /api/v2/portal/shipments/{id}/delivery-note). 포털 대시보드 화면 레인 PGR37-UU2 가 이 두 경로를 부르도록 바뀌었는데 서버가 없어서, 이 계약 없이 합치면 대시보드 요약과 명세서 출력이 늘 비어 보인다."
risk: medium
owns:
  - "src/server/portal/w4/summary.ts"
  - "src/server/portal/w4/deliveryNote.ts"
  - "src/app/api/v2/portal/summary/route.ts"
  - "src/app/api/v2/portal/shipments/[id]/delivery-note/route.ts"
  - "tests/pg/w4_u_summary_delivery.test.ts"
  - "REPORT_PGR38-US.md"
owns_source: "클로드 확인(11-10 20:55) — 합류 레인 pgr35-all a4c47772. src/app/api/v2/portal 아래 summary·delivery-note 경로 없음(find 로 확인). 화면 레인 pgr37-uu2 의 src/app/[lang]/portal/page.tsx 가 두 경로를 호출. 포털 경로 표준 src/app/api/v2/portal/shipments/[id]/route.ts(definePortalRoute, handler({client, session, params})), 세션 src/server/portal/w4/types.ts:26-29(companyId, partyId), 거래처 범위 조회 선례 src/server/portal/w4/shipments.ts:37-48(shipment 와 sales_order 를 잇고 so.party_id = session.partyId). 표 db/migrations/0001_init.sql:496-515 sales_order(status DRAFT/APPROVED/PARTIALLY_FULFILLED/FULFILLED/CANCELLED), :518-529 sales_order_line(unit_price), :866-878 shipment(shipped_at, status … CANCELLED), :880-887 shipment_line(sales_order_line_id, item_id, quantity), :1542-1550 open_item(original_amount_krw, status OPEN/PARTIALLY_SETTLED/SETTLED/VOID), :1552-1558 open_item_allocation(debit_open_item_id, amount_krw), :59-70 company(legal_name, business_number), :242-251 party(legal_name), :330-340 item(name). 응답 타입 src/lib/portal/portalDocViews.ts:17-46(PortalDeliveryNoteItemView·SellerView·ClientView·View). 옛 요약 규칙 src/app/api/portal/summary/route.ts:25-68(진행 중 주문 수·당월 출하 수 KST·미수 잔액). 진행 중 레인 pgr37-uu2·uu3·uu5 는 src/server/portal 파일을 소유하지 않음(클로드 grep)."
verify: "npx tsc --noEmit && npx vitest run -c vitest.pg.config.mts tests/pg/w4_u_summary_delivery.test.ts tests/pg/w4_u_"
attempt: 1
bundle: "포털 서버 2개 — 화면 레인 PGR37-UU2 의 선행 서버."
open:
  - none
---

포그라운드로만. 하위 에이전트 금지. 커밋하지 마라. BOM 없이. 비밀값 출력 금지.
**시험 안에서 표 구조 변경 금지, 단언 약화·skip 금지, 기존 포털 서버 파일(src/server/portal/w4/ 의 기존 파일) 수정 금지 — 새 파일 2개에만 쓴다. 못 고치면 파일:줄과 이유를 REPORT 에 적고 멈춘다.**

## 확정된 규칙
- 두 경로 모두 `definePortalRoute({ method:'GET', readOnly:true, handler })`(src/app/api/v2/portal/shipments/[id]/route.ts 와 같은 꼴). 모든 쿼리는 `company_id = session.companyId` 와 거래처 범위(`party_id = session.partyId`, 출하는 sales_order 를 이어서) 둘 다 건다.
- **요약** `getPortalSummary(client, session)` → `{ in_progress_orders: number, shipments_this_month: number, receivable_balance: number }`:
  - in_progress_orders = 이 거래처 sales_order 중 status 가 'APPROVED' 또는 'PARTIALLY_FULFILLED' 인 건수.
  - shipments_this_month = 이 거래처 주문에 딸린 shipment 중 status ≠ 'CANCELLED' 이고 `coalesce(shipped_at, created_at)` 를 Asia/Seoul 로 바꾼 날짜가 KST 오늘이 속한 달인 건수(SQL 에서 `(x AT TIME ZONE 'Asia/Seoul')::date` 와 `date_trunc('month', (now() AT TIME ZONE 'Asia/Seoul'))` 비교).
  - receivable_balance = 이 거래처 open_item 중 status 가 'OPEN'·'PARTIALLY_SETTLED' 이고 original_amount_krw > 0 인 행마다 `original_amount_krw − (그 행이 debit_open_item_id 인 open_item_allocation.amount_krw 합)` 을 더한 값. 숫자(number)로 돌려준다.
- **거래명세서** `getPortalDeliveryNote(client, session, shipmentId)` → PortalDeliveryNoteView 모양(src/lib/portal/portalDocViews.ts:17-46):
  - 출하가 없거나 이 거래처 것이 아니면 404 NOT_FOUND(shipments.ts:37-48 와 같은 범위 조건).
  - id, shipment_no = shipment.document_no, shipped_at = shipped_at 의 ISO 문자열(없으면 '').
  - seller = { company_name: company.legal_name, biz_no: company.business_number ?? undefined }(ceo_name·address·phone 은 표에 없으므로 넣지 않는다).
  - client = { client_id: party.id, client_name: party.legal_name }.
  - items = shipment_line 마다 { item_name: item.name, qty: Number(quantity), unit_price: Number(sales_order_line.unit_price), amount: Math.round(qty × unit_price) }(sales_order_line_id 가 null 이면 unit_price 0·amount 0), 줄 순서는 shipment_line.created_at 오름차순.
  - total_amount = items.amount 합.

## 할 일
1. **실패하는 시험 먼저** tests/pg/w4_u_summary_delivery.test.ts(200줄 이하, 포털 세션·거래처 준비는 tests/pg/w4_u_http.test.ts 의 준비 코드를 따른다). 시험 안에서 데이터 행만 INSERT 한다:
   (a) 이 거래처 주문 APPROVED 1건·PARTIALLY_FULFILLED 1건·FULFILLED 1건·DRAFT 1건, 다른 거래처 APPROVED 1건 → in_progress_orders === 2.
   (b) 이 거래처 출하: 이번 달 SHIPPED 1건, 이번 달 CANCELLED 1건, 지난달(shipped_at 을 40일 전으로) 1건, 다른 거래처 이번 달 1건 → shipments_this_month === 1.
   (c) open_item: OPEN 100000, PARTIALLY_SETTLED 50000 에 allocation 20000, SETTLED 70000, 다른 거래처 OPEN 999 → receivable_balance === 130000.
   (d) 명세서: 줄 2개(수량 3·단가 1000.5, 수량 2·단가 500) → items 길이 2, amount 3002·1000, total_amount 4002, seller.company_name 이 회사 legal_name, client.client_name 이 거래처 legal_name.
   (e) 다른 거래처 출하 id 로 명세서 → 404, 없는 uuid → 404.
   (f) 세션 없이 요약 호출 → 401(definePortalRoute 의 기존 거부 그대로).
   지금 코드로 실패(경로 모듈 없음)하는 원문을 REPORT 에.
2. src/server/portal/w4/summary.ts, src/server/portal/w4/deliveryNote.ts 와 경로 2개를 위 규칙대로 만든다.
3. 검증(포그라운드, Postgres 127.0.0.1:5432 확인 후): verify 전체 요약 줄, 새 시험 expect 수를 REPORT 에.

## 금지
- 기존 포털 서버 파일·경로 수정(src/server/portal/w4/shipments.ts:37-48 는 읽기만), 화면 파일 수정.
- 거래처 범위 조건(party_id) 없이 회사 전체를 집계하는 것, 계산을 JS 부동소수로 금액 합산하는 것(금액 합은 SQL bigint 합 또는 정수 덧셈).
- 시험에서 표 구조 변경, owns 밖 파일 수정.
