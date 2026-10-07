# REPORT — IV3 발주 입고 2경로 이동평균 갱신

## 1~5 항목 대비표

| 번호 | 요구사항 | 구현 내용 | 결과 |
|---|---|---|---|
| 1 | `poItemsMap`에 단가 담기 (`price ?? unit_price`, 숫자 아니면 null) | `shipments.ts`에서 PO Items subcollection 및 `poData.items` 순회 시 `price ?? unit_price` 파싱하여 유한한 숫자면 설정, 아니면 null 저장 (추가 읽기 없음) | 완료 |
| 2 | 기존 품목 갱신 시 `buildStockChange` 연결 | `shipmentsInboundStock.ts`로 추출, `whStock.snapDoc`에서 `safety_stock`, `moving_average_cost` 추출 후 `buildStockChange` 호출하여 update에 `...itemPatch`, 로그에 `...txPatch` 반영 | 완료 |
| 3 | 새 품목 생성(set) 분기 처리 | `whStock.exists`가 false일 때 `moving_average_cost`는 PO 단가(존재 시) 주입, `status`는 `buildStockChange(prevQty 0)`의 계산 결과 주입 | 완료 |
| 4 | `goodQty 0` (전량 불량) 재고·평균 무변경 | `goodQty <= 0`일 때 `applyInboundStockInTx` 즉시 반환하여 재고 update/set 및 로그 생성 0건 유지 | 완료 |
| 5 | 택배 자동 입고 `FieldValue.increment` 대체 및 이동평균 갱신 | `autoGoodsReceipt.ts`에서 쓰기 전 `PurchaseOrders/{poId}/Items/{itemId}`를 get하여 단가 확보, 이미 읽은 스냅샷 기반 읽기-계산-쓰기로 `quantity: newQty` 및 `...itemPatch` update 반영, 기존 멱등성 보존 | 완료 |

## 신규 테스트 목록

### `src/services/scm/scm-actions/inboundAvg.iv3.test.ts`
1. 재고 10·평균 1000 + 입고 10·단가 2000 → 평균 1500·수량 20
2. PO 단가 없음 → moving_average_cost 키 없음
3. 첫 입고(평균 없음) → 입고단가
4. 재고 −5 에서 입고
5. 부분 입고 2회 누적 평균
6. 전량 불량 → 재고·평균 무변경
7. 새 품목 생성 시 평균 = 단가
8. 권한·상태 거부 → 쓰기 0

### `src/lib/scm/autoGoodsReceipt.avg.test.ts`
1. increment 사용 0(update 값이 숫자)
2. PO 품목 단가로 평균 갱신
3. PO 품목 문서 없음 → 평균 키 없음
4. 같은 건 재호출 → 쓰기 0
5. get 이 모든 쓰기보다 먼저

## verify 실행 결과 (끝 10줄)

```
Test Files  34 passed (34)
Tests  217 passed (217)
Start at  23:40:54
Duration  7.26s (transform 7.95s, setup 0ms, import 54.61s, tests 1.29s, environment 7ms)

[Line Guard] 200줄 초과 파일 개수: 28 (기준선: 28)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
```
