# REPORT_LG34: 출하 지시 + 배송 완료 + 반품 연동

## 1. 구현 대비 표 (항목 1~7)

| 번호 | 요구 항목 | 구현 내용 | 판정 |
|---|---|---|---|
| 1 | 권한·키·창고·lines 정규화 기존 POST 재사용 | `parseShipmentIdempotencyKey`, `checkWritePermission`, `validateAndNormalizeShipmentLines` 재사용, 복제 없음 | PASS |
| 2 | 트랜잭션 선행 검증 (멱등, 수주, 지점 권한, 잔여 수량 초과) | `checkShipmentIdempotency` 멱등/409 검사, 수주 취소/거부 409, PENDING 409(`ORDER_NOT_APPROVED`), 지점 권한 403, 잔여 초과 검사만 수행 (수주 쓰기 0) | PASS |
| 3 | 쓰기 Shipments 1건만 기록 | `READY` 상태 문서 1건만 기록. 재고/원장/채권/분개/수주 쓰기 0회 완벽 단언 | PASS |
| 4 | 재고 부족 시 stockWarnings 반환 | 트랜잭션 내 가용재고(`availableOf`) 읽기 후 부족 시 `stockWarnings: [{ item_key, available, requested }]` 반환 | PASS |
| 5 | deliver 권한 및 지점 검사 | master/admin 또는 `canManageWarehouse` 권한 확인, 출하 문서 `branch_id` 기준 `validateOrderBranchPermission` 검사 | PASS |
| 6 | deliver 상태 전이 및 멱등성 | 이미 DELIVERED면 idempotent 반환(쓰기 0), READY/CANCELED/전량반품 409, SHIPPED/PARTIAL_SHIPPED만 merge(원장/수주/재고 쓰기 0) | PASS |
| 7 | salesReturn DELIVERED 허용 및 호환 | `getShipmentStatus(ship)` 도입으로 DELIVERED 허용 및 status 없이 history만 있는 레거시 문서 호환 | PASS |

## 2. 테스트 결과

### 신규 테스트 파일 및 케이스
1. `src/app/api/logistics/shipments/instruct/route.test.ts`
   - 정상 출하 지시 시 Shipments 1건만 기록하고 재고/원장/수주 등 그 외 쓰기는 0이다
   - 수주 잔여 수량을 초과하면 400 에러 및 쓰기 0회
   - 수량이 0, 음수, 소수면 400 에러 및 쓰기 0회
   - 중복 품목 요청 시 400 에러 및 쓰기 0회
   - 존재하지 않거나 삭제된 창고면 400 에러 및 쓰기 0회
   - 취소/거부된 수주면 409 에러 및 쓰기 0회
   - PENDING 미승인 수주면 409 ORDER_NOT_APPROVED 에러 및 쓰기 0회
   - 타 지점 수주에 권한 없는 사용자는 403 에러 및 쓰기 0회
   - 다른 회사 수주(존재하지 않는 수주)면 404 에러 및 쓰기 0회
   - 동일 멱등키 및 본문 재호출 시 기존 결과 반환 및 쓰기 0회
   - 동일 멱등키 다른 본문 재호출 시 409 IDEMPOTENCY_KEY_REUSED 에러 및 쓰기 0회
   - 재고 부족 시 지시는 성공하고 stockWarnings를 반환한다
   - 물류 창고 관리 권한이 없으면 403 에러 및 쓰기 0회

2. `src/app/api/logistics/shipments/[id]/deliver/route.test.ts`
   - SHIPPED 상태에서 배송 완료 처리 시 DELIVERED로 전이되고 status_history가 추가된다 (재고/원장/수주 쓰기 0)
   - 이미 DELIVERED 상태인 경우 idempotent 반환 및 쓰기 0회
   - READY 상태에서 호출 시 409 에러 및 쓰기 0회
   - CANCELED 상태에서 호출 시 409 에러 및 쓰기 0회
   - 전량 반품된 출하 건(return_status: FULL)은 409 에러 및 쓰기 0회
   - 타 지점 출하 건에 대해 권한 없는 사용자가 호출하면 403 에러 및 쓰기 0회
   - 창고 관리 권한(canManageWarehouse)이 없으면 403 에러 및 쓰기 0회

3. `src/services/sales/salesReturn.delivered.test.ts`
   - DELIVERED 출하 건의 반품 요청이 성공한다
   - READY 출하 건의 반품 요청은 409 NOT_RETURNABLE 오류가 발생하고 쓰기가 없다
   - status 필드 없이 status_history만 SHIPPED인 옛 출하 문서도 정상 반품 처리된다

## 3. verify 실행 결과 (끝 10줄)

```text
 RUN  v4.1.11 A:/안티그래비티/코빌원/MY-DB-lg34


 Test Files  31 passed (31)
      Tests  188 passed (188)
   Start at  23:47:40
   Duration  12.95s (transform 9.00s, setup 0ms, import 123.18s, tests 1.53s, environment 7ms)

[Line Guard] 200줄 초과 파일 개수: 28 (기준선: 28)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
```

## attempt 2

### 변경 사항
1. `src/lib/logistics/shipmentInstruct.ts`: whItemsRef 경로를 `Inventory_Lists`에서 `Lists/{warehouseId}/Items`로 정정 (executeShipment.ts:90과 동일)
2. `src/lib/logistics/shipmentInstruct.ts`: 창고 품목 조회 키를 요청 품목 `item_id`(없으면 `line.item_key`) 기준 doc → sku_code → item_name 순으로 정정
3. `src/app/api/logistics/shipments/instruct/route.test.ts`: 목 경로 `Lists` 반영 및 재고 충분(warnings 빈 배열) / Inventory_Lists 격리(경고 발생) 테스트 2건 추가

### verify 실행 결과 (끝 10줄)

```text
 RUN  v4.1.11 A:/안티그래비티/코빌원/MY-DB-lg34


 Test Files  31 passed (31)
      Tests  190 passed (190)
   Start at  00:03:35
   Duration  22.53s (transform 10.92s, setup 0ms, import 204.60s, tests 1.67s, environment 6ms)

[Line Guard] 200줄 초과 파일 개수: 28 (기준선: 28)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
```

