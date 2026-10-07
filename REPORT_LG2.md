# REPORT — LG2 출하 확정 (SHIPMENT-CONFIRM)

## 1. 계획 대비 구현 결과 (1~4 대비 표)

| 항목 | 계획 요구사항 | 구현 내용 | 결과 |
| --- | --- | --- | --- |
| 1. 상태 헬퍼 `shipmentStatus.ts` | `getShipmentStatus(doc)`: doc.status 우선, 없으면 status_history 마지막, 없으면 READY.<br>`getCarrier`, `getTracking`, `getOrderNo` 폴백.<br>`canTransition(from, to)` 전이 검증. | 순수 함수로 구현. 35줄. 스키마 두 종(status 필드 및 status_history) 호환 및 금지 전이 3종 엄격 검증. | 완료 |
| 2. 승인 전 수주 차단 | 수주 status가 `PENDING` 또는 `PENDING_PRICE_APPROVAL`이면 409 `{ code: 'ORDER_NOT_APPROVED', message: '승인되지 않은 수주는 출하할 수 없습니다.' }`, 쓰기 0. 그 외 상태(CONFIRMED, WAITING_PURCHASE 등)는 정상 진행. | `executeShipment.ts`에서 수주 조회 직후 검사 추가. 쓰기 함수 호출 전 409 에러 발생으로 쓰기 0 보장. | 완료 |
| 3. existingShipmentRef 구현 | 트랜잭션 첫 읽기로 문서 조회(없거나 타사 경로면 404).<br>SHIPPED/PARTIAL_SHIPPED/DELIVERED면 쓰기 0으로 idempotent 반환.<br>CANCELED면 409.<br>READY면 `set(..., { merge: true })`, status_history 추가, shipment_no 유지. 복제 없이 기존 로직 재사용. | `executeShipment.ts` 및 `executeShipment.parts.ts`로 200줄 이하 유지하며 구현. 트랜잭션 첫 읽기 보장 및 merge: true 쓰기 완료. | 완료 |
| 4. 확정 API `POST /api/logistics/shipments/[id]/confirm` | 권한(master/admin/canManageWarehouse). Next 라우트 params Promise.<br>READY 문서 조회, lines 없으면 409 `LEGACY_READY_NO_LINES`.<br>창고 검증, finance postingMode.<br>requestHash `confirm:${id}`.<br>`executeShipment(db, { ..., existingShipmentRef })` 호출. | `src/app/api/logistics/shipments/[id]/confirm/route.ts` 구현(118줄). error-leak-guard 회피 및 엄격한 4xx 에러 처리. | 완료 |

## 2. 테스트 결과 및 목록

신규 작성된 3개 테스트 파일(총 24개 테스트) 포함 전체 55개 테스트 스위트(337개 테스트) 100% 통과:

### 신규 테스트 파일 및 테스트 목록
1. `src/lib/logistics/shipmentStatus.test.ts` (11 tests)
   - `status 만 있는 경우 doc.status 반환`
   - `history 만 있는 경우 status_history 마지막 항목의 status 반환`
   - `status와 history 둘 다 있는 경우 status 우선`
   - `둘 다 없으면 READY 반환`
   - `빈 history인 경우 READY 반환`
   - `알 수 없는 status도 문자열이면 그대로 반환`
   - `carrier 폴백 (carrier_name ?? carrier)`
   - `tracking 폴백 (tracking_number ?? invoice_no)`
   - `orderNo 폴백 (sales_order_no ?? order_number)`
   - `READY 전이 허용 (SHIPPED, PARTIAL_SHIPPED, CANCELED)`
   - `SHIPPED / PARTIAL_SHIPPED -> DELIVERED 전이 허용`
   - `금지 전이 3종 (DELIVERED->READY, SHIPPED->READY, CANCELED->무엇이든)`

2. `src/lib/logistics/executeShipment.guard.test.ts` (3 tests)
   - `수주 상태가 PENDING이면 409(ORDER_NOT_APPROVED) 에러 및 쓰기 0`
   - `수주 상태가 PENDING_PRICE_APPROVAL이면 409(ORDER_NOT_APPROVED) 에러 및 쓰기 0`
   - `수주 상태가 WAITING_PURCHASE이고 재고가 충분하면 성공`

3. `src/app/api/logistics/shipments/[id]/confirm/route.test.ts` (9 tests)
   - `없는 id 404`
   - `다른 회사 경로 미접근 (404)`
   - `권한 없음 403·쓰기 0`
   - `CANCELED 409·쓰기 0`
   - `이미 SHIPPED → idempotent·쓰기 0`
   - `lines 없는 옛 READY 409`
   - `정상 → 재고 차감·분개·수주 갱신 1회씩, 같은 문서 ID 유지, shipment_no 유지, status_history 추가`
   - `두 품목 중 둘째 재고 부족 → 전체 롤백(쓰기 0)`
   - `수주 잔여 초과 400`

## 3. verify 실행 결과 (끝 10줄)

```
PASS view-inline guard: 0 violations found
[kst-guard] 실측치: A(toLocale)=86, B(+9h)=2, C(JSX toISO)=1
[kst-guard] 기준선: A=86, B=2, C=1
[kst-guard] PASS: KST 래칫 기준선 검사를 통과했습니다.
[Error Leak Guard] 에러 원문 노출 매치 건수: 92 (기준선: 94)
[Error Leak Guard] PASS: 기준선을 92로 낮출 수 있습니다. (현재: 92 / 기존: 94)

 RUN  v4.1.11 A:/안티그래비티/코빌원/MY-DB-lg2

 Test Files  55 passed (55)
      Tests  337 passed (337)
   Start at  23:32:59
   Duration  10.79s (transform 6.91s, setup 0ms, import 86.27s, tests 1.55s, environment 15ms)

[Line Guard] 200줄 초과 파일 개수: 28 (기준선: 28)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
```
Exit code: 0
