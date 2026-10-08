# REPORT HI2 — 취득·상실 신고 자료 변환(순수)

## 1. 작업 번호별 대비 표

| # | 계획 요구사항 | 구현 파일 및 함수 | 상태 |
|---|---|---|---|
| 1 | `filingColumns`: 내부 표준 열 상수 (기관별 국민연금·건강·고용·산재 취득 열 묶음, `layoutVerified:false`, `_next/forms/` 교체 주석) | `src/lib/hr/insurance/filingColumns.ts`<br>- `ACQUIRE_STANDARD_COLUMNS`<br>- `PENSION_ACQUIRE_COLUMNS`<br>- `HEALTH_ACQUIRE_COLUMNS`<br>- `EMPLOYMENT_ACQUIRE_COLUMNS`<br>- `INDUSTRIAL_ACQUIRE_COLUMNS`<br>- `LOSE_STANDARD_COLUMNS`<br>- `FILING_LAYOUT_VERIFIED: false` | 완료 |
| 2 | `filingRows`: ACQUIRE → {성명, 주민등록번호:'' (항상 공란), 취득일, 보수월액, 가입 대상 4종 Y/N, 사유코드}, LOSE → {상실일, 상실사유코드}. 사유코드 표는 상수(기본 '퇴사'), 미확정 코드는 '' | `src/lib/hr/insurance/filingRows.logic.ts`<br>- `buildFilingRow`<br>- `buildFilingRows`<br>- `sanitizeEmployeeName`<br>- `LOSE_REASON_CODES` (기본 '11' / '퇴사')<br>- `resolveLoseReasonCode`<br>- `resolveAcquireReasonCode` | 완료 |
| 3 | `filingCsv`: BOM(`\uFEFF`), 쉼표·따옴표·개행 이스케이프, 수식 주입 방어(`=+-@` 시작 셀에 `'` 접두 — `lib/excel/safeCell.ts` 재사용), CSV 생성 거부 옵션 | `src/lib/hr/insurance/filingCsv.logic.ts`<br>- `generateFilingCsv`<br>- `escapeCsvCell`<br>- `rejectOnMissing` 옵션 지원 | 완료 |
| 4 | `filingPrint`: 서식 데이터 + 상단 `layoutVerified:false` 문구 | `src/lib/hr/insurance/filingPrint.logic.ts`<br>- `buildFilingPrintData`<br>- `generateFilingPrintHtml`<br>- `NOTICE_LAYOUT_UNVERIFIED` 배너 | 완료 |

## 2. 변형 입력 테스트 목록

- **이름 특수문자/수식/개행**: `변형 입력: 이름에 콤마, 따옴표, 개행, =cmd 포함 시 안전하게 보존` (`filingRows.logic.test.ts`)
- **13자리 주민번호 잔존 방어**: `변형 입력: 주민번호 13자리가 이름에 유입되어도 출력에 13자리 숫자열 0건` (`filingRows.logic.test.ts`)
- **보수월액 null 및 CSV 거부 옵션**: `보수월액 null 시 기본적으로는 빈칸으로 생성되나 rejectOnMissing 옵션 시 예외 발생` (`filingCsv.logic.test.ts`)
- **사업장 정보 누락 시 Err**: `사업장 정보 누락 시 에러(Err)를 발생시켜야 한다` (`filingColumns.test.ts`, `filingRows.logic.test.ts`, `filingCsv.logic.test.ts`, `filingPrint.logic.test.ts`)
- **결정적 변환(동일 입력 동일 출력)**: `결정적 변환: 같은 이벤트 2회 변환 시 결과가 완벽히 동일해야 함` (`filingRows.logic.test.ts`, `filingCsv.logic.test.ts`, `filingPrint.logic.test.ts`)
- **수식 주입 방어(safeCell)**: `수식 주입 방어: =, +, -, @ 로 시작하는 셀은 작은따옴표(')가 접두되어야 한다` (`filingCsv.logic.test.ts`)
- **CSV BOM 검증**: `CSV 문자열은 UTF-8 BOM(\uFEFF)으로 시작해야 한다` (`filingCsv.logic.test.ts`)
- **인쇄 상단 layoutVerified:false 배너**: `인쇄 데이터 및 HTML 상단에 layoutVerified:false 문구가 반드시 포함되어야 한다` (`filingPrint.logic.test.ts`)

## 3. verify 실행 결과

실행 명령:
```bash
node scripts/harness/view-inline-guard.mjs && node scripts/harness/kst-guard.mjs && node scripts/harness/error-leak-guard.mjs && npx tsc --noEmit -p . && npx eslint --max-warnings 0 src/lib/hr/insurance/filingRows.logic.ts src/lib/hr/insurance/filingCsv.logic.ts src/lib/hr/insurance/filingPrint.logic.ts src/lib/hr/insurance/filingColumns.ts && npx vitest run src/lib/hr/insurance && npm run check-i18n && node scripts/harness/line-guard.mjs
```
Exit Code: 0 (전체 통과)

verify 끝 10줄:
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

## 4. 파일 라인 수 검증 (전체 200줄 이하)

- `src/lib/hr/insurance/filingColumns.ts`: 135 lines
- `src/lib/hr/insurance/filingColumns.test.ts`: 102 lines
- `src/lib/hr/insurance/filingRows.logic.ts`: 165 lines
- `src/lib/hr/insurance/filingRows.logic.test.ts`: 195 lines
- `src/lib/hr/insurance/filingCsv.logic.ts`: 108 lines
- `src/lib/hr/insurance/filingCsv.logic.test.ts`: 141 lines
- `src/lib/hr/insurance/filingPrint.logic.ts`: 127 lines
- `src/lib/hr/insurance/filingPrint.logic.test.ts`: 164 lines
