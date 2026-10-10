# REPORT — L4a 판매 출하 LOT 차감 (attempt 2)

## 1. 이행 결과 요약
- **A. 같은 품목 여러 줄 분배**: `src/lib/inventory/lots/lotShipmentSplit.ts`의 `splitLotPlanForUpdates` 순수 함수를 구현하여, 동일 창고 품목으로 풀리는 여러 수주 줄에 합산 LOT 계획을 순차 분배. 이중 적용으로 인한 과차감(10-8=2), 미지정 누락, 잔량 5 정당 요청 LOT_SHORT 거부 결함 완전 해소.
- **B. lot_override 실제 적용 조건 한정**: `lotShipment`에서 실제 만료된 LOT가 선택되고 관리자/대표 권한 및 정규화된 사유가 유효할 때만 `appliedOverride`를 생성. 비LOT 출하, 직원 권한, 미만료 LOT 출하 시 `lot_override` 쓰기 0 보장 (L4-z 바이트 동일 규격 준수).
- **C. 라우트 정규화 선행**: `src/app/api/logistics/shipments/route.ts`에서 본문 수신 즉시 `normalizeLotLines`를 선행 호출하여 비문자열 override 사유(null/123/false 등) 및 잘못된 ack("yes")를 즉시 400으로 차단. 미사용 import 정리.
- **D. 코드 압축 완전 복원 & 200줄 엄수**: `ExecuteShipmentOptions` 및 `ExecuteShipmentResult`를 `src/lib/logistics/executeShipmentOptions.ts`로 분리하여 `executeShipment.ts`의 기존 줄바꿈을 완벽 복원. `applyStockChange.ts` 역시 시그니처 줄바꿈을 복원하고 +4줄 이내(195줄)로 준수.
- **E. nowMs 시각 통일**: `parts.ts`에서 `applyStockChangeInTx`로 executeShipment 시점의 `nowMs`를 전달하여 이동 기록(`at`, `kst_date`, `shipped_date`)과 통계 월이 동일 시각을 사용하도록 보장.
- **F. 엄격 목 테스트 5건 전체 통과**: `src/lib/logistics/executeShipment.lot2.test.ts` (194줄) 신규 작성. 5건의 테스트(①&② 복수줄 분배 및 잔량 5 검증, ③ splitLotPlanForUpdates 표 4케이스 검증, ④⑤⑥ lot_override 조건별 쓰기 검증, ⑦ 라우트 400 유효성 검증, ⑧ nowMs 시각 일치 검증) 통과.

## 2. 파일별 줄 수 전후 비교 (전체 200줄 이하)
| 파일 경로 | 수정 전 줄 수 | 수정 후 줄 수 | 비고 |
| :--- | :--- | :--- | :--- |
| `src/lib/inventory/lots/lotShipmentSplit.ts` | 신규 (0) | 55줄 | 신규 순수 함수 |
| `src/lib/logistics/executeShipmentOptions.ts` | 신규 (0) | 40줄 | 타입 분리 (압축 복원용) |
| `src/lib/inventory/applyStockChange.ts` | 191줄 | 195줄 | +4줄 이내 엄수 |
| `src/lib/inventory/lots/lotShipment.ts` | 194줄 | 194줄 | perLineLots & override |
| `src/lib/inventory/lots/lotShipmentWrite.ts` | 45줄 | 52줄 | lotMovementData 분리 |
| `src/lib/logistics/executeShipment.parts.ts` | 195줄 | 195줄 | splitLotPlan 분배 & nowMs |
| `src/lib/logistics/executeShipment.ts` | 169줄 | 169줄 | 줄별 lots & appliedOverride |
| `src/app/api/logistics/shipments/route.ts` | 163줄 | 162줄 | normalizeLotLines 선행 |
| `src/lib/logistics/executeShipment.lot2.test.ts` | 신규 (0) | 194줄 | 엄격 목 attempt 2 검증 |

## 3. verify 실행 결과 (Exit Code: 0)
명령: `node scripts/harness/error-leak-guard.mjs && node scripts/harness/kst-guard.mjs && npx tsc --noEmit -p . && npx eslint --max-warnings 0 src/lib/inventory src/lib/logistics src/app/api/logistics/shipments && npx vitest run src/lib/inventory src/lib/logistics src/app/api/logistics src/app/api/inventory src/app/api/warehouse src/app/api/production src/services/inventory src/services/scm && node scripts/harness/line-guard.mjs && test "$(git diff --stat HEAD -- src/lib/logistics/executeShipment.golden.test.ts src/lib/logistics/executeShipment.lotzero.test.ts src/lib/inventory/applyStockChange.callers.test.ts | wc -l)" = 0 && test "$(git diff -U0 HEAD -- '*.test.ts' | grep -cE '^-.*expect\(')" = 0`

실제 실행 끝 10줄:
```text
 RUN  v4.1.11 A:/안티그래비티/코빌원/MY-DB-l4a


 Test Files  270 passed (270)
      Tests  1639 passed (1639)
   Start at  10:22:02
   Duration  24.19s (transform 14.16s, setup 0ms, import 209.55s, tests 16.55s, environment 53ms)

[Line Guard] 200줄 초과 파일 개수: 28 (기준선: 28)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
```

- 골든/lotzero/callers 테스트 diff: 0건 (무수정)
- expect() 삭제: 0건
- owns 밖 수정: 0건
- BOM: 전 파일 없음
