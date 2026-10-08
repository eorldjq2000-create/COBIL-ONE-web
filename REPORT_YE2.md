# REPORT_YE2

## 1. 수정한 파일 목록 (owns 대조)

| 파일 경로 | 구분 | 라인 수 (200줄 래칫) | 상태 |
|---|---|---|---|
| `src/lib/hr/yearEnd/aggregate.logic.ts` | owns (신규 구현) | 184줄 | 완료 |
| `src/lib/hr/yearEnd/deductionInput.logic.ts` | owns (신규 구현) | 106줄 | 완료 |
| `src/lib/hr/yearEnd/journalCrosscheck.logic.ts` | owns (신규 구현) | 129줄 | 완료 |
| `src/lib/hr/yearEnd/aggregate.test.ts` | 새 테스트 | 144줄 | 완료 |
| `src/lib/hr/yearEnd/deductionInput.test.ts` | 새 테스트 | 103줄 | 완료 |
| `src/lib/hr/yearEnd/journalCrosscheck.test.ts` | 새 테스트 | 86줄 | 완료 |
| `REPORT_YE2.md` | owns (결과 보고서) | - | 완료 |

*owns 밖 파일 수정: 없음 (0건)*

---

## 2. 작업 번호별 대비 표

| 작업 번호 | 계약 요구사항 | 구현 세부내용 | 판정 |
|---|---|---|---|
| **① aggregate** | `aggregate(payrolls, year)`: month `^{year}-(0[1-9]\|1[0-2])$` 만, is_external 및 알바 tax_type 제외(T8), employee_uid 기준, 최신 문서만 + 'DUPLICATE_MONTH' warning, 월 마감 여부 전달(미마감 시 'MONTH_NOT_CLOSED' 및 allMonthsClosed: false), 비과세 `nonTaxable()`, 과세 `computeTaxablePay()`, 정수화 `Math.floor` | `aggregate.logic.ts` 에 순수 함수로 구현. 대상 연도 월 필터, T8 제외(FREELANCER_3_3, FOUR_INSURANCES, NONE, 없음 등), 타임스탬프 기반 최신 문서 선정 및 중복 경고, 안전한 금액 파싱 및 절사 완료 | **PASS** |
| **② deductionInput** | `deductionInput`: dependents_count(1~20 정수, 본인 포함), children_8_20(0~dependents_count−1), 알 수 없는 키 거부, 문자열 숫자 거부, resident_id/rrn 거부 | `deductionInput.logic.ts` 에 순수 검증 로직 구현. 비허용 키 거부, 문자열 숫자 거부, children > dependents - 1 검증, PII 키 유출 없이 거부 | **PASS** |
| **③ journalCrosscheck** | `journalCrosscheck`: 연간 254 예수금 합계 vs Payrolls deduction 합계 차이 ≥ 1원이면 warning 'JOURNAL_DIFF' (전표 없으면 null) | `journalCrosscheck.logic.ts` 에 구현. 전표 없을 시 null 반환, 254 계정 순액(차변/대변 분개 반영)과 급여 공제액 대조 후 1원 이상 차이 시 'JOURNAL_DIFF' 반환, 세부 내역 함수 동시 제공 | **PASS** |

---

## 3. 변형 입력 테스트 목록

새 테스트 파일 3종(`aggregate.test.ts`, `deductionInput.test.ts`, `journalCrosscheck.test.ts`)에서 총 23건 신규 테스트 통과 (기존 포함 총 43건 전체 통과):

1. **연도 경계 테스트**: `연도 경계(2025-12, 2026-01, 2027-01) - 대상 연도(2026)만 집계된다`
2. **month 비정규 형식 테스트**: `month 공백 및 2026-1(패딩 없음) 등 비정규 형식은 제외된다`
3. **이중 문서 테스트**: `동일 (uid, month) 이중 문서는 최신 하나만 반영되고 DUPLICATE_MONTH 경고가 기록된다`
4. **외부 인원/uid 누락 테스트**: `uid 없음(외부) 및 is_external === true 문서는 제외된다`
5. **세금 유형 제외(T8) 테스트**: `tax_type 3.3%, FREELANCER_3_3, FOUR_INSURANCES, NONE, 없음 등 알바/프리랜서는 제외된다`
6. **금액 필드 변형 테스트**: `금액 필드 문자열, undefined, 음수 처리 - 안전하게 0 조정 및 Math.floor 적용된다`
7. **중도 입사자 테스트**: `12개월 미만(입사자) - 존재하는 개월 수만큼 정상 집계된다`
8. **주민번호 PII 차단 테스트**: `입력에 resident_id 또는 rrn 키가 포함되면 예외를 던져 거부한다`
9. **월 마감 상태 테스트**: `월 마감 여부 전달 - 미마감 월이 있으면 warning MONTH_NOT_CLOSED 및 allMonthsClosed false`
10. **기본공제 인원 테스트**: `dependents_count 범위 검증 - 1~20 정수만 허용, 0이나 21, 음수는 거부된다`
11. **문자열 숫자 거부 테스트**: `문자열 숫자는 엄격히 거부된다 (문자열 숫자 거부 규격)`
12. **자녀 수 범위 테스트**: `children_8_20 범위 검증 - children > dependents - 1 은 거부된다`
13. **알 수 없는 키 거부 테스트**: `알 수 없는 키(기본 항목 외)가 포함되면 거부된다`
14. **전표 미작성 테스트**: `전표가 없으면 null 을 반환한다 (재무 모듈 미구독 / 전표 미작성)`
15. **전표 일치 테스트**: `연간 254 예수금 합계 vs Payrolls deduction 차이 0원이면 경고 없음 (null)`
16. **전표 불일치 테스트**: `차이 1원 이상이면 warning JOURNAL_DIFF 를 반환한다`
17. **전표 역분개/차변 반영 테스트**: `여러 전표 및 차변 반제(역분개)가 반영된 254 계정 순액을 올바르게 계산한다`

---

## 4. verify 실행 결과 및 끝 10줄

- 실행 명령:
  `node scripts/harness/view-inline-guard.mjs && node scripts/harness/kst-guard.mjs && node scripts/harness/error-leak-guard.mjs && npx tsc --noEmit -p . && npx eslint --max-warnings 0 src/lib/hr/yearEnd/aggregate.logic.ts src/lib/hr/yearEnd/deductionInput.logic.ts src/lib/hr/yearEnd/journalCrosscheck.logic.ts && npx vitest run src/lib/hr/yearEnd && npm run check-i18n && node scripts/harness/line-guard.mjs`
- 결과: **Exit Code 0 (전체 통과)**

### verify 끝 10줄:
```text
✅ [i18n-checker] 0 dot-notation translation keys missing.
✅ [i18n-checker] Other missing keys count (53) within ratchet limit (129).
✅ [i18n-checker] Dynamic t(identifier) calls count (97) within ratchet limit (97).
✅ [i18n-checker] Hardcoded Korean JSX count (661) within ratchet limit (697).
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

---

## 5. 범위 밖 발견 사항 및 미처리 항목
- 미처리 항목: 없음 (계약 전체 100% 이행)
- 범위 밖 발견 사항: 없음
