# SPEC — 판매 반품

## 0. 현황 (2026-10-03 코드 조사, 읽기 전용) — 경로는 `src/` 기준

| 항목 | 현재 상태 | 근거 |
|---|---|---|
| 출하 확정 | 한 트랜잭션: 수주 읽기 → 창고 품목 읽기 → 재고 차감+`Inventory_Transactions` OUT → 수주 품목 `shipped_qty/remaining_qty` → `Shipments` 문서 → 원장 → 매출 전표 → 수주 status | `app/api/logistics/shipments/route.ts:67-189` |
| 출하 권한 | master/admin 외에는 `canManageWarehouse` | `shipments/route.ts:34-37` |
| 지점 격리 | 수주 `branch_id` 와 호출자 지점 비교, 본사 이사급·master/admin 예외 | `shipments/route.ts:74-81` |
| 창고 재고 위치 | 존재 확인은 `Inventory_Lists/{wh}`(:43), 실제 수량은 `Lists/{wh}/Items`(:132). 품목 찾기: 문서id → `sku_code` → `item_name` | `shipments/route.ts:43,132,138-146` |
| 출하 문서 | `items[{item_id,item_name,spec,qty,unit_price,total_price}]`, `supply_amount`, `vat`(행별 `floor(공급가×0.1)` 합, :124), `warehouse_id`, `branch_id`, `client_id`, `status` `SHIPPED`/`PARTIAL_SHIPPED` | `shipments/route.ts:167-173` |
| 수주 상태명 | 수주는 `PARTIALLY_SHIPPED`, 출하 문서는 `PARTIAL_SHIPPED` (철자 다름). 출하 전 상태는 `WAITING_SHIPMENT`/`APPROVED` | `shipments/route.ts:187,171`, `services/scm-pipeline.service.ts:124` |
| 수주 품목 저장 | 하위 컬렉션 `Items` 가 있으면 거기, 없으면 문서의 `items` 배열. 출하는 두 곳 모두 갱신 | `shipments/route.ts:83-87,163-165,185-188` |
| 또 다른 출하 경로 | SCM `handleCreateShipment` 가 `Shipments` 를 만든다 — `sales_order_id`·원장·재고 차감 없음(예약만) | `services/scm/scm-actions/shipments.ts:161-170` |
| 원장 | `SALE_{shipmentId}` 양수 `amount`, `COLLECTION` 은 `-amount`. 금액 0 이하면 문서 안 만듦 | `services/sales/clientLedger.ts:6-37` |
| 매출 전표 | 차 108 합계 / 대 401 공급가 / 대 255 VAT, `source:'SALES'`, 날짜 `toKstDateString()`, 출하는 `assertMonthOpen` 미호출 | `clientLedger.ts:39-63`, `shipments/route.ts:1-10` |
| 원장 집계 | `SALE`·`COLLECTION` 만 통과(:57), SALE 절댓값(:92), 잔액 = 매출−수금(:108), 상세 행 부호(:138) | `app/api/sales/receivables/route.ts:57,92,108,138` |
| 미수 화면 | `type` 이 SALE 이 아니면 전부 "수금" 배지·`-금액`으로 표시 | `components/sales/collections/ClientReceivablesAccordion.tsx:53-68` |
| 신용 한도 | 현재 `crm_customers.ar_balance` 를 읽음(원장 아님). `clientExposure` 는 저장소에 아직 없음(J2 진행 중) | `lib/sales/creditLimitGuard.ts:37-40` |
| 월 마감 | `assertMonthOpen(db, cc, 'YYYY-MM-DD', tx)` — 읽기 오류도 fail-closed, 잠김은 409 `ACCOUNTING_MONTH_LOCKED` | `lib/finance/monthLock.ts:10-20,66-95` |
| 멱등키 | 헤더 `Idempotency-Key`(영숫자·하이픈 8~64자), 회사 하위 `System_Idempotency_Logs/{key}` | `app/api/finance/aging/journal/route.ts:44-56` |
| 재고 사유 | `RETURN`(입고 허용 사유), 입고 기록 선례 `type:'IN'`+`reason_code:'RETURN'` | `lib/inventory/reasonCodes.ts:1-37`, `app/api/production/return/route.ts:149-152` |
| 감사 | `logWORMEvent` 는 자체 트랜잭션을 연다 → 다른 트랜잭션 안에서 호출 불가 | `lib/audit/wormLogger.ts:52-60` |
| 규칙 | `Companies/**` 쓰기 거부. `Shipments`·`clientReceivables` 읽기만 지점 규칙. `SalesReturns` 는 규칙 없음 = 클라이언트 읽기 거부 | `firestore.rules:5-9,650-652,731-733` |

