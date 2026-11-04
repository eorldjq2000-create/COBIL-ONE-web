# 시리얼 번호 관리 — SPEC
## 1. 데이터
- 회사 단위 대장 `Companies/{cc}/SerialLedger/{item_id}__{serial}`(결정적 id → 회사 내 유일): `{item_id, serial, status:'IN'|'OUT'|'SHIPPED'|'RETURNED'|'SCRAPPED', warehouse_id?, list_id?, lot_no?, client_id?, shipment_id?, warranty_until?, history:[{at, action, ref, by}]}`.
- 기존 `Lists/{listId}/Items/{itemId}/Serials/{serial}` 는 **호환 유지**(바코드 화면이 읽음) — 대장이 원본, 기존 경로는 같은 트랜잭션에서 함께 갱신.
- firestore.rules: `Serials` 읽기 규칙 누락 여부 에뮬레이터 시험으로 확인 → 누락이면 **규칙 변경 목록**(단일 원본).
## 2. 동작 변경 (barcode/route.ts)
- 입고: 대장에 `IN` 인 시리얼 재입고 → 409 `SERIAL_ALREADY_IN`(덮어쓰기 금지). `OUT`/`RETURNED` 면 재입고 허용(history 추가).
- 출고: 대장에 없거나 `IN` 아님 → 409 `SERIAL_NOT_IN_STOCK`(500 금지).
- 출하 확정(`logistics/shipments`): 시리얼 관리 품목이면 시리얼 목록 필수(없으면 409 `SERIALS_REQUIRED`) → `SHIPPED` + client·shipment 기록, 보증기간 = 출하일 + 품목 보증개월(품목 필드 없으면 null).
- 반품(`sales/returns`): 시리얼 `RETURNED`.
## 3. API
GET `/api/inventory/serials?q=&status=&item=` (회사·지점 스코프), GET `/api/inventory/serials/{item}/{serial}`(이력), POST `/api/inventory/serials/backfill`(기존 하위 컬렉션 → 대장, master 만, 배치·멱등).
## 4. 시험
재입고 409, 없는 시리얼 출고 409, 출하·반품 상태 전이, 기존 경로 동시 갱신, 백필 멱등, 지점 격리.

## 공통
상태 변경은 `/api/*` + firebase-admin 트랜잭션·zod·`verifyUser`·모듈 게이트·권한·지점 스코프·감사로그·KST, 화면 `t()`(ko.json 만), 파일 ≤199줄, 금액 `원`.
