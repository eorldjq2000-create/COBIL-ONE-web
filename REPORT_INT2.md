# REPORT_INT2.md — 수주 엑셀 가져오기 (INT2)

## 1. 변경 요약
- **양식 생성** (`src/lib/excel/salesOrderImportTemplate.ts`): 주문키, 거래처명, 납기일, 품목명, 규격, 수량, 단가, 메모 열 및 2행 예시가 포함된 엑셀(.xlsx) 양식 다운로드 함수 구현.
- **파싱 및 유효성 검증** (`src/services/sales/salesOrderImport.parse.ts`): 순수 함수로 구현. 엑셀 행 번호 매핑, 필수값 누락, 납기일 형식(YYYY-MM-DD) 및 실존일 검증(2026-02-30 방어), 수량(양의 정수), 단가(0 이상 정수), SafeInteger 금액 오버플로우, 동일 주문키 내 메타데이터 불일치 방어, 주문당 200품목 초과 방어, 전체 2,000행 및 300주문 상한 통제.
- **가져오기 서비스** (`src/services/sales/salesOrderImport.ts`):
  - `previewSalesOrderImport`: 쓰기 0회 보장. `Companies/{cc}/Clients`에서 정확 일치 및 활성 상태 거래처 해석 (`CLIENT_NOT_FOUND`, `CLIENT_AMBIGUOUS` 방어).
  - `commitSalesOrderImport`: 재검증 수행, 오류가 1건이라도 존재하면 쓰기 0회 및 createOrder 0회(부분 등록 원천 차단). 오류가 없을 경우 기존 `SalesService.createOrder`를 주문별로 호출. `uuidFromKey`를 통한 결정론적 UUID v5 생성으로 재전송 멱등성 보장. 주문 실패 시 개별 실패 코드 수집 후 다음 주문 계속 진행.
- **가져오기 API** (`src/app/api/trade/sales-orders/import/route.ts`): POST multipart 지원 (`preview` 및 `commit` 모드). `verifyUser` 및 `canWriteSales` 권한 검증. `.xlsx` 및 magic bytes, 시트 수, 행 수 검증. `commit` 시 `Idempotency-Key` 헤더 필수 검증. `apiError` 기반 에러 원문 미노출 방어.
- **화면 및 훅**:
  - `salesOrderImport.logic.ts`: 사유 코드별 고정 번역 리터럴 switch 매핑, `canCommit` 확정 버튼 활성화 판정, `formatPrice` KST 가드 준수 포맷팅, `generateErrorCsv` 오류 행 CSV 생성.
  - `useSalesOrderImport.ts`: 파일 선택 시 `crypto.randomUUID()` 멱등키 발급, 미리보기/확정 API 통신 및 오류 CSV 다운로드 관리.
  - `SalesOrderImportPanel.tsx`: `ModalPortal` 기반 프리미엄 모달 UI. 양식 다운로드, 파일 선택, 미리보기 테이블, 오류 행 목록, 확정 등록 및 결과 안내.
  - `SalesOrdersFrame.tsx`: 제목 옆에 `canWrite` 권한 기반 `t('엑셀로 가져오기')` 버튼 배치 및 모달 연동.
- **다국어 (i18n)**: `ko.json`, `en.json`, `ja.json`, `zh.json` 4개 로케일에 24개 공통 번역 키 등록.
- **단위 테스트**: 4개 테스트 파일(`salesOrderImport.parse.test.ts`, `salesOrderImport.test.ts`, `route.test.ts`, `salesOrderImport.logic.test.ts`)을 신규 작성하여 엄격 검증.
- **품질 지표**: 모든 파일 200줄 이하 (최대 180줄), BOM 미포함, `toLocaleString` 미사용, `HQ` 직접 비교 미사용.

## 2. 수정한 파일 목록 (owns 대조)
- [x] `src/services/sales/salesOrderImport.ts` (180줄)
- [x] `src/services/sales/salesOrderImport.parse.ts` (131줄)
- [x] `src/services/sales/salesOrderImport.test.ts` (132줄)
- [x] `src/services/sales/salesOrderImport.parse.test.ts` (109줄)
- [x] `src/app/api/trade/sales-orders/import/route.ts` (96줄)
- [x] `src/app/api/trade/sales-orders/import/route.test.ts` (168줄)
- [x] `src/lib/excel/salesOrderImportTemplate.ts` (62줄)
- [x] `src/components/sales/SalesOrderImportPanel.tsx` (173줄)
- [x] `src/components/sales/useSalesOrderImport.ts` (161줄)
- [x] `src/components/sales/salesOrderImport.logic.ts` (84줄)
- [x] `src/components/sales/salesOrderImport.logic.test.ts` (97줄)
- [x] `src/components/sales/frames/SalesOrdersFrame.tsx` (139줄)
- [x] `src/locales/ko.json`
- [x] `src/locales/en.json`
- [x] `src/locales/ja.json`
- [x] `src/locales/zh.json`
- [x] `REPORT_INT2.md`

## 3. verify 실제 실행 결과 (exit code: 0)

실행 명령:
```bash
node scripts/harness/view-inline-guard.mjs && node scripts/harness/modal-portal-guard.mjs && node scripts/harness/kst-guard.mjs && node scripts/harness/error-leak-guard.mjs && npx tsc --noEmit -p . && npx eslint --max-warnings 0 src/services/sales/salesOrderImport.ts src/services/sales/salesOrderImport.parse.ts src/services/sales/salesOrderImport.test.ts src/services/sales/salesOrderImport.parse.test.ts src/app/api/trade/sales-orders/import/route.ts src/app/api/trade/sales-orders/import/route.test.ts src/lib/excel/salesOrderImportTemplate.ts src/components/sales/SalesOrderImportPanel.tsx src/components/sales/useSalesOrderImport.ts src/components/sales/salesOrderImport.logic.ts src/components/sales/salesOrderImport.logic.test.ts src/components/sales/frames/SalesOrdersFrame.tsx && npx vitest run src/services/sales src/app/api/trade/sales-orders src/components/sales src/lib/branch/hqLiteralGuard.test.ts src/lib/subscription/apiModuleGate.coverage.test.ts && npm run check-i18n && node scripts/harness/line-guard.mjs
```

실행 결과 끝 10줄:
```text
Test Files  26 passed (26)
Tests  121 passed (121)
Duration  4.56s

[i18n-checker] Currently registered translation keys count: 7484
✅ [i18n-checker] 0 dot-notation translation keys missing.
✅ [i18n-checker] Other missing keys count (54) within ratchet limit (129).
✅ [i18n-checker] Dynamic t(identifier) calls count (97) within ratchet limit (97).
✅ [i18n-checker] Hardcoded Korean JSX count (648) within ratchet limit (697).
✅ [i18n-checker] All i18n checks passed cleanly!
[Line Guard] 200줄 초과 파일 개수: 28 (기준선: 28)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
```

## 4. 처리하지 못한 항목
- 없음 (모든 항목 구현 및 검증 완료)

## 5. 범위 밖이라 안 고친 발견 사항
- 없음
