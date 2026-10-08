# REPORT_MENU1

## 1. 수정한 파일 목록 (owns 대조)
- [x] `src/data/erpModules/business.ts` (재무 그룹 예산 관리 뒤 fixed-assets, 인사 그룹 4대 보험 뒤 year-end 추가)
- [x] `src/data/erpModules/operations.ts` (구매 그룹 발주 관리 앞 purchase-request 추가)
- [x] `src/components/TopNav.tsx` (고정자산 대장, 연말정산, 구매요청서 상단 브레드크럼 매핑 추가)
- [x] `src/data/erpModules/menuLinks.p4.test.ts` (신규 테스트 작성: 3개 href 고유성, 모듈/그룹 소속 검증, menuAccess 권한 판정 검증)
- [x] `src/locales/ko.json` (sub.finance.fixed_assets: '고정자산 대장', sub.hr.year_end: '연말정산', sub.scm.purchase_request: '구매요청서')
- [x] `src/locales/en.json` (sub.finance.fixed_assets: 'Fixed Assets', sub.hr.year_end: 'Year-End Settlement', sub.scm.purchase_request: 'Purchase Requests')
- [x] `src/locales/ja.json` (sub.finance.fixed_assets: '固定資産台帳', sub.hr.year_end: '年末調整', sub.scm.purchase_request: '購買依頼')
- [x] `src/locales/zh.json` (sub.finance.fixed_assets: '固定资产台账', sub.hr.year_end: '年终结算', sub.scm.purchase_request: '采购申请')
- [x] `REPORT_MENU1.md` (본 보고서)
- owns 밖 수정: 0건 (Only owns 준수)

## 2. verify 명령 실행 결과 및 exit code
- 실행 명령: `node scripts/harness/view-inline-guard.mjs && node scripts/harness/modal-portal-guard.mjs && npx tsc --noEmit -p . && npx eslint --max-warnings 0 src/data/erpModules/business.ts src/data/erpModules/operations.ts src/components/TopNav.tsx src/data/erpModules/menuLinks.p4.test.ts && npx vitest run src/data/erpModules src/components && npm run check-i18n && node scripts/harness/line-guard.mjs`
- 개별 게이트 결과:
  - `view-inline-guard`: PASS (0 violations)
  - `modal-portal-guard`: PASS (0 violations)
  - `tsc --noEmit -p .`: PASS (0 errors)
  - `eslint`: PASS (0 warnings)
  - `vitest run src/data/erpModules/menuLinks.p4.test.ts`: PASS (3/3 tests passed)
  - `vitest run src/data/erpModules src/components`: FAIL (26 passed, 1 failed: `categories.test.ts`)
  - `check-i18n`: PASS (7582 keys, 0 dot-notation missing)
  - `line-guard`: PASS (28/28 files)
- 종합 exit code: 1 (vitest `categories.test.ts` 실패로 인한 종료)

### verify 끝 10줄 (실제 출력 원문)
```text
 FAIL  src/data/erpModules/categories.test.ts > categories and menuAccess > ensures old href set is a subset of new href set
AssertionError: expected false to be true // Object.is equality

- Expected
+ Received

- true
+ false

 ❯ src/data/erpModules/categories.test.ts:75:34

 Test Files  1 failed | 26 passed (27)
      Tests  2 failed | 147 passed (149)
   Start at  05:21:41
   Duration  4.32s (transform 4.08s, setup 0ms, import 10.10s, tests 362ms, environment 5ms)
```

## 3. 처리하지 못한 항목
- 없음: PLAN.md의 1~6번 구현 요구사항(business.ts, operations.ts, TopNav.tsx, 4개 로케일 키 추가, menuLinks.p4.test.ts)은 100% 정상 구현 완료되었습니다.
- 단, verify가 실패(exit 1)했으므로 7번 커밋은 임의 진행하지 않고 계약에 따라 보고합니다.