## 1. 데이터 모델 — `Companies/{cc}/SalesReturns/{returnId}`

`returnId = 'SR_' + Idempotency-Key`(결정적 ID). 문서 존재 자체가 멱등 기록이다(별도 로그 불필요). **서버(admin SDK)만 읽고 쓴다.**

| 필드 | 설명 |
|---|---|
| return_no | `SR-YYYYMMDD-NNNN`, 날짜는 `toKstDateString()`(출하 번호는 UTC 날짜 `shipments/route.ts:65` — 따라 하지 않는다) |
| shipment_id, shipment_no, sales_order_id, client_id, client_name, branch_id, warehouse_id | 출하 문서에서 복사. 클라이언트 값 무시 |
| items[] | `{item_id, item_name, qty, unit_price, supply, vat}` — `unit_price`·`item_name` 은 출하 문서 값 |
| supply_amount, vat | 합계(정수). 계산은 §3-2 4번 |
| reason_code | `DAMAGED`(파손) · `WRONG_ITEM`(오배송) · `CHANGE_OF_MIND`(고객 변심) · `DEFECT`(품질 불량) · `OTHER`. 재고 사유 코드 `RETURN` 과 별개 |
| memo | 0~200자. `OTHER` 이면 필수 |
| restock | boolean 필수 |
| status | `COMPLETED` (v1 은 이 값만) |
| ledger_id, journal_entry_id | 생성된 원장 `RETURN_{returnId}`(금액 0이면 null) / 전표 id(미구독이면 null) |
| created_by, created_at | uid, 서버 시각 |

**출하 문서에 추가되는 필드**(`Shipments/{id}`): `items[].returned_qty`(누적), `returned_supply_amount`, `returned_vat`(누적), `return_status` = 없음/`PARTIAL`/`FULL`. **`status` 는 건드리지 않는다**: 목록 배지가 `SHIPPED`/`PARTIAL_SHIPPED` 외 값을 "출하준비"로 표시하고(`ShipmentsTable.tsx:184-191`) KPI 가 `status` 로 센다(`ShipmentsKpiCards.tsx:15-16`) → 사용자 초안의 `PARTIALLY_RETURNED/RETURNED` 를 별도 `return_status` 로 수정.

**원장 문서** `clientReceivables/RETURN_{returnId}`: `type:'RETURN'`, `amount` = **−(공급가+VAT)**, `supply_amount`, `vat`, `client_id/client_name`, `ref_type:'SALES_RETURN'`, `ref_id:returnId`, `sales_order_id`, `branch_id`(출하 값 — 규칙이 `branch_id` 로 읽기를 거른다 `firestore.rules:732`), `occurred_at`(KST 오늘), `created_by/created_at`.

## 2. API — POST `/api/sales/returns`

헤더 `Idempotency-Key`(위 정규식, 없거나 형식 오류 400 `IDEMPOTENCY_KEY_REQUIRED`). 본문:
```json
{ "shipmentId":"abc", "reason_code":"DAMAGED", "memo":"", "restock":false,
  "items":[{"item_id":"ITEM-1","qty":3}] }
```
회사 코드는 `verifyUser` 의 `userData.company_code` 에서만. 본문의 금액·회사·고객 필드는 읽지 않는다.

권한(트랜잭션 전): master/admin 통과, 아니면 `checkWritePermission(canWriteSales)` 필수(`app/api/sales/delete/route.ts:42` 선례), **`restock:true` 이면 `canManageWarehouse` 도 필수** — 재고를 올리는 일이므로 출하와 같은 권한(`shipments/route.ts:35`). 사용자 초안의 `canWriteSales` 단독에서 확장.

입력 검증(400): `items` 비어 있음, `item_id` 중복, `qty` 가 1 이상 정수 아님, `reason_code` 목록 밖, `restock` 불리언 아님, `memo` 200자 초과·`OTHER` 인데 빈 값.

### 2-1. 트랜잭션 순서 (모든 읽기 → 쓰기, 읽기 뒤에 쓰기가 있으면 Firestore 가 거부)

