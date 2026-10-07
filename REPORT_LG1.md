# REPORT_LG1

## 1. 옮긴 범위 (원래 줄 → 새 위치)
- `src/app/api/logistics/shipments/route.ts:52-62` (lines/items 입력 검증 및 정규화)
  → `src/lib/logistics/shipmentLines.ts:31-72` (`validateAndNormalizeShipmentLines`)
- `src/app/api/logistics/shipments/route.ts:68-186` (`db.runTransaction` 트랜잭션 본문 전체: 멱등 체크, 수주 조회 및 권한/상태 검사, 품목 매칭 및 잔여 수량 검증, 창고 재고 확인 및 assertAvailable, 출고 재고 차감 및 Inventory_Transactions 기록, Shipments 문서 생성, 매출채권(clientReceivables) 및 회계분개(JournalEntries) 연동, SalesOrders 상태 업데이트)
  → `src/lib/logistics/executeShipment.ts:73-193` (`executeShipment`)
- `src/app/api/logistics/shipments/route.ts`
  → 196줄에서 98줄로 슬림화, `validateAndNormalizeShipmentLines` 호출 및 `executeShipment(db, ...)` 위임 구조로 전환 (동작 변경 0)

## 2. 기존 테스트 7개 결과 (무수정 100% PASS)
- `src/app/api/logistics/shipments/route.test.ts`: PASS (17 tests)
- `src/app/api/logistics/shipments/route.clientname.test.ts`: PASS (3 tests)
- `src/app/api/logistics/shipments/route.idem.test.ts`: PASS (2 tests)
- `src/app/api/logistics/shipments/route.ledger.test.ts`: PASS (4 tests)
- `src/app/api/logistics/shipments/route.number.test.ts`: PASS (3 tests)
- `src/app/api/logistics/shipments/route.r1.test.ts`: PASS (6 tests)
- `src/lib/inventory/i2b.decrement.test.ts`: PASS (8 tests)
- (신규) `src/lib/logistics/shipmentLines.test.ts`: PASS (8 tests)

## 3. verify 끝 10줄
```
PASS view-inline guard: 0 violations found
[kst-guard] PASS: KST 래칫 기준선 검사를 통과했습니다.
[Error Leak Guard] PASS: 기준선을 92로 낮출 수 있습니다. (현재: 92 / 기존: 94)

 RUN  v4.1.11 A:/안티그래비티/코빌원/MY-DB-lg1

 Test Files  52 passed (52)
      Tests  313 passed (313)
   Duration  11.08s

[Line Guard] 200줄 초과 파일 개수: 28 (기준선: 28)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
```
