# REPORT: T-5a1 무역서류 칸 수정 (PATCH fields) 구현 및 검증 보고서

## 1. 개요 및 분할 범위
- **배치**: T-5a1 (클로드 검수 결정에 따라 초안 끝 분할 경계의 칸 수정 PATCH fields + 공통 기반 구현)
- **범위**: 항목 1~8, 11, 14(fields route & route.test), 신규 공통 순수함수(pickLcInputs, lcCheckInput) 및 전용 테스트
- **확정 및 신용장 대조(confirm, lc-check route, isolation test)**: T-5a2 배치로 이관

## 2. 항목별 구현 내역
1. **`src/lib/trade/tradeDocModel.ts`**:
   - 새 오류 코드 10종 추가: `UNKNOWN_FIELD`, `VALUE_INVALID`, `INVALID_LC`, `PRESENTATION_DATE_INVALID`, `REV_CONFLICT`, `CONFIRM_BLOCKED`, `INPUT_CHANGED`, `NOT_CONFIRMED`, `LC_EXISTS`, `TRACKING_UNAVAILABLE`
   - `TradeDocError` 생성자 3번째 인자 `detail: Record<string, unknown> | null = null` 및 readonly 필드 추가
   - `lettersOfCreditCol(db, cc)` 헬퍼 함수 추가
2. **`src/app/api/trade/documents/_http.ts`**:
   - `tradeErrorResponse`: `err.detail`을 전개하여 응답 본문에 병합 (오류 `error`, `code`는 detail이 덮어쓰지 못하도록 보장)
   - `_http.t5.test.ts`: detail 병합 및 방어 동작 5개 테스트 작성
3. **`src/services/trade/testing/tradeTestDb.ts`**:
   - 엄격 직렬 트랜잭션 큐, 읽기 후 쓰기 엄격 순서 검증, delete/writes 추적, `beforeNextTx` 후크 지원
   - `tradeTestDb.test.ts`: 8개 트랜잭션 동시성 및 격리 테스트 작성
4. **`src/lib/trade/tradeReviewRules.ts`**:
   - `TRADE_CORE_FIELDS`, `TRADE_NAME_FIELDS` (설계 F3 및 10-10 결정 반영: PACKING은 gross_weight_kg만 핵심)
   - `isBulkEligible`, `isEmptyValue`, `humanEvidence`, `computeBlockers` 구현
   - `tradeReviewRules.test.ts`: 13개 테스트 작성
5. **`src/lib/trade/fieldsPatchInput.ts`**:
   - `parseFieldsPatch`, `parseFieldValue`, `cleanText` 구현
   - `rev`, `confirm_ok_bulk`, `changes` (최대 60개, edit/confirm/override 단일 액션 상호 배타)
   - `fieldsPatchInput.test.ts`: 14개 테스트 작성
6. **`src/lib/trade/applyFieldChanges.ts`**:
   - 3단계 적용 (1단계 edit -> 교차 검증 -> 2단계 confirm/override -> 3단계 bulk)
   - 사람이 고친 값 재검증 시 `evidence_text`를 값 자체로 설정하여 오탐 방지
   - 이력 200개 상한(오래된 것 drop), undefined 제거(null 처리)
   - `applyFieldChanges.test.ts`: 24개 테스트 작성
7. **`src/lib/trade/pickLcInputs.ts`**:
   - `pickDefaultInputs`, `resolveRefs`, `collectBlNumbers`, `docRefsOf` 순수 함수
   - `pickLcInputs.test.ts`: 16개 테스트 작성
8. **`src/lib/trade/lcCheckInput.ts`**:
   - `parseLcCheckInput` (미리보기 vs 저장 분기, 정규식, 날짜 실존 검증)
   - `lcCheckInput.test.ts`: 10개 테스트 작성
9. **`src/services/trade/tradeFieldsPatch.ts`**:
   - `loadVisibleDoc`, `canWriteType` 사전 검증, 트랜잭션 내 문서 재조회 및 낙관적 락(`rev`) 검증
   - `toDocView` 관문 경유, 창고 전용 사용자 `lc_id` 마스킹
   - `tradeFieldsPatch.test.ts`: 9개 테스트 작성
10. **`src/app/api/trade/documents/[id]/fields/route.ts`**:
    - `PATCH` 핸들러 구현 (최대 65536 바이트 json 본문)
    - `route.test.ts`: 7개 테스트 작성

## 3. 신규 오류 코드 (10종)
- `UNKNOWN_FIELD`: 400 '알 수 없는 칸입니다.'
- `VALUE_INVALID`: 400 '칸 값이 올바르지 않습니다.'
- `INVALID_LC`: 400 '신용장 입력값이 올바르지 않습니다.'
- `PRESENTATION_DATE_INVALID`: 400 '제시일 형식이 올바르지 않습니다.'
- `REV_CONFLICT`: 409 '다른 변경이 먼저 저장되었습니다. 새로 고친 뒤 다시 시도하세요.'
- `CONFIRM_BLOCKED`: 409 '확정할 수 없는 칸이 남아 있습니다.'
- `INPUT_CHANGED`: 409 '대조에 쓰인 서류가 바뀌었습니다. 다시 대조하세요.'
- `NOT_CONFIRMED`: 409 '확정된 서류만 조회할 수 있습니다.'
- `LC_EXISTS`: 409 '같은 번호의 신용장이 이미 있습니다.'
- `TRACKING_UNAVAILABLE`: 502 '화물 진행 조회를 지금 사용할 수 없습니다.'

## 4. 테스트 결과 요약
- **T-5a1 신규 작성 테스트 파일**: 9개 (106개 테스트 100% 통과)
- **무역 서류 전체 테스트**: 74개 테스트 파일, 511개 테스트 전체 통과
- **Line Guard**: 모든 신규 파일 200줄 이하 준수 (28개 기준선 통과)

## 5. verify 실행 결과 (끝 10줄)
```
 RUN  v4.1.11 A:/안티그래비티/코빌원/MY-DB-t-5a1


 Test Files  74 passed (74)
      Tests  511 passed (511)
   Start at  18:25:56
   Duration  6.87s (transform 7.75s, setup 0ms, import 58.83s, tests 2.16s, environment 14ms)

[Line Guard] 200줄 초과 파일 개수: 28 (기준선: 28)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
```
