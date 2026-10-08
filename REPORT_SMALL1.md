# REPORT_SMALL1

## 항목별 결과
1. **시리얼 개수 = 수량** (`src/app/api/warehouse/barcode/route.ts`): 완료
   - `add`: serialsToAdd 배열 수량 불일치 시 400 `SERIAL_COUNT_MISMATCH`, 중복 시 400 `SERIAL_DUPLICATE`, 쓰기 0.
   - `subtract`: selectedSerialsToSubtract 동일 규칙 검증.
   - 시리얼 미제공 기존 요청 동일 동작.
2. **같은 창고 SKU 중복 금지** (`src/app/api/inventory/items/route.ts`): 완료
   - sku_code 존재 시 쓰기 전 같은 창고(`listId`) 내 `where sku_code == trim(sku) limit 2` 조회.
   - 활성 품목(`is_deleted !== true`) 존재 시 409 `SKU_DUPLICATE`, 쓰기 0.
   - 삭제 품목만 존재 / 다른 창고 / 빈 SKU 허용.
3. **인사 대시보드 데모 혼합 제거** (`src/hooks/hr/buildHrDashboardResult.ts`): 완료
   - 실제 데이터 존재 시 실제 데이터만 반환, 비어 있을 때만 데모 데이터 노출 (`allStaff`, `payrolls`).
   - `loading` 처리 기존 유지.

## 수정한 파일 (owns 대조)
- src/app/api/warehouse/barcode/route.ts (197줄)
- src/app/api/warehouse/barcode/route.serialCount.test.ts (143줄)
- src/app/api/inventory/items/route.ts (190줄)
- src/app/api/inventory/items/route.skuUnique.test.ts (155줄)
- src/hooks/hr/buildHrDashboardResult.ts (89줄)
- src/hooks/hr/buildHrDashboardResult.demo.test.ts (66줄)
- REPORT_SMALL1.md

## verify 결과 (끝 10줄, exit code: 0)
```
[Error Leak Guard] 에러 원문 노출 매치 건수: 94 (기준선: 94)
[Error Leak Guard] PASS: 에러 원문 노출 래칫 기준선 검사를 통과했습니다.

 RUN  v4.1.11 A:/안티그래비티/코빌원/MY-DB-small1

 Test Files  60 passed (60)
      Tests  342 passed (342)
   Start at  05:20:03
   Duration  18.22s (transform 7.22s, setup 0ms, import 171.95s, tests 4.83s, environment 10ms)

[Line Guard] 200줄 초과 파일 개수: 28 (기준선: 28)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
```

## 처리하지 못한 항목
- 없음 (전 항목 완료)

## 범위 밖 발견 사항
- 없음
