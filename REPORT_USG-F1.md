# REPORT_USG-F1

## 1. 수정한 파일 목록 (owns 대조)
- `src/services/usage/usageMonthly.ts` (187줄)
- `src/services/usage/usageMonthly.test.ts` (97줄)
- `src/services/usage/meteredUsage.test.ts` (181줄)
- `src/services/usage/usageMonthly.nested.test.ts` (160줄)
- `src/services/usage/testing/firestoreMergeSim.ts` (194줄)
- `REPORT_USG-F1.md`

## 2. 작업 결과 요약
- `usageMonthly.ts`: `buildMonthlyReserveUpdates`, `buildMonthlyRefundUpdates`, `writeUsageExtras` 세 빌더에서 점 키(`${feature}.*`)를 제거하고 `{[feature]: { ... }}` 중첩 객체를 반환하도록 수정.
- `firestoreMergeSim.ts`: 실제 Firestore SDK 동작(점 키 set merge는 최상위 필드 저장, update는 경로 분할, 중첩 객체 깊은 병합 및 FieldValue.increment 연산)을 모사하는 시뮬레이터 작성.
- `usageMonthly.nested.test.ts`: 시뮬레이터를 통한 6개 테스트 케이스(시뮬레이터 자체 검증, 2회 연속 예약 누적 및 0개 점 키 확인, 환불 중첩 차감, extras 중첩 추가, 동일 월 다중 기능 보존, included_at_month 최초 1회만 기록) 통과.
- `usageMonthly.test.ts` 및 `meteredUsage.test.ts`: 점 키 단언을 중첩 구조 단언으로 갱신(단언 개수 유지) 및 목 딥 머지 반영.

## 3. verify 실행 결과 (exit 0) 및 끝 10줄
```
 RUN  v4.1.11 A:/안티그래비티/코빌원/MY-DB-usg-f1

 Test Files  15 passed (15)
      Tests  100 passed (100)
   Start at  06:31:07
   Duration  997ms (transform 1.89s, setup 0ms, import 3.96s, tests 225ms, environment 3ms)

[Line Guard] 200줄 초과 파일 개수: 28 (기준선: 28)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
OK
```

## 4. 처리하지 못한 항목
- 없음

## 5. 범위 밖이라 안 고친 발견 사항
- 없음
