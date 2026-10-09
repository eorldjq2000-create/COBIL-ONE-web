# USG-0b 작업 완료 보고서

## 1. 수정 파일 목록 (owns 대조)
- [x] `src/lib/usage/usagePricingLimits.ts` (정본 표대로 5개 기능 included_per_month / coins_per_extra default 를 0 -> null 및 PricingFieldLimit 타입 number | null 대응)
- [x] `src/lib/usage/usagePricingLimits.test.ts` (스냅샷 및 기본값 단언 정본 값 갱신)
- [x] `src/services/usage/usagePricing.test.ts` (null 기본값 및 범위 밖 필드 fallback 시 COUNT_ONLY 동작 검증)
- [x] `scripts/harness/usage-limits-parity.mjs` (고객·관리자 앱 요금 한도 표 정규화 동기 검사 및 자체 시험 3종 구현)
- [x] `scripts/harness.mjs` (게이트 목록에 usage-limits-parity 추가)
- [x] `REPORT_USG-0b.md` (작업 보고서)

## 2. 게이트 자체 시험 출력 (`node scripts/harness/usage-limits-parity.mjs --self-test`)
```
[Usage Limits Parity Self-Test] 자체 시험 시작...
  [PASS] 시험 1: 동일한 표 비교 -> PASS
  [PASS] 시험 2: 값 하나 다름 -> FAIL 감지 성공 ([waybill_issue.inc] 규격 불일치: MY-DB=[0,10,null], COBIL-admin=[0,10,5])
  [PASS] 시험 3: 형제 파일 없음 -> FAIL 확인 (상대 파일 부재: src/missing-target.ts)
[Usage Limits Parity Self-Test] 3/3 전체 자체 시험 통과
```

## 3. verify 실제 출력 (끝 10줄) 및 exit code
Exit Code: 0
```
 RUN  v4.1.11 A:/안티그래비티/코빌원/MY-DB-usg-0b


 Test Files  6 passed (6)
      Tests  36 passed (36)
   Start at  03:38:51
   Duration  680ms (transform 288ms, setup 0ms, import 1.14s, tests 45ms, environment 1ms)

[Line Guard] 200줄 초과 파일 개수: 28 (기준선: 28)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
```

## 4. 못 한 항목
- 없음 (모든 요구사항 완료)

## 5. 범위 밖이라 안 고친 발견 사항
- 없음 (owns 파일만 수정 완료)
