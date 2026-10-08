# REPORT_YE1 — 2026 귀속 세액표 상수 + 결정세액 계산(순수)

## 1. 작업 번호별 대비 표

| 작업 번호 | 요구사항 명세 | 구현 내용 | 결과 |
|---|---|---|---|
| ① | `taxTable2026.ts`: version·verified:false·sourceNote·brackets(8구간)·earnedIncomeDeduction·personalDeductionPerHead(150만)·standardTaxCredit(13만)·earnedIncomeCredit·childCredit(8~20세 1명 25만·2명 55만·3명째부터 +40만)·localTaxRate(0.1)·사회보험 전액공제·세무사 확인 주석 | `src/lib/hr/yearEnd/taxTable2026.ts` 및 `types.ts`에 소득세법 조문 기반 2026 귀속 기준 상수 선언 및 세무사 확인 주석(`// 세무사 확인`) 기재 완료 | 완료 (PASS) |
| ② | `computeSettlement(annual, inputs, table)` 순수 함수: 원 단위 절사(10원 미만 절사) 함수 상단 주석 명시, earnedIncomeDeduction, personalDeduction, insuranceDeduction, taxBase, calculatedTax, taxCredits, determinedTax, determinedLocalTax, paidTax, settlement(결정−기납부, 양수 추가징수·음수 환급), warnings[] 반환 | `src/lib/hr/yearEnd/computeSettlement.logic.ts`에 국세기본법 제86조/소득세법 제136조 10원 미만 절사 주석 및 계산 로직 구현 완료 (197줄, 200줄 이하 준수) | 완료 (PASS) |
| ③ | 표를 인자로 받고 전역 상태 없음 | `TAX_TABLE_2026`을 import하지 않고 `table: TaxTable` 인자로만 상수를 참조하도록 순수 함수 설계 (모의 변조 표 동작 검증) | 완료 (PASS) |

## 2. 변형 입력 테스트 목록

- 기본 급여 구간 및 과세표준 테스트 (`src/lib/hr/yearEnd/computeSettlement.test.ts`):
  1. `총급여 0원인 경우 세액공제와 결정세액이 0원이다` (총급여 0)
  2. `총급여 500만 경계에서 근로소득공제 70%가 적용된다` (500만 경계)
  3. `총급여 1,500만 구간에서 올바른 공제 및 세액이 산출된다` (1,500만)
  4. `총급여 4,500만 구간에서 15% 누진세율이 적용된다` (4,500만)
  5. `총급여 1억 구간에서 올바른 근로소득공제 및 산출세액이 산출된다` (1억)
  6. `총급여 한도 초과 시 근로소득공제 2,000만원 한도로 제한된다` (한도 초과 2천만원 캡)
  7. `과세표준 구간 경계 1400만원 ±1원 및 10원 미만 절사가 적용된다` (과세표준 구간 경계 ±1원 및 10원 미만 절사)
  8. `과세표준이 음수인 경우 0으로 보정된다` (과세표준 음수→0)
  9. `공제액이 총급여를 초과하면 과세표준이 0원이 되고 경고가 발생한다` (공제가 총급여 초과)
  10. `기납부세액이 결정세액보다 크면 음수 환급으로 계산된다` (기납부 > 결정 음수 환급)

- 엣지 케이스 및 부양가족/자녀공제/표변조 테스트 (`src/lib/hr/yearEnd/computeSettlement.edge.test.ts`):
  11. `dependents_count 변형 입력(0, 1, 99, 소수, 음수)을 올바르게 처리한다` (dependents_count 0·1·99·소수·음수)
  12. `children_8_20 변형 입력(0, 1, 2, 3, 10)에 따라 자녀세액공제가 차등 적용된다` (children 0·1·2·3·10)
  13. `표 구간을 변조한 테스트용 표로 같은 입력의 결과가 바뀐다 (상수 하드코딩 방지)` (표 변조 테스트)
  14. `verified:false 면 결과 객체에 verified:false 및 경고 문구가 전달된다` (verified:false 플래그 전달)

## 3. verify 실행 결과 끝 10줄

```text
[i18n-checker] Other missing keys count (53) within ratchet limit (129).
[i18n-checker] Dynamic t(identifier) calls count (97) within ratchet limit (97).
[i18n-checker] Hardcoded Korean JSX count (661) within ratchet limit (697).
⚠️ [i18n-checker] WARN: Detected 5 candidate files defining constant objects with Korean values:
  - src/components/common/BusinessCheckInput.tsx
  - src/components/common/MesWeatherWidget.tsx
  - src/components/common/OcrDocumentScannerModal.tsx
  - src/components/finance/CreditRiskAlarmBanner.tsx
  - src/components/PolicyModal.tsx
✅ [i18n-checker] All i18n checks passed cleanly!
[Line Guard] 200줄 초과 파일 개수: 28 (기준선: 28)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
```

## attempt 2 — 지방소득세 기납부·차감징수 추가 (코덱스 교차 검수 정정)

### 1. 변경 내역
- `src/lib/hr/yearEnd/types.ts`: `YearEndSettlementResult`에 `localTaxPaid: number`, `localSettlement: number` 추가 (기존 필드 보존).
- `src/lib/hr/yearEnd/computeSettlement.parts.ts`: 200줄 제한 준수를 위해 순수 헬퍼 함수(`truncate10`, `calcEarnedIncomeDeduction`, `calcEarnedIncomeCredit`)를 분리 생성 (58줄).
- `src/lib/hr/yearEnd/computeSettlement.logic.ts`: 지방소득세 기납부액(`localTaxPaid`) 유한수 입력 처리(음수 시 0 보정 + 경고) 및 미입력 시 소득세 기납부의 10% 추정(`truncate10(paidTax * table.localTaxRate)`) + 안내 경고 추가, 차감징수 지방소득세(`localSettlement = determinedLocalTax - localTaxPaid`) 계산 로직 반영 (162줄).
- `src/lib/hr/yearEnd/computeSettlement.local.test.ts`: 입력값 반영, 미입력 10% 추정 + 경고, 음수 입력 0 + 경고, 환급(음수 localSettlement), 결정세액 0일 때 determinedLocalTax 0, 1차 계산 필드 정합성 등 6개 단위 테스트 작성 및 통과 (75줄).

### 2. verify 실행 결과 끝 10줄

```text
 RUN  v4.1.11 A:/안티그래비티/코빌원/MY-DB-p4ye1


 Test Files  3 passed (3)
      Tests  20 passed (20)
   Start at  21:00:21
   Duration  286ms (transform 118ms, setup 0ms, import 185ms, tests 14ms, environment 0ms)

[Line Guard] 200줄 초과 파일 개수: 28 (기준선: 28)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
```
