# REPORT_MC2: MRP 자재소요 데이터 로더 구현 보고서

## 1~9 항목 대비 표

| 항목 | 요구사항 명세 | 구현 상태 및 위치 |
|---|---|---|
| 1. 완제품 BOM 찾기 | explode와 동일 순서 (doc id → product_id → product_code), 없으면 `root: null` | `mrpDataLoader.ts:47-66` 완제품 BOM 문서 순차 검색 및 `root: null` 반환 완료 |
| 2. 재귀 BOM | `product_code == sku_code`로 반제품 전개, 깊이 6 상한, 조상 스택 순환 감지 시 `flags.cycleProductCodes` 기록 및 중단 | `mrpDataLoader.ts:133-157` 깊이 6 제한(`MAX_DEPTH=6`), 조상 Set 추적 및 cycle 중단 구현 |
| 3. 실재고 | `listCompanyItems` 1회 호출(`// ponytail: 회사 품목 전체 1회 읽기...`), `matchInventoryItem` 매칭 항목 `availableOf` 창고 합산, 미매칭 시 0 + `flags.unmatchedItems` | `mrpDataLoader.ts:68-73`, `mrpDataLoader.parts.ts:51-87` 창고별 그룹핑 및 가용재고 합산 구현 |
| 4. 열린 발주 (입고예정) | `PurchaseOrders.limit(200)`(추가 조건 없음), 터미널 상태(RECEIVED, COMPLETED, CANCELLED, CANCELED, REJECTED) 제외 후 하위 `Items` 수량 합산, 200건 도달 시 `flags.openPoTruncated` | `mrpDataLoader.parts.ts:89-118` 및 `mrpDataLoader.ts:75-76` 입고예정(inFlightQty) 집계 완료 |
| 5. 거래처 | `preferred_vendor_id \|\| vendor_id` 실존 `Clients/{id}`만 매핑(name·client_name), 없으면 비움 + `flags.unresolvedVendorItems`, 기본값('협력사') 절대 금지 | `mrpDataLoader.ts:114-129` 실존 거래처만 바인딩, 미해결 시 플래그 기록, '협력사' 기본값 배제 |
| 6. 리드타임·MOQ | `lead_time_days`·`moq` > 0이면 사용, 아니면 7·1 + `flags.leadTimeAssumedItems` | `mrpDataLoader.parts.ts:135-144` 미지정 시 7일/1개 기본 가정값 적용 및 플래그 기록 |
| 7. 단가·안전재고 | 단가: `purchase_price ?? cost_price ?? price`(기본 0), 안전재고: `safety_stock`(기본 0) | `mrpDataLoader.parts.ts:125-133` 단가 및 안전재고 우선순위 파싱 완료 |
| 8. 거래처 캐시 및 readCount | 동일 Clients 1회만 조회(메모리 캐시), readCount는 문서 읽기 수 합산 | `mrpDataLoader.ts:79-88` `clientCache` 적용, readCount 정확 합산 추적 |
| 9. Firestore 쓰기 0 | 순수 읽기 전용 모듈 (쓰기 메서드 일체 미호출) | 엄격 목 테스트로 쓰기 0건 검증 완료 |

## 200줄 규칙 분할 사항
- `src/lib/mrp/mrpDataLoader.ts`: 169줄
- `src/lib/mrp/mrpDataLoader.parts.ts`: 173줄 (PLAN 허용 명칭: 200줄 이하 유지 위한 헬퍼 모듈 분리)
- `src/lib/mrp/mrpDataLoader.test.ts`: 179줄

## 테스트 목록 (`src/lib/mrp/mrpDataLoader.test.ts`)
1. `2단 BOM(반제품 product_code = 자재 sku_code) → 트리 2단`
2. `순환(A 의 자재 B, B 의 자재 A) → 중단·cycleProductCodes`
3. `깊이 7 → 6에서 멈춤`
4. `같은 sku 가 창고 2곳 → 재고 합산, qc_hold 차감`
5. `매칭 안 되는 자재 → 0·unmatchedItems`
6. `열린 PO 2건(하나 RECEIVED) → 열린 것만 inFlight`
7. `vendor_id 있는데 Clients 없음 → 비움·unresolved`
8. `Clients 있음 → 이름 설정 및 캐시`
9. `lead_time 없음 → 7·assumed`
10. `다른 회사 데이터 미사용(listCompanyItems 에 cc 전달 단언)`
11. `'협력사' 문자열이 결과 어디에도 없음 및 쓰기 0`

## verify 실행 결과 (끝 10줄)
```
 PASS view-inline guard: 0 violations found
 [kst-guard] 실측치: A(toLocale)=86, B(+9h)=2, C(JSX toISO)=1
 [kst-guard] 기준선: A=86, B=2, C=1
 [kst-guard] PASS: KST 래칫 기준선 검사를 통과했습니다.

  RUN  v4.1.11 A:/안티그래비티/코빌원/MY-DB-mc2

  Test Files  18 passed (18)
       Tests  139 passed (139)
    Start at  23:02:16
    Duration  3.55s (transform 2.17s, setup 0ms, import 6.74s, tests 1.60s, environment 3ms)

 [Line Guard] 200줄 초과 파일 개수: 28 (기준선: 28)
 [Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
```
