# REPORT_HI1: 보험 순수 로직(타입·이벤트·장부 계산·권한)

## 1. 작업 번호별 대비 표

| 번호 | 작업 항목 | 구현 파일 | 상태 |
|---|---|---|---|
| ① | types: InsuranceStatus, InsuranceEvent, InsurancePremiumLedgerRow 등 §2 데이터 모델 타입 정의 | `src/lib/hr/insurance/types.ts` | 완료 |
| ② | eventRules: `buildAcquireEvent`, `buildLoseEvent`, 날짜 형식 검사(`^\d{4}-\d{2}-\d{2}$` 및 실제 달력 유효성), 퇴사 익일 상실일 계산(`Date.UTC`), 제외 근무형태 필터 | `src/lib/hr/insurance/eventRules.logic.ts` | 완료 |
| ③ | premiumLedger: Payroll 문서 기반 LedgerRow 변환, 근로자분 유지, 사업주분 법정요율 미러 계산, 불일치 플래그(`WORKER_AMOUNT_DIFF`), 외주/알바 세목 제외 | `src/lib/hr/insurance/premiumLedger.logic.ts` | 완료 |
| ④ | access: `canWriteFiling`(`canWriteHrServer` 위임), `canViewPayrollDerived`(master, admin, 대표, `canViewAllPayroll`), `canViewHR` 단독 및 문자열 권한 차단 | `src/lib/hr/insurance/access.logic.ts` | 완료 |
| ⑤ | employerRates2026: 2026년도 사업주 법정 요율 상수 정의(`verified: false`, `version: '2026.1-draft'`) | `src/lib/hr/insurance/employerRates2026.ts` | 완료 |

## 2. 변형 입력 테스트 목록

- **날짜 유효성 및 전이 테스트 (`eventRules.logic.test.ts`)**:
  - `정상적인 날짜는 true를 반환한다` (정상 일자, 윤년 2024-02-29)
  - `변형 및 비정상 입력(2026-02-30, 2026-13-01, 빈 문자열, 20260101, 공백)은 false를 반환한다`
  - `월 말일 및 연말 날짜가 올바르게 다음 날로 전이된다` (1/31 -> 2/1, 12/31 -> 1/1)
  - `윤년 2/28은 2/29로, 평년 2/28은 3/1로 전이된다`
  - `유효하지 않은 날짜는 null을 반환한다`
  - `제외 근무형태(퇴직자, 프리랜서, 알바, undefined)는 null을 반환한다`
  - `유효하지 않은 입사일은 null을 반환한다`
  - `퇴사일 기준 익일(퇴사일+1)을 상실일로 계산하여 이벤트를 생성한다`
  - `윤년 2/28 퇴사 시 상실일이 2/29가 된다`
  - `명시적 eventDate가 제공되면 이를 검증 후 채택한다`
- **금액 및 장부 계산 변형 테스트 (`premiumLedger.logic.test.ts`)**:
  - `문자열 금액('1,000', ' 2,500,000 ')을 숫자로 정규화한다`
  - `음수, NaN, 빈 값, 소수 등 변형 입력을 안전하게 처리한다`
  - `2026년 기준 법정 사업주 부담금을 10원 미만 절사하여 산출한다`
  - `기준 보수월액이 0 이하이면 전부 0을 반환한다`
  - `is_external===true 이거나 알바/프리랜서 세목은 null을 반환한다`
  - `문서의 근로자분과 법정 재계산액 차이가 10원 초과 시 WORKER_AMOUNT_DIFF 플래그가 붙는다`
  - `문서의 근로자분과 법정 재계산액 차이가 10원 이내이면 플래그가 붙지 않는다`
- **권한 변형 테스트 (`access.logic.test.ts`)**:
  - `canViewHR 단독 사용자는 거부된다 (false)`
  - `문자열 'true'는 거부된다 (false)`
  - `canWriteHR 단독 사용자는 급여 열람에서 거부된다 (false)`
  - `null/undefined/빈 객체는 거부된다`

## 3. verify 실행 결과 (끝 10줄)

```
[i18n-checker] Other missing keys ratchet baseline (maxMissingI18nKeys): 129
[i18n-checker] Hardcoded Korean JSX ratchet baseline (maxHardcodedKoreanJsx): 697
[i18n-checker] Dynamic t(identifier) calls ratchet baseline (maxDynamicI18nCalls): 97
✅ [i18n-checker] 0 dot-notation translation keys missing.
✅ [i18n-checker] Other missing keys count (53) within ratchet limit (129).
✅ [i18n-checker] Dynamic t(identifier) calls count (97) within ratchet limit (97).
✅ [i18n-checker] Hardcoded Korean JSX count (661) within ratchet limit (697).
✅ [i18n-checker] All i18n checks passed cleanly!
[Line Guard] 200줄 초과 파일 개수: 28 (기준선: 28)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
```
