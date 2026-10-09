# CRMREST1 보고서

## 1. 수정한 파일 목록 (owns 대조)
- `src/app/api/sales/crm/customers/route.ts` (GET `?deleted=1` 관리자 분기 추가, 150줄)
- `src/app/api/sales/crm/customers/[id]/route.ts` (POST `?action=restore` 관리자 복구 추가, 182줄)
- `src/app/api/sales/crm/customers/[id]/restore.test.ts` (새 단위 테스트 8종 작성, 157줄)
- `src/components/sales/frames/crm/CrmCustomersTab.tsx` (관리자 전용 숨긴 고객사 보기 토글 & 복구 버튼 구현, 174줄)
- `src/locales/ko.json` (`crm.showDeleted`, `crm.restore`, `crm.restoreConfirm`, `crm.noDeleted` 추가)
- `src/locales/en.json` (`crm.showDeleted`, `crm.restore`, `crm.restoreConfirm`, `crm.noDeleted` 추가)
- `src/locales/ja.json` (`crm.showDeleted`, `crm.restore`, `crm.restoreConfirm`, `crm.noDeleted` 추가)
- `src/locales/zh.json` (`crm.showDeleted`, `crm.restore`, `crm.restoreConfirm`, `crm.noDeleted` 추가)
- `REPORT_CRMREST1.md` (본 보고서)
* `src/components/sales/frames/SalesCrmFrame.tsx`는 `CrmCustomersTab` 자체 완결형 구현으로 0줄 변경 (200줄 초과 기존 파일 줄 수 증가 없음).

## 2. 항목별 결과
1. **목록 GET** (`src/app/api/sales/crm/customers/route.ts`):
   - `?deleted=1` 요청 시 관리자(master·admin) 판별 후 삭제된 고객사만(`is_deleted === true`) 필터링하여 반환.
   - 관리자가 아닌 사용자가 `?deleted=1` 호출 시 403 `{ error: '관리자만 숨긴 고객사를 볼 수 있습니다.' }` 반환.
   - 파라미터가 없거나 다른 경우 기존 동작(`is_deleted !== true`) 유지.
2. **복구 POST** (`src/app/api/sales/crm/customers/[id]/route.ts`):
   - `?action=restore` 검증 (그 외 400).
   - `verifyUser` → `company_code` → `checkModuleEntitlement` → `master/admin` 관리자 권한 검증 (비관리자 403).
   - 문서 부재 시 404, 이미 활성 문서(`is_deleted !== true`)인 경우 409 `{ error: '숨긴 고객사가 아닙니다.' }`.
   - `FieldValue.delete()`를 사용해 `deleted_at`, `deleted_by` 필드 삭제 및 `is_deleted: false`, `restored_at`, `restored_by`, `updated_at`, `updated_by` 기록 후 200 `{ success: true }`.
3. **단위 테스트** (`src/app/api/sales/crm/customers/[id]/restore.test.ts`):
   - 8개 시나리오 전원 통과 (관리자 복구 200 + update 1회 필드 확인, 일반 직원 403 + update 0회, 삭제 안 된 건 409 + update 0회, 없는 문서 404, action 없음 400, deleted=1 관리자 삭제 목록, deleted=1 일반 직원 403, 기본 파라미터 제외).
4. **화면 구현** (`src/components/sales/frames/crm/CrmCustomersTab.tsx`):
   - `useAuth()` 기반 관리자(master, admin)일 때만 상단에 "숨긴 고객사 보기" 체크박스 토글 노출.
   - 토글 활성화 시 `apiFetch('/api/sales/crm/customers?deleted=1')` 호출하여 목록 렌더링.
   - 토글 상태에서는 수정/삭제 버튼 대신 "복구" 버튼 노출 (`window.confirm` 후 POST `/api/sales/crm/customers/{id}?action=restore`).
   - 복구 완료 시 토글 목록 재조회 및 부모 `onRefresh?.()` 트리거, 요청 중 disabled.
   - 비관리자 사용자에게는 토글 및 복구 버튼 원천 미노출.
5. **다국어 (i18n)**:
   - 4개 언어 (`ko`, `en`, `ja`, `zh`)에 `crm.showDeleted`, `crm.restore`, `crm.restoreConfirm`, `crm.noDeleted` 키 등록 완료.
   - 화면 텍스트는 `t('키') || '한글'` 리터럴 형태로 통일 적용.

## 3. verify 실행 결과 (Exit Code: 0)

```
Test Files  11 passed (11)
     Tests  87 passed (87)
  Start at  12:48:25
  Duration  1.88s (transform 1.14s, setup 0ms, import 10.41s, tests 194ms, environment 2ms)

> my-db@1.0.0 check-i18n
> node scripts/check_i18n.js

[i18n-checker] Currently registered translation keys count: 7614
[i18n-checker] Other missing keys ratchet baseline (maxMissingI18nKeys): 129
[i18n-checker] Hardcoded Korean JSX ratchet baseline (maxHardcodedKoreanJsx): 697
[i18n-checker] Dynamic t(identifier) calls ratchet baseline (maxDynamicI18nCalls): 97
✅ [i18n-checker] 0 dot-notation translation keys missing.
✅ [i18n-checker] Other missing keys count (66) within ratchet limit (129).
✅ [i18n-checker] Dynamic t(identifier) calls count (97) within ratchet limit (97).
✅ [i18n-checker] Hardcoded Korean JSX count (651) within ratchet limit (697).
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
