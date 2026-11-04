# 법정 요율·세액표 상수 인벤토리 (ADM-F7a)

> C4 Level 3 (Component)
> 본 문서는 코빌원 급여 및 인사 시스템 전반에 분산된 법정 요율, 세액표, 공제 상수의 단일 인벤토리입니다.
> 기준: 2026-11-04 (계약 ADM-F7a)

---

## 1. 4대 사회보험 요율 및 기준소득 상·하한

| 항목 | 구분 | 적용 시작일 | 적용 종료일 | 요율 / 금액 | 정의 파일 | 사용 함수/모듈 |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **국민연금 (NPS)** | 근로자 부담률 | 0000-01-01 | 2025-12-31 | 4.5% (0.045) | `src/lib/payroll/statutoryRates.ts` | `getStatutoryRates`, `computeStatutoryInsurance` |
| | 근로자 부담률 | 2026-01-01 | 9999-12-31 | 4.75% (0.0475) | `src/lib/payroll/statutoryRates.ts` | `getStatutoryRates`, `computeStatutoryInsurance` |
| | 기준소득 하한액 | 0000-01-01 | 2025-06-30 | 390,000원 | `src/lib/payroll/statutoryRates.ts` | `getStatutoryRates`, `computeStatutoryInsurance` |
| | 기준소득 하한액 | 2025-07-01 | 2026-06-30 | 400,000원 | `src/lib/payroll/statutoryRates.ts` | `getStatutoryRates`, `computeStatutoryInsurance` |
| | 기준소득 하한액 | 2026-07-01 | 9999-12-31 | 410,000원 | `src/lib/payroll/statutoryRates.ts` | `getStatutoryRates`, `computeStatutoryInsurance` |
| | 기준소득 상한액 | 0000-01-01 | 2025-06-30 | 6,170,000원 | `src/lib/payroll/statutoryRates.ts` | `getStatutoryRates`, `computeStatutoryInsurance` |
| | 기준소득 상한액 | 2025-07-01 | 2026-06-30 | 6,370,000원 | `src/lib/payroll/statutoryRates.ts` | `getStatutoryRates`, `computeStatutoryInsurance` |
| | 기준소득 상한액 | 2026-07-01 | 9999-12-31 | 6,590,000원 | `src/lib/payroll/statutoryRates.ts` | `getStatutoryRates`, `computeStatutoryInsurance` |
| | 사업주 부담률 | 2026-01-01 | 9999-12-31 | 4.75% (0.0475) | `src/lib/hr/insurance/employerRates2026.ts` | `computeEmployerInsuranceShares` |
| **건강보험 (NHIS)** | 근로자 부담률 | 0000-01-01 | 2025-12-31 | 3.545% (0.03545) | `src/lib/payroll/statutoryRates.ts` | `getStatutoryRates`, `computeStatutoryInsurance` |
| | 근로자 부담률 | 2026-01-01 | 9999-12-31 | 3.595% (0.03595) | `src/lib/payroll/statutoryRates.ts` | `getStatutoryRates`, `computeStatutoryInsurance` |
| | 사업주 부담률 | 2026-01-01 | 9999-12-31 | 3.595% (0.03595) | `src/lib/hr/insurance/employerRates2026.ts` | `computeEmployerInsuranceShares` |
| **장기요양보험** | 건강보험료 대비 요율 | 0000-01-01 | 2025-12-31 | 12.95% (0.1295) | `src/lib/payroll/statutoryRates.ts` | `getStatutoryRates`, `computeStatutoryInsurance` |
| | 건강보험료 대비 요율 | 2026-01-01 | 9999-12-31 | 13.14% (0.1314) | `src/lib/payroll/statutoryRates.ts` | `getStatutoryRates`, `computeStatutoryInsurance` |
| | 사업주 부담률 | 2026-01-01 | 9999-12-31 | 13.14% (0.1314) | `src/lib/hr/insurance/employerRates2026.ts` | `computeEmployerInsuranceShares` |
| **고용보험 (EI)** | 근로자 실업급여 요율 | 0000-01-01 | 9999-12-31 | 0.9% (0.009) | `src/lib/payroll/statutoryRates.ts` | `getStatutoryRates`, `computeStatutoryInsurance` |
| | 사업주 실업급여 요율 | 2026-01-01 | 9999-12-31 | 0.9% (0.009) | `src/lib/hr/insurance/employerRates2026.ts` | `computeEmployerInsuranceShares` |
| | 사업주 고용안정·직능 | 0000-01-01 | 9999-12-31 | 0.25% (0.0025) | `src/lib/payroll/statutoryRates.ts` | `calculateDeductions`, `computeEmployerInsuranceShares` |
| | 사업주 총 요율 | 2026-01-01 | 9999-12-31 | 1.15% (0.0115) | `src/lib/hr/insurance/employerRates2026.ts` | `computeEmployerInsuranceShares` |
| **산재보험 (ICA)** | 사업장 업종별 요율 | - | - | 사업장 설정값 (기본 null) | `src/lib/hr/insurance/employerRates2026.ts` | `computeEmployerInsuranceShares` |

