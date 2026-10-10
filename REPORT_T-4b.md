# REPORT T-4b — 무역서류 추출 + 요금 + 재시도

## 1. 수정 및 생성 파일 목록 (owns 대조)
- [x] src/services/trade/tradeFieldStore.ts
- [x] src/services/trade/tradeFieldStore.test.ts
- [x] src/services/trade/tradeEngines.ts
- [x] src/services/trade/tradeExtract.ts
- [x] src/services/trade/tradeExtractFinish.ts
- [x] src/services/trade/tradeExtract.test.ts
- [x] src/services/trade/tradeExtract.charge.test.ts
- [x] src/services/trade/tradeAdvance.ts
- [x] src/services/trade/tradeAdvance.test.ts
- [x] src/app/api/trade/documents/[id]/extract/route.ts
- [x] src/app/api/trade/documents/[id]/extract/route.test.ts
- [x] src/app/api/trade/documents/[id]/advance/route.ts
- [x] src/app/api/trade/documents/[id]/advance/route.test.ts
- [x] REPORT_T-4b.md

## 2. 항목별 구현 결과
1. `src/services/trade/tradeFieldStore.ts`: `StoredField` 인터페이스, `buildStoredFields` (검증 키 기준 전수 순회, 모델 임의 status/source 무시), `summarizeFields`, `pickRetryTargets` (LOW_FIELD_TRUST 제외 및 오름차순 정렬), `toCandidateStrings` (JSON 직렬화) 구현 완료.
2. `src/services/trade/tradeEngines.ts`: Gemini extractor 및 Upstage retryer 팩토리 `createDefaultTradeEngines` 구현 완료.
3. `src/services/trade/tradeExtractFinish.ts`: `finishExtracted` (상태/리스 검증, EXTRACTED/RETRYING 반영, rev 증가) 및 `finishFailed` (환불 원장 생성, 무료체험 차감 롤백, usageExtras 페이지 차감 롤백, 새 charge_key 발급) 트랜잭션 2종 구현 완료.
4. `src/services/trade/tradeExtract.ts`: `extractDocument` (권한/개방/지점범위 사전검사 -> 속도제한 -> 트랜잭션 1 차감/리스 -> 트랜잭션 밖 R2 sha256 불변키 검증, AUTO 판별, Gemini 추출, 검증 -> 트랜잭션 2 결과/환불) 및 `assertExtractable` 구현 완료.
5. `src/services/trade/tradeAdvance.ts`: `advanceDocument` (EXTRACTED 멱등 반환, RETRYING 리스 트랜잭션, Upstage 불량 칸 재시도, 값 비교/후보 저장, 완료 트랜잭션 및 usageExtras retried_docs 기록, Clause 86 미확인 시 호출 0) 구현 완료.
6. `src/app/api/trade/documents/[id]/extract/route.ts`: maxDuration 60, authorizeTrade, R2 미설정 시 차감 전 503, extractDocument 연동 완료.
7. `src/app/api/trade/documents/[id]/advance/route.ts`: maxDuration 60, authorizeTrade, advanceDocument 연동 완료.

## 3. 시험 개수
- 전체 테스트 파일: 36개 통과 (0 실패)
- 전체 테스트 케이스: 280개 통과 (0 실패)
  - `tradeFieldStore.test.ts`: 6 passed
  - `tradeExtract.test.ts`: 11 passed
  - `tradeExtract.charge.test.ts`: 11 passed
  - `tradeAdvance.test.ts`: 11 passed
  - `extract/route.test.ts`: 4 passed
  - `advance/route.test.ts`: 4 passed

## 4. verify 실행 결과 (exit code: 0) 및 끝 10줄
```
 RUN  v4.1.11 A:/안티그래비티/코빌원/MY-DB-t-4b


 Test Files  36 passed (36)
      Tests  280 passed (280)
   Start at  15:27:08
   Duration  2.25s (transform 3.70s, setup 0ms, import 11.45s, tests 1.18s, environment 10ms)

[Line Guard] 200줄 초과 파일 개수: 28 (기준선: 28)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
```

## 5. 미처리 항목 및 특이사항
- 처리하지 못한 항목: 없음
- 범위 밖이라 안 고친 발견 사항: 없음