**읽기**
1. `SalesReturns/SR_{key}` — 있으면 멱등: 저장된 `shipment_id` 가 다르면 409 `IDEMPOTENCY_KEY_REUSED`, 같으면 200 `{idempotent:true, returnId}` 로 종료(쓰기 없음).
2. `Shipments/{shipmentId}` — 없으면 404(다른 회사 id 도 같은 404: 경로가 회사 하위라 존재 노출 없음).
3. 반품 가능 판정(§2-2). 지점 검사: `shipments/route.ts:74-81` 과 같은 규칙을 출하 `branch_id` 에 적용(공용 함수로 뽑아 재사용, 출하 라우트는 이번에 수정하지 않음).
4. 원장 `SALE_{shipmentId}` 존재 확인(없고 출하 합계가 0 초과면 409 `NOT_RETURNABLE` — SCM 경로로 만들어진 출하는 원장이 없어 반품 대상이 아니다).
5. 수주 `SalesOrders/{id}` + `Items` 하위 컬렉션(출하 `:83-87` 과 같은 방식). 수주가 사라졌으면 409.
6. `restock` 이면 창고 품목: `Lists/{warehouse_id}/Items` 에서 출하와 같은 3단 탐색(`:138-146`). 창고가 삭제됐거나 품목을 못 찾으면 409 `RESTOCK_TARGET_MISSING`(재입고 끄고 다시 시도 안내). 같은 품목이 이미 한 번 이상 쓰이면 한 번만 읽는다.
7. 재무 구독 여부(`checkModuleEntitlement(cc,'finance')`, 출하와 동일 `:48`)가 참이면 `assertMonthOpen(db, cc, toKstDateString(), tx)`. 잠김 → 409.

**쓰기**
8. `SalesReturns` 생성. 9. restock 이면 재고 `quantity += qty` + `Inventory_Transactions` `{type:'IN', reason_code:'RETURN', sub_type:'판매반품', previous_quantity, new_quantity, memo:'판매 반품 (SR-…)'}`. 10. 수주 품목 `shipped_qty −= qty`, `remaining_qty += qty`(하위 컬렉션이면 그 문서도, 배열은 항상 재기록 — 출하 `:164,186` 대칭), 수주 `status`: 전 품목 `shipped_qty 0` → `WAITING_SHIPMENT`, 아니면 `PARTIALLY_SHIPPED`. 11. 출하 `items[].returned_qty`·`returned_*`·`return_status`. 12. 원장 `RETURN_{returnId}`(금액 0 이면 생략). 13. 구독사만 반품 전표(§3-3).

트랜잭션 성공 후: `logWORMEvent({actionType:'CREATE', targetModule:'SALES_RETURN', targetId:returnId, changesAfter:{요약}})` — 자체 트랜잭션이라 안에 넣을 수 없다. 실패해도 반품은 유효하며 서버 로그에 남긴다(`SalesReturns` 문서가 1차 기록).

응답 201 `{success:true, returnId, returnNo, supply_amount, vat, restocked}`.

### 2-2. 반품 가능 수량
품목별 `가능 = shipment.items[i].qty − (items[i].returned_qty ?? 0)`. 요청 `qty` > 가능 → 400 `RETURN_QTY_EXCEEDED`(품목명·가능 수량 포함). 요청 `item_id` 가 출하 품목에 없음 → 400 `ITEM_NOT_IN_SHIPMENT`. 모든 품목이 이미 전량 반품 → 409 `ALREADY_FULLY_RETURNED`. 출하 `status` 가 `SHIPPED`/`PARTIAL_SHIPPED` 가 아니거나 `sales_order_id` 가 없으면 409 `NOT_RETURNABLE`.

## 3. 금액·전표

1. 품목 공급가 `supply = qty × unit_price`(출하 값, 정수). 2. VAT 는 행별 `floor(supply×0.1)` — 출하와 같은 방식(`shipments/route.ts:124`).
3. **누적 보정**: 이 반품으로 출하 전 품목이 전량 반품되면 `vat = shipment.vat − returned_vat(누적)`, `supply` 도 `shipment.supply_amount − returned_supply_amount` 로 맞춘다. 행별 floor 의 부분합은 전체 floor 와 다를 수 있어, 보정 없이는 완전 반품해도 원장이 0 으로 안 닫힌다.
4. 합계 = 공급가 + VAT. 0 이하(단가 0 출하)면 원장·전표 모두 생략하고 수량만 되돌린다.

### 3-3. 반품 전표 (회계 구독사만)
`type:'MANUAL'`, `date: toKstDateString()`, `source:'SALES_RETURN'`, `source_doc_id: returnId`, 상태는 `resolveEntryStatus(postingMode,'AUTO')`(출하 `:49,181`). 줄: 차 401 상품매출 `supply` / 차 255 부가세예수금 `vat`(0이면 생략) / 대 108 외상매출금 `합계`. `JournalEntrySchema.parse`+`assertBalanced` 통과 필수(`clientLedger.ts:60-61` 방식으로 새 빌더 `buildSalesReturnJournal`, `buildSaleLedger` 옆에 `buildReturnLedger` 추가).

