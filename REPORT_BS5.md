# REPORT BS5: 라벨 포맷·운송장 시트 출력

## 1. 작업 번호별 대비 표

| 작업 번호 | 요구 사항 | 구현 내용 | 결과 |
|---|---|---|---|
| 작업 1 | `renderBarcodeSvg(JsBarcode, code, format?)` 3번째 인자 지원 (기본 `undefined`). `printLabels` 및 `printItems`에서 `pickBarcodeFormat(code)` 결과 전달. JsBarcode 포맷 오류 시 `CODE128` 1회 재시도, 실패 시 빈 문자열 반환. | `src/lib/printUtils.ts`에 `format?: string` 인자 및 try-catch 내 `CODE128` 1회 재시도 로직 구현. `printItems` 및 `src/lib/print/printLabels.ts`에서 `pickBarcodeFormat` 결과 전달 연동. | 완료 |
| 작업 2 | `printWaybill.ts`: `buildWaybillSheetHtml(shipment, waybills)` 순수 함수 (`escapeHtml` 재사용) — 박스별 운송장 번호 Code128 + 출하번호·거래처·택배사·박스 수·`formatKstDateTime`. 인쇄 열기는 `window.open` 후 print 패턴 (`printWaybills`). | `src/lib/print/printWaybill.ts` 신규 작성. 순수 HTML 빌더 함수 및 브라우저 인쇄 트리거 함수 구현. KST 시각 포맷 적용 및 캐리어 한글명 자동 해석. 184줄 (200줄 래칫 준수). | 완료 |

## 2. 변형 입력 테스트 목록

### `src/lib/print/printLabels.format.test.ts`
- `13자리 유효 GTIN은 EAN13 포맷으로 전달된다` (13자리 유효 → EAN13)
- `체크디지트가 틀린 13자리는 pickBarcodeFormat에서 CODE128로 분류된다` (체크디지트 틀림 → Code128)
- `7자리 숫자 및 영문 SKU는 CODE128 포맷으로 렌더링된다` (7자리·영문 SKU)
- `포맷 인자가 생략되면 기본 undefined로 동작하여 format 옵션 없이 호출된다` (기존 동작 호환)
- `JsBarcode가 EAN13 포맷 오류로 예외를 던지면 CODE128로 1회 재시도한다` (포맷 예외 발생 시 CODE128 1회 재시도)
- `CODE128 1회 재시도까지 실패하면 빈 문자열을 반환한다` (재시도 실패 시 graceful fallback)
- `document가 없거나 빈 코드인 경우 빈 문자열을 반환한다` (SSR / 빈 입력 방어)

### `src/lib/print/printWaybill.test.ts`
- `거래처명 및 출하번호의 특수문자(<script>, &, ")를 안전하게 이스케이프한다` (거래처명에 `<script>`·`&`·`"` 이스케이프)
- `운송장이 0개일 때 빈 운송장 안내 행을 렌더링하고 오류 없이 처리된다` (운송장 0개)
- `운송장이 20개일 때 모든 행과 총 박스 수가 정상 렌더링된다` (운송장 20개)
- `운송장 번호에 공백이나 하이픈이 포함되어도 안전하게 표시되고 바코드 SVG를 매핑한다` (번호 공백·하이픈)
- `한글 택배사명과 영문 carrier_code가 모두 한글명으로 올바르게 반영된다` (한글 택배사명 및 영문 코드 해석)
- `formatKstDateTime 형식으로 날짜 및 시각이 KST 기준 YYYY-MM-DD HH:mm 형태로 출력된다` (KST 날짜시각 반영)
- `printWaybills 호출 시 window.open을 생성하고 인쇄를 트리거한다` (브라우저 인쇄 열기)

### `src/lib/print/printLabels.test.ts` (기존 테스트 전원 통과 유지)
- `HTML 특수문자를 올바르게 이스케이프한다`
- `라벨 수가 품목 수와 정확히 일치한다`
- `품목명이나 SKU에 악의적인 스크립트 태그가 포함되어도 이스케이프되어 그대로 렌더링되지 않는다`
- `지정된 열 수에 맞는 3열 클래스가 래퍼에 적용된다`

## 3. verify 실제 실행 결과 (끝 10줄)

```
[i18n-checker] Other missing keys ratchet baseline (maxMissingI18nKeys): 129
[i18n-checker] Hardcoded Korean JSX ratchet baseline (maxHardcodedKoreanJsx): 697
[i18n-checker] Dynamic t(identifier) calls ratchet baseline (maxDynamicI18nCalls): 97
✅ [i18n-checker] 0 dot-notation translation keys missing.
✅ [i18n-checker] Other missing keys count (53) within ratchet limit (129).
✅ [i18n-checker] Dynamic t(identifier) calls count (97) within ratchet limit (97).
✅ [i18n-checker] Hardcoded Korean JSX count (661) within ratchet limit (697).
⚠️ [i18n-checker] WARN: Detected 5 candidate files defining constant objects with Korean values:
✅ [i18n-checker] All i18n checks passed cleanly!
[Line Guard] 200줄 초과 파일 개수: 28 (기준선: 28)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
```
- verify exit code: 0