---

## 2. 근로소득 간이세액표 및 원천징수

| 항목 | 적용 시작일 | 값 / 내용 | 정의 파일 | 사용 함수/모듈 |
| :--- | :--- | :--- | :--- | :--- |
| **간이세액표 구간 데이터** | 2024-02-29 | 770천원 ~ 10,000천원 미만 648구간 (가족 1~11인) | `src/lib/payroll/incomeTaxTable.2024-02-29.json` | `calcMonthlyIncomeTax` |
| **10,000천원 행 기준세액** | 2024-02-29 | `[1507400, 1431570, ...]` | `src/lib/payroll/incomeTax.ts` (`BASE_10M_ROW`) | `calcMonthlyIncomeTax` |
| **10,000천원 초과 누진산식** | 2024-02-29 | 소득세법 시행령 별표2 본표 산식 (14M, 28M, 30M, 45M, 87M) | `src/lib/payroll/incomeTax.ts` | `calcMonthlyIncomeTax` |
| **8~20세 자녀공제 (구)** | 0000-01-01 | 1명 12,500원 / 2명 29,160원 / 추가 25,000원 | `src/lib/payroll/incomeTax.ts` | `calcMonthlyIncomeTax` |
| **8~20세 자녀공제 (신)** | 2026-03-01 | 1명 20,830원 / 2명 45,830원 / 추가 33,330원 | `src/lib/payroll/incomeTax.ts` | `calcMonthlyIncomeTax` |
| **개인지방소득세율** | 0000-01-01 | 소득세의 10% (0.1) | `src/lib/payroll/statutoryRates.ts` (`DEFAULT_LOCAL_TAX_RATE`) | `calcMonthlyIncomeTax`, `freelancerWithholding` |
| **식대 비과세 한도** | 2023-01-01 | 월 200,000원 | `src/lib/payroll/statutoryRates.ts` (`DEFAULT_MEAL_DEDUCTION_LIMIT`) | `computeTaxablePay`, `nonTaxable` |
| **3.3% 프리랜서 원천징수** | 0000-01-01 | 소득세 3% + 지방소득세 0.3% | `src/lib/payroll/statutoryRates.ts` (`DEFAULT_FREELANCER_TAX_RATE`) | `freelancerWithholding`, `serverDeductions` |

---

## 3. 연말정산 공제 및 세율 (소득세법)