## 4. 집계 변경

- `app/api/sales/receivables/route.ts`: `:57` 필터에 `RETURN` 추가, 그룹에 `totalReturned`(절댓값 합) 필드 추가, `:108` 잔액 = `totalSales − totalReturned − totalCollected`. 상세 행 `:117,142` 타입 유니온에 `'RETURN'`, 부호는 음수. 기존 응답 필드(`totalSales`,`totalCollected`)는 의미를 바꾸지 않는다 → 요약 카드(`CollectionSummaryCards.tsx:13-14`)가 깨지지 않음.
- `ClientReceivablesAccordion.tsx:53-68`: `RETURN` 은 "반품" 배지(별도 색 없이 기존 회색 계열), 금액 `-` 표시. 그대로 두면 "수금"으로 오표시된다.
- `hooks/sales/useClientReceivables.ts:30-50` 에 `totalReturned` 매핑 추가.
- J2 `clientExposure`: 미수 = Σ(SALE) − Σ(RETURN) − Σ(COLLECTION)(절댓값 기준). 이 문서는 계약만 정하고 구현 PLAN 에 테스트를 넣는다.

## 5. GET `/api/sales/returns?shipmentId=`
같은 인증·회사 격리, 지점 규칙 적용. `{items:[{returnId, returnNo, created_at, reason_code, restock, items, supply_amount, vat}]}` 최신순 50건. 출하 상세의 반품 이력 전용(클라이언트 직접 읽기 불가 — 규칙 없음).

## 6. 오류 코드

| code | HTTP | 발생 |
|---|---|---|
| IDEMPOTENCY_KEY_REQUIRED | 400 | 헤더 없음·형식 오류 |
| INVALID_INPUT / RETURN_QTY_EXCEEDED / ITEM_NOT_IN_SHIPMENT | 400 | 입력 오류 / 가능 수량 초과 / 출하에 없는 품목 |
| 403 | 403 | `canWriteSales`(restock 시 `canManageWarehouse`) 없음, 타 지점 출하 |
| 404 | 404 | 출하 없음(다른 회사 포함) |
| IDEMPOTENCY_KEY_REUSED / ALREADY_FULLY_RETURNED / NOT_RETURNABLE / RESTOCK_TARGET_MISSING / ACCOUNTING_MONTH_LOCKED | 409 | §2 참고 |

## 7. 테스트할 변형 입력 (vitest, **실패 케이스는 모든 `set/update` 0회 단언**)

1. 출하 수량 초과(경계: 정확히 가능 수량=통과, +1=400). 2. 같은 멱등키·같은 본문 재요청(문서·재고·원장 1회분만, 두 번째 200 `idempotent`). 3. 같은 멱등키·다른 `shipmentId` → 409.
4. 두 번 나눠 반품(3+7=10 통과, 3+8 거부), 마지막 반품 후 원장 합이 정확히 0 으로 닫힘(VAT floor 누적 보정, 행 3개·단가 홀수 케이스).
5. `restock:false`(불량): `Inventory_Transactions`·창고 `update` 0회, 나머지(수주·출하·원장·전표)는 정상. `restock:true` + 창고 품목 없음 → 409 쓰기 0회.
6. 회계 미구독: 전표 `set` 0회, 잠금 조회 0회. 구독 + 잠긴 달: 409, 재고 포함 쓰기 0회(**읽기 뒤 쓰기 순서** 위반 모의도 포함 — `app/api/logistics/shipments/route.ledger.test.ts:35,50-51` 방식).
7. 다른 회사 출하 id → 404, 존재 노출 없음. 8. 권한 없음 403(`canWriteSales` 없음 / restock 이고 `canManageWarehouse` 없음 / 타 지점). 토큰 없음 401.
9. 이미 전량 반품된 출하 → 409. 10. SCM 경로 출하(원장 없음·`sales_order_id` 없음) → 409. 11. 단가 0 출하: 원장·전표 생략, 수량만 복원.
12. 수주 품목이 하위 컬렉션인 경우 / 배열뿐인 경우 둘 다 `shipped_qty` 복원. 전량 반품 시 수주 `WAITING_SHIPMENT`, 일부면 `PARTIALLY_SHIPPED`.
13. 본문에 `supply_amount`·`company_code`·`unit_price` 를 넣어 보내도 무시. 14. 수량 `1.5`·`0`·`-1`·문자열·`item_id` 중복·`items` 빈 배열.
15. 미수금 API: SALE 100 + RETURN −30 + COLLECTION −20 → 잔액 50, `totalSales` 100 유지, RETURN 은 `branch_id` 지점 필터 적용.
