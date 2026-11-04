# ADM-F7a 이행 보고서

## 1. 개요
- 계약: `ADM-F7a — 법정 요율 상수 조사·중복 통합(동작 동일)`
- 일시: 2026-11-04
- 상태: 완료 (PASS)

---

## 2. 수정 및 생성 파일 목록 (owns 대조)
- `docs/design/admin/statutory-rates/INVENTORY.md` (신규 생성: 법정 요율·세액표·공제 상수 전수 목록화)
- `src/lib/payroll/statutoryRates.ts` (수정: 중복 분산 상수 `DEFAULT_EMPLOYER_STABILIZATION_RATE`, `DEFAULT_LOCAL_TAX_RATE`, `DEFAULT_FREELANCER_TAX_RATE`, `DEFAULT_MEAL_DEDUCTION_LIMIT` 단일 정의)
- `src/lib/payroll/statutoryRates.test.ts` (수정: 신규 정의 상수 정합성 회귀 테스트 추가)
- `src/lib/insuranceCalculator.ts` (수정: 하드코딩 0.0025를 `DEFAULT_EMPLOYER_STABILIZATION_RATE`로 교체)
- `src/lib/payroll/withholding.ts` (수정: 하드코딩 0.03, 0.1을 단일 상수로 교체)
- `src/lib/payroll/incomeTax.ts` (수정: 식대 비과세 한도 200,000원 및 지방세율 0.1을 단일 상수로 교체)
- `src/lib/hr/insurance/employerRates2026.ts` (수정: 고용안정 요율을 `DEFAULT_EMPLOYER_STABILIZATION_RATE`로부터 참조)
- `REPORT_ADM-F7a.md` (본 보고서)

> 모든 수정/생성 파일은 `owns` 범위 내에 존재하며, 199줄 이하 제한을 100% 준수합니다.

---

## 3. verify 검증 결과

### 1) TypeScript 컴파일 검증
```text
$env:NODE_OPTIONS="--max-old-space-size=8192"; npx tsc --noEmit -p .
Exit code: 0 (No type errors)
```

### 2) Vitest 단위 및 통합 회귀 테스트 (72 files, 490 tests passed)
```text
 RUN  v4.1.12 C:/tmp/mydb-cloud

 Test Files  72 passed (72)
      Tests  490 passed (490)
   Duration  4.35s
Exit code: 0
```

### 3) Line Guard 검증
```text
node scripts/harness/line-guard.mjs
[Line Guard] 200줄 초과 파일 개수: 0 (기준선: 0)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
Exit code: 0
```

---

## 4. 계산 정밀도 및 드리프트 0원 검증 (Zero Calculation Drift)
- `calculateDeductions` 테스트 통과: 2026/2025 전 기간 1원 단위 일치
- `computeStatutoryInsurance` 테스트 통과: 국민연금 상하한 및 절사 100% 일치
- `calcMonthlyIncomeTax` 테스트 통과: 간이세액표 10개 핵심 케이스 및 JSON 10개 행 100% 일치
- 기존 테스트 개수 489개 -> 490개 (+1 상수 검증 테스트), 실패 0건

---

## 5. 급여 계산 함수 기준일 인자 경로 점검
- `calculateDeductions`: `payDate` 지원 확인
- `computeStatutoryInsurance`: `payDate` 지원 확인
- `calcMonthlyIncomeTax`: `payDate` 지원 확인
- `calculateExpectedDeductions`: `month` -> `payDate` 전달 확인
- `computeEmployerInsuranceShares`: `payDate` 지원 확인

---

## 6. 못 한 항목 및 미비 사항
- 없음 (100% 완료)

---

## 7. 규칙/인덱스 변경 목록
- 없음 (기존 firestore.rules 및 firestore.indexes.json 수정 불필요)
