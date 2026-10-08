# REPORT_STKFIX1

## 1. 작업 개요
- **목적**: 생산 완료(`executeProductionComplete.ts`) 및 자재 반납(`return/route.ts`) 처리 시 동일 품목이 복수 행으로 요청될 때 발생하는 재고 차감/증가 유실, 한도 검사 우회, 중복 문서 생성 결함 해결 및 반납 전표 일자 KST 정규화.
- **리스크**: High (재고 정합성 및 Firestore 트랜잭션 수불 무결성).

## 2. 변경 파일 및 세부 내역 (owns 검증)
모든 변경 파일은 `owns` 목록 내에서만 수술적으로 진행되었으며, 전 파일 200줄 이하 원칙을 엄격 준수했습니다.

1. `src/app/api/production/complete/aggregateMaterials.ts` (86줄, 신규)
   - `aggregateMaterials`: 투입 자재 목록 매칭 결과를 품목 ID별로 집계하여 첫 등장 순서를 보존한 채 총 감량(`totalDecrease`) 산출.
   - `validateAggregatedMaterials`: 품목별 합계 수량을 기준으로 `assertAvailable`(보류 재고 제외 가용량) 및 재고 부족 여부를 원자적으로 검사.
   - `processMaterials`: 투입 자재 유효성 검사, 재고 매칭, 집계 및 가용량 검사를 순차적으로 위임 수행.

2. `src/app/api/production/complete/executeProductionComplete.ts` (185줄, 수정)
   - 투입 자재 행 매칭 및 집계를 `processMaterials`로 위임하여 185줄로 경량화.
   - 완제품 품목 ID가 자재 품목 ID와 동일할 경우 `VALIDATION_ERROR: 완제품과 자재가 같은 품목입니다.` 예외를 쓰기 전에 선제 검사.
   - 쓰기 루프: 품목당 `transaction.update` 1회(합계 수량 차감 및 `stockChangeFor` 적용), `Inventory_Transactions`는 원래 줄마다 1건씩 생성하되 `txPatch`(알람)는 품목의 마지막 IT에만 부착.

3. `src/app/api/production/complete/duplicateRows.test.ts` (123줄, 신규)
   - 6대 핵심 시나리오 엄격 검증 (단일 품목 2줄 차감 합산 및 IT 2건, 합계 재고 부족 시 쓰기 0, 보류 재고 합계 기준 검증, 서로 다른 자재 1줄씩 기존 동작 동일성, 완제품=자재 에러 검증, 알람 마지막 IT 부착 검증).

4. `src/app/api/production/return/aggregateReturns.ts` (157줄, 신규)
   - `validateReturnLimits`: 요청 항목을 자재명별로 선행 합산한 뒤 기존 반납 누계와 합산하여 소요량 초과를 엄격 차단.
   - `aggregateReturns`: 매칭 품목(기존 문서)은 `invDoc.id` 기준 집계, 미매칭 품목은 `name` 기준 집계하여 첫 등장 순서 유지.
   - `executeReturnWrites`: 매칭 품목은 1회 update, 미매칭 품목은 신규 문서 1회 set(동일 item_id 공유), 원래 요청 줄마다 IT 생성.

5. `src/app/api/production/return/route.ts` (137줄, 수정)
   - 반납 일자 `dateStr`를 `toKstDateString()`으로 변경하여 KST(UTC+9) 날짜 정규화.
   - `nowIso` 쓰임새 확인: `orderData.returned_materials`의 감사 로그용 `returned_at` 타임스탬프 필드이며 UI에서 날짜로 서식화되어 표출되지 않는 기계용 ISO-8601 타임스탬프이므로 `new Date().toISOString()` 규격을 유지.
   - 한도 검사 및 쓰기 로직을 위임하여 137줄로 슬림화.

6. `src/app/api/production/return/duplicateRows.test.ts` (141줄, 신규)
   - 4대 시나리오 검증 (동일 이름 복수 행 소요량 초과 차단, 매칭 품목 1회 update 및 IT 2건, 미매칭 품목 1회 set 및 동일 item_id IT 2건, IT date KST 타임존 가짜시계 검증).

## 3. verify 검증 결과
실행 명령:
`node scripts/harness/kst-guard.mjs && node scripts/harness/error-leak-guard.mjs && npx tsc --noEmit -p . && npx eslint --max-warnings 0 src/app/api/production/complete/executeProductionComplete.ts src/app/api/production/complete/aggregateMaterials.ts src/app/api/production/complete/duplicateRows.test.ts src/app/api/production/return/route.ts src/app/api/production/return/aggregateReturns.ts src/app/api/production/return/duplicateRows.test.ts && npx vitest run src/app/api/production src/lib/inventory && node scripts/harness/line-guard.mjs`

종료 코드: exit 0

실행 출력 (끝 10줄):
```
 RUN  v4.1.11 A:/안티그래비티/코빌원/MY-DB-stkfix1


 Test Files  47 passed (47)
      Tests  254 passed (254)
   Start at  02:27:25
   Duration  14.85s (transform 5.94s, setup 0ms, import 148.74s, tests 2.48s, environment 8ms)

[Line Guard] 200줄 초과 파일 개수: 28 (기준선: 28)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
```

## 4. 미수행 및 범위 밖 항목
- 없음 (모든 PLAN 요구사항 100% 충족, owns 밖 파일 무수정 보존).
