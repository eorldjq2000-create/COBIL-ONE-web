# REPORT_IV1.md

## 1. 계획 1~5 요구사항 대비 구현 표

| 번호 | 요구사항 | 구현 내용 | 결과 |
| :--- | :--- | :--- | :--- |
| 1 | 안전재고 계산 (0 유효 존중, 비숫자 fallback) | `isFiniteNonNegative(safety) ? safety : 10` 구현 (0 존중, undefined/NaN/'abc'/-1 → 10) | 통과 |
| 2 | `itemPatch.status` 정본 재사용 | `calculateItemStatus(newQty, safetyStock)` 호출 (`companyItems.ts` 정본 재사용, 복붙 금지 준수) | 통과 |
| 3 | 이동평균단가 갱신 | `!isOutbound && inbound && unitCost !== null && isFiniteNumber(unitCost)` 일 때만 `calculateInboundMovingAverage` 실행. `prevAvg` 비숫자 시 `unitCost`로 시작. 출고 및 단가 누락 시 키 자체 배제. | 통과 |
| 4 | 알람 경계 교차 1회 발송 | `prevQty > 0 && newQty <= 0` → 품절 알람, `newQty > 0 && prevQty >= safety && newQty < safety` → 부족 알람. 그 외 `{}` 빈 객체 반환. | 통과 |
| 5 | 불변성 및 undefined 배제 | `input` 객체 직접 수정 없음 (`Object.freeze` 테스트 검증). 반환 객체에 undefined 값 일체 없음. | 통과 |
| 추가 | 부족 재고 보고서 (`useShortsItems.ts`) | `:74` `|| 10` → `?? 10` (안전재고 0 존중), `:75` `safeQty <= 0 ? 100 : Math.min(...)` (0 나누기 방지) | 통과 |

## 2. 테스트 항목 (`src/lib/inventory/stockChange.test.ts`)

- `안전재고 10: prev 10 -> new 9 알람 발생`
- `prev 9 -> 8 알람 없음 (이미 부족 상태)`
- `prev 12 -> 0 품절 알람 (부족 아님)`
- `prev 0 -> -2 알람 없음 (이미 품절)`
- `증가 5 -> 20 알람 없음·상태 정상`
- `safety 0 존중`
- `safety undefined·NaN·abc·-1 -> 10 기본값 fallback`
- `입고 단가 null -> moving_average_cost 키 없음`
- `단가 0 -> 평균 반영 (무상 입고)`
- `prevAvg 없음 + 입고 -> 입고단가`
- `prev 음수에서 입고`
- `출고에 inbound 넣어도 평균 키 없음`
- `결과에 undefined 값 없음`
- `입력 객체 동일성·값 불변`

## 3. verify 실제 출력 (끝 10줄)

```
 RUN  v4.1.11 A:/안티그래비티/코빌원/MY-DB-iv1


 Test Files  11 passed (11)
      Tests  86 passed (86)
   Start at  22:56:59
   Duration  7.62s (transform 2.23s, setup 0ms, import 10.24s, tests 253ms, environment 4ms)

[Line Guard] 200줄 초과 파일 개수: 28 (기준선: 28)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
```