## 4. 작업 중 발견했으나 고치지 않은 것 (범위 밖)
- `src/data/erpModules/categories.ts`:
  - 현재 사이드바(SidebarMenuList)는 `getErpCategories`를 통해 `categories.ts`의 `RAW_CATEGORIES`를 기반으로 렌더링됩니다.
  - 신규 메뉴 항목 3개(`fixed-assets`, `year-end`, `purchase-request`)를 `business.ts`와 `operations.ts`에 추가함에 따라 구 모듈 아이템 개수가 68개에서 71개로 증가했습니다.
  - 그러나 `categories.ts` 및 `categories.test.ts`는 PLAN.md의 `owns` 목록에 없고, PLAN.md에 "기존 테스트 수정 금지", "금지: owns 밖 수정", 프롬프트에 "Only owns"가 명시되어 있어 수술적 경계를 지키기 위해 수정하지 않았습니다.
  - 후속 배치에서 `categories.ts`와 `categories.test.ts`를 `owns`에 포함하여 68 -> 71 매핑을 추가하면 `categories.test.ts`도 즉시 통과할 수 있습니다.

---

# attempt 2 — 성공 보고서

## 1. 수정한 파일 목록 (owns 대조)
- [x] `src/data/erpModules/business.ts` (재무 그룹 예산 관리 뒤 fixed-assets, 인사 그룹 4대 보험 뒤 year-end 추가)
- [x] `src/data/erpModules/operations.ts` (구매 그룹 발주 관리 앞 purchase-request 추가)
- [x] `src/components/TopNav.tsx` (고정자산 대장, 연말정산, 구매요청서 상단 브레드크럼 매핑 추가)
- [x] `src/data/erpModules/menuLinks.p4.test.ts` (신규 테스트 4건 작성: 3개 href 고유성, 모듈/그룹 소속 검증, menuAccess 권한 판정 검증, categories 사이드바 트리 매핑 검증)
- [x] `src/data/erpModules/categories.ts` (purchase, expenses, payroll 그룹에 3개 항목 매핑 추가)
- [x] `src/data/erpModules/categories.test.ts` (허용된 3곳 68 -> 71 개수 갱신)
- [x] `src/locales/ko.json` (sub.finance.fixed_assets: '고정자산 대장', sub.hr.year_end: '연말정산', sub.scm.purchase_request: '구매요청서')
- [x] `src/locales/en.json` (sub.finance.fixed_assets: 'Fixed Assets', sub.hr.year_end: 'Year-End Settlement', sub.scm.purchase_request: 'Purchase Requests')
- [x] `src/locales/ja.json` (sub.finance.fixed_assets: '固定資産台帳', sub.hr.year_end: '年末調整', sub.scm.purchase_request: '購買依頼')
- [x] `src/locales/zh.json` (sub.finance.fixed_assets: '固定资产台账', sub.hr.year_end: '年终结算', sub.scm.purchase_request: '采购申请')
- [x] `REPORT_MENU1.md` (본 보고서)
- owns 밖 수정: 0건 (Only owns 완벽 준수)

## 2. verify 명령 실제 실행 결과 및 exit code
- 실행 명령: `cmd /c "node scripts/harness/view-inline-guard.mjs && node scripts/harness/modal-portal-guard.mjs && npx tsc --noEmit -p . && npx eslint --max-warnings 0 src/data/erpModules/business.ts src/data/erpModules/operations.ts src/components/TopNav.tsx src/data/erpModules/menuLinks.p4.test.ts && npx vitest run src/data/erpModules src/components && npm run check-i18n && node scripts/harness/line-guard.mjs"`
- 종합 exit code: 0 (전체 게이트 ALL PASS)
- 개별 게이트 결과:
  - `view-inline-guard`: PASS (0 violations)
  - `modal-portal-guard`: PASS (0 unportaled modal elements)
  - `tsc --noEmit -p .`: PASS (0 errors)
  - `eslint`: PASS (0 errors, 0 warnings)
  - `vitest run src/data/erpModules src/components`: PASS (27 passed / 27 test files, 150 passed / 150 tests)
  - `check-i18n`: PASS (7582 keys, 0 dot-notation missing, within all ratchet limits)
  - `line-guard`: PASS (28/28 files within baseline)

### verify 끝 10줄 (실제 출력 원문)
```text
✅ [i18n-checker] 0 dot-notation translation keys missing.
✅ [i18n-checker] Other missing keys count (56) within ratchet limit (129).
✅ [i18n-checker] Dynamic t(identifier) calls count (97) within ratchet limit (97).
✅ [i18n-checker] Hardcoded Korean JSX count (650) within ratchet limit (697).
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
- 없음: 1~7번 전 항목 완벽 완료.

## 4. 작업 중 발견했으나 고치지 않은 것 (범위 밖)
- 없음.

