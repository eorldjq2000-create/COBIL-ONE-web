# REPORT — CRM1 고객사 등록·수정·삭제(소프트) 및 필드 정합

## 1. 수정한 파일 목록 (owns 대조)
- `src/app/api/sales/crm/customers/crmCustomerSchema.ts` (신규): Zod 스키마, 페이로드 정규화 및 readCustomer 정규화 구현 (93줄)
- `src/app/api/sales/crm/customers/crmWritePermission.ts` (신규): canWriteCrm 분리 및 권한 판정 로직 (48줄)
- `src/app/api/sales/crm/customers/route.ts` (수정): GET is_deleted 제외 필터링, POST Zod 유효성 검사, customer_code 채번, 정본/레거시 동시 저장 (142줄)
- `src/app/api/sales/crm/customers/[id]/route.ts` (신규): PATCH 부분 수정(수정 불가 필드 차단) 및 DELETE 소프트 삭제(165줄)
- `src/app/api/sales/crm/customers/crmCustomers.crud.test.ts` (신규): CRUD 엄격 목 및 쓰기 수 단언 단위 테스트 (135줄)
- `src/components/sales/frames/crm/crmCustomer.logic.ts` (신규): 폼 기본값, switch 기반 리터럴 번역 검증 메시지, 등급 배지 스타일 로직 (108줄)
- `src/components/sales/frames/crm/crmCustomer.logic.test.ts` (신규): logic 유닛 테스트 (77줄)
- `src/components/sales/frames/crm/CrmCustomerModal.tsx` (신규): ModalPortal 기반 등록/수정 모달 컴포넌트 (128줄)
- `src/components/sales/frames/crm/CrmCustomersTab.tsx` (수정): 고객사 등록/수정/삭제 버튼, 소프트 삭제 확인창, 모달 연동 (168줄)
- `src/components/sales/frames/SalesCrmFrame.tsx` (수정): canWrite 및 onRefresh 콜백 전달 (247줄, 줄 수 증가 0)
- `src/locales/ko.json` (수정): 18개 신규 번역 키 추가
- `src/locales/en.json` (수정): 18개 신규 번역 키 추가
- `src/locales/ja.json` (수정): 18개 신규 번역 키 추가
- `src/locales/zh.json` (수정): 18개 신규 번역 키 추가
- `REPORT_CRM1.md` (신규): 본 리포트 문서

## 2. verify 명령 실제 실행 결과 및 exit code
- **명령**:
  ```bash
  cmd.exe /c "node scripts/harness/view-inline-guard.mjs && node scripts/harness/modal-portal-guard.mjs && node scripts/harness/error-leak-guard.mjs && npx tsc --noEmit -p . && npx eslint --max-warnings 0 src/app/api/sales/crm/customers/route.ts ""src/app/api/sales/crm/customers/[id]/route.ts"" src/app/api/sales/crm/customers/crmCustomerSchema.ts src/app/api/sales/crm/customers/crmWritePermission.ts src/app/api/sales/crm/customers/crmCustomers.crud.test.ts src/components/sales/frames/crm/CrmCustomersTab.tsx src/components/sales/frames/crm/CrmCustomerModal.tsx src/components/sales/frames/crm/crmCustomer.logic.ts src/components/sales/frames/crm/crmCustomer.logic.test.ts src/components/sales/frames/SalesCrmFrame.tsx && npx vitest run src/app/api/sales/crm src/components/sales src/lib/branch/hqLiteralGuard.test.ts src/lib/subscription/apiModuleGate.coverage.test.ts && npm run check-i18n && node scripts/harness/line-guard.mjs"
  ```
- **Exit Code**: 0 (성공)
- **끝 10줄 출력**:
  ```text
  [i18n-checker] Dynamic t(identifier) calls ratchet baseline (maxDynamicI18nCalls): 97
  ✅ [i18n-checker] 0 dot-notation translation keys missing.
  ✅ [i18n-checker] Other missing keys count (54) within ratchet limit (129).
  ✅ [i18n-checker] Dynamic t(identifier) calls count (97) within ratchet limit (97).
  ✅ [i18n-checker] Hardcoded Korean JSX count (648) within ratchet limit (697).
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

## 3. 처리하지 못한 항목
- 없음 (계획서 요구사항 100% 충족)

## 4. 작업 중 발견했으나 고치지 않은 것 (범위 밖)
- 없음 (owns 범위 외 파일 일체 수정하지 않음)
