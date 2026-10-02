# FLOW — 판매 반품

> C4 Level 3 (Component) — 반품 화면·API·데이터 흐름. 화면 이름은 WIREFRAME.md 번호(W1~W4)와 맞춘다. 서버 호출은 SPEC §2·§5.

## 1. 사용자 경로

```
주문 > 출하 목록 (app/[lang]/orders/shipments/components/ShipmentsTable.tsx:195-219 버튼 영역)
 └ 행에 [반품] 버튼 (표시 조건: status 가 SHIPPED·PARTIAL_SHIPPED 이고 return_status 가 FULL 이 아님,
    그리고 canWriteSales — 서버가 최종 판정. 권한 없으면 숨김)
    └ W1 반품 모달
       ├ 품목 표: 출하 수량 · 기반품 · 반품 가능 · [반품 수량 입력] (가능 수량 초과 입력은 입력칸에서 제한)
       ├ 사유(5종 선택, 기타면 메모 필수) · 메모
       ├ [재입고] 체크: 사유가 파손/품질 불량이면 기본 끔, 그 외 기본 켬. 켜면 창고 이름 표시
       ├ 환급될 금액 미리보기(공급가·부가세·합계) — 화면 표시용, 서버가 다시 계산
       └ [반품 확정] → 확인 대화상자 ("N개 품목을 반품 처리합니다. 되돌릴 수 없습니다")
          └ POST /api/sales/returns (Idempotency-Key = 모달을 연 순간 만든 UUID, 모달을 닫기 전까지 고정)
             ├ 400 RETURN_QTY_EXCEEDED → 토스트 + 가능 수량 새로고침(다른 사람이 먼저 반품한 경우)
             ├ 409 ALREADY_FULLY_RETURNED / NOT_RETURNABLE → 토스트, 모달 닫기
             ├ 409 RESTOCK_TARGET_MISSING → 토스트 "창고에서 품목을 찾을 수 없습니다. 재입고를 끄고 다시 시도하세요" (재입고 체크 해제 유도)
             ├ 409 ACCOUNTING_MONTH_LOCKED → 토스트 "회계 마감된 달입니다. 마감 해제 후 다시 시도하세요" (재고도 움직이지 않음)
             ├ 403 → "반품 권한이 없습니다" (재입고는 창고 관리 권한 필요 문구 분리)
             ├ 네트워크 오류·시간 초과 → 같은 키로 재시도 버튼(이미 처리됐다면 200 idempotent 로 같은 결과)
             └ 201 → W2 결과 화면
 └ 행 클릭(기존 배송 추적 모달 :376-392) 하단에 W3 "반품 이력" 구역: GET /api/sales/returns?shipmentId=
 └ 영업 > 수금·미수금 탭 (ClientReceivablesAccordion): 반품 행이 "반품" 배지로 잔액을 줄인다 (W4)
 └ 수주 상세: 출하 수량 옆 "반품 N" 표시만(버튼 없음). 수주 상태가 반품으로 되돌아간 경우 기존 상태 배지가 그대로 바뀐다
```

## 2. 서버 흐름 (POST /api/sales/returns)

```
인증(verifyUser) → 회사 코드 = 토큰 → 권한(canWriteSales / restock 이면 + canManageWarehouse)
 → 입력 검증(400, 쓰기 0) → runTransaction
    [읽기 전부] 멱등 문서 SR_{key} → 출하 → 지점 규칙 → 원장 SALE_ → 수주+Items → (restock) 창고 품목
                → (재무 구독) assertMonthOpen(오늘 KST)
    ├ 멱등 문서 있음 → 동일 shipment 면 200 idempotent, 다르면 409 (쓰기 없음)
    ├ 검증 실패 (초과·미존재·전량 반품·SCM 출하·마감) → throw → 롤백, 쓰기 0건
    └ [쓰기] SalesReturns → (restock) 재고+IN 기록 → 수주 품목·상태 → 출하 returned_* → 원장 RETURN_ → (구독) 반품 전표
 → 트랜잭션 후 logWORMEvent (실패해도 반품 유효, 서버 로그)
 → 201 {returnId, returnNo, supply_amount, vat, restocked}
```

## 3. 데이터가 바뀌는 곳 (출하와 대칭)

| 출하 확정 (`shipments/route.ts`) | 반품 확정 | 조건 |
|---|---|---|
| 창고 재고 − + `Inventory_Transactions` OUT (:154-159) | 재고 + 와 IN(`reason_code:'RETURN'`) | `restock:true` 일 때만 |
| 수주 품목 `shipped_qty` +, `remaining_qty` − (:164,186) | 반대 방향 | 항상 |
| 수주 `status` SHIPPED/PARTIALLY_SHIPPED (:187) | 전량 미출하면 `WAITING_SHIPMENT`, 아니면 `PARTIALLY_SHIPPED` | 항상 |
| `Shipments` 문서 생성 (:167-173) | 같은 문서에 `returned_qty`·`returned_*`·`return_status` 누적(`status` 불변) | 항상 |
| 원장 `SALE_{id}` 양수 (:179) | 원장 `RETURN_{id}` **음수** | 합계 > 0 |
| 매출 전표 차108/대401·255 (:181) | 반품 전표 차401·255/대108 | 회계 구독사, 합계 > 0 |
| (없음) | `SalesReturns` 문서 + `assertMonthOpen` | 항상 / 구독사 |

## 4. 예외 상황 정리

- **두 사람이 동시에 같은 출하를 반품**: Firestore 트랜잭션이 출하 문서를 읽었으므로 한쪽이 재시도되어 갱신된 `returned_qty` 로 다시 판정 → 합계가 출하를 넘으면 두 번째가 `RETURN_QTY_EXCEEDED`.
- **같은 사람이 두 번 클릭**: 같은 멱등키 → 두 번째는 `SR_{key}` 문서를 보고 200 idempotent. 모달을 닫았다 다시 열면 새 키(새 반품 의도).
- **재입고했는데 창고 품목이 그사이 삭제**: 409, 아무것도 쓰이지 않음.
- **이미 전량 수금한 거래처의 반품**: 원장 잔액이 음수(고객에게 돌려줄 돈)가 된다. v1 은 막지 않고 미수금 화면에 음수 잔액으로 보인다(환급 처리는 범위 밖).
- **전표를 임시저장(DRAFT) 모드로 쓰는 회사**: 출하 매출 전표와 같이 `resolveEntryStatus` 를 따른다.
- **원장은 지점 규칙으로 읽힌다**: 반품 원장은 출하의 `branch_id` 를 복사해야 해당 지점 사용자에게 보인다.
