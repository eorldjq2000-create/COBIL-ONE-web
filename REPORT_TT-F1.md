# TT-F1 작업 보고서 — 세금계산서 발행 확인 증거 요구·무역 숫자 근거 값 비교

## 1. 수행 내역

### 1) `src/lib/finance/taxInvoice/providerState.ts`
- `ProviderStateInput` 인터페이스에 `found?: boolean` 필드 추가.
- `applyProviderState`에서 `issue_state`를 `ISSUED`로 승격하는 전이 조건을 명시적 증거가 있을 때로 제한:
  - `found === true`
  - `notFound === false` (기존 검수 호환)
  - `ntsConfirmNum`이 비어있지 않은 문자열
  - `ntsStatus === 'SENT' | 'SUCCESS'`
- 빈 객체 `{}` 또는 `elapsedMinutes`만 전달된 경우 `issue_state` 상태 불변 유지.
- `found === true && notFound === true` 모순 입력 발생 시 상태 변화 0 및 `flags.ignored = true` 처리.

### 2) `src/lib/trade/validateTradeFields.ts`
- `checkEvidence` 함수에서 대상 값이 숫자(`/^-?[\d,]*\.?\d+$/`)인 경우:
  - 근거 문장에서 `/-?\d[\d,]*(?:\.\d+)?/g` 정규식으로 숫자 토큰 전체 추출.
  - 쉼표(,) 제거 후 `Number`로 변환하여 값의 수치와 동일한 토큰이 하나라도 존재하는지 비교.
  - '1' ↔ '1,200 CTNS', '5' ↔ '0.5 CTNS', '12' ↔ '1 2 CTNS' 등 부분 일치 오탐 차단.
- 숫자가 아닌 값은 기존 2차 단어 경계(`prefix`, `suffix`) 규칙 유지(회귀 방지).

### 3) 신규 단위 시험 추가
- `src/lib/finance/taxInvoice/providerState.f1.test.ts`: 5건 단위 시험 전체 통과.
- `src/lib/trade/evidenceMatch.f1.test.ts`: 7건 단위 시험 전체 통과.
- 기존 시험(`providerState.test.ts`, `review2.test.ts`, `validateTradeFields.test.ts`) 무수정 100% 통과.

## 2. 파일 라인 수 준수
- `src/lib/finance/taxInvoice/providerState.ts`: 153줄 (<= 200줄 준수)
- `src/lib/trade/validateTradeFields.ts`: 199줄 (<= 200줄 준수)

## 3. verify 실행 결과 (끝 10줄)

```
 Test Files  19 passed (19)
      Tests  148 passed (148)
   Start at  08:32:00
   Duration  1.05s (transform 1.67s, setup 0ms, import 2.91s, tests 171ms, environment 4ms)

[Line Guard] 200줄 초과 파일 개수: 28 (기준선: 28)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
```