| 항목 | 귀속 연도 | 값 / 내용 | 정의 파일 | 사용 함수/모듈 |
| :--- | :--- | :--- | :--- | :--- |
| **종합소득세 누진세율** | 2026 | 8개 구간: 14M 이하 6% ~ 10억 초과 45% | `src/lib/hr/yearEnd/taxTable2026.ts` | `computeSettlement` |
| **근로소득공제** | 2026 | 5개 구간: 5M 이하 70% ~ 1억 초과 2% (한도 2천만원) | `src/lib/hr/yearEnd/taxTable2026.ts` | `computeSettlement` |
| **기본공제 (인적공제)** | 2026 | 1인당 1,500,000원 | `src/lib/hr/yearEnd/taxTable2026.ts` | `computeSettlement` |
| **표준세액공제** | 2026 | 130,000원 | `src/lib/hr/yearEnd/taxTable2026.ts` | `computeSettlement` |
| **근로소득세액공제** | 2026 | 산출세액 130만원 이하 55%, 초과 30% (총급여별 한도 차등) | `src/lib/hr/yearEnd/taxTable2026.ts` | `computeSettlement` |
| **자녀세액공제** | 2026 | 1명 250,000원 / 2명 550,000원 / 추가 400,000원 | `src/lib/hr/yearEnd/taxTable2026.ts` | `computeSettlement` |
| **사회보험료 공제** | 2026 | 근로자 부담분 전액 공제 (`insuranceDeductionFull: true`) | `src/lib/hr/yearEnd/taxTable2026.ts` | `computeSettlement` |

---

## 4. 중복 요율 통합 현황 (ADM-F7a 조치)

1. **사업주 고용안정·직업능력개발 요율 (0.0025, 0.25%)**:
   - 기존: `insuranceCalculator.ts`에 `0.0025` 직접 하드코딩, `employerRates2026.ts`에 `0.25` 정의.
   - 조치: `src/lib/payroll/statutoryRates.ts`에 `DEFAULT_EMPLOYER_STABILIZATION_RATE = 0.0025` 정의 후 양쪽에서 import.
2. **지방소득세율 (0.1, 10%)**:
   - 기존: `incomeTax.ts`, `withholding.ts`, `taxTable2026.ts` 각각 `0.1` 하드코딩.
   - 조치: `src/lib/payroll/statutoryRates.ts`에 `DEFAULT_LOCAL_TAX_RATE = 0.1` 정의 후 공통 참조.
3. **식대 비과세 월 한도 (200,000원)**:
   - 기존: `incomeTax.ts` 내 복수 함수에 `200000` 반복.
   - 조치: `src/lib/payroll/statutoryRates.ts`에 `DEFAULT_MEAL_DEDUCTION_LIMIT = 200000` 정의 후 참조.
4. **프리랜서 소득세율 (0.03, 3%)**:
   - 기존: `withholding.ts`에 `0.03` 하드코딩.
   - 조치: `src/lib/payroll/statutoryRates.ts`에 `DEFAULT_FREELANCER_TAX_RATE = 0.03` 정의 후 참조.

---

## 5. 급여 계산 함수 기준일 인자 경로 점검 결과

- `calculateDeductions` (`src/lib/insuranceCalculator.ts`): `payDate?: Date | string` 지원 완료.
- `computeStatutoryInsurance` (`src/lib/payroll/insurancePremiums.ts`): `payDate?: Date | string | null` 지원 완료.
- `calcMonthlyIncomeTax` (`src/lib/payroll/incomeTax.ts`): `payDate?: Date | string` 지원 완료.
- `calculateExpectedDeductions` (`src/lib/payroll/serverDeductions.ts`): `input.month` -> `${rawMonth}-01` 전달 완료.
- `computeEmployerInsuranceShares` (`src/lib/hr/insurance/premiumLedger.logic.ts`): `payDate: string` 지원 완료.
- `buildPremiumLedgerRow` (`src/lib/hr/insurance/premiumLedger.logic.ts`): `doc.pay_date ?? '${doc.month}-01'` 전달 완료.
- `runYearEndSettlement` (`src/services/hr/yearEnd/yearEndRun.parts.ts`): `year: number` 기준 세액표 매핑 지원 완료.
