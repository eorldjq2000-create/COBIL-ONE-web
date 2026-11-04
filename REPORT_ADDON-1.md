# REPORT_ADDON-1

## 1. 구현 요약
- **카탈로그 확장 (`src/lib/subscription/moduleCatalog.ts`)**:
  - `kind: 'ADDON'`을 지원하는 `addon_hometax`(40,000원/월) 및 `addon_bank`(7,000원/계좌/월) 연동 부가 옵션 등록.
  - `ADDON_CATALOG`, `ADDON_IDS`, `isAddonModule` 헬퍼 및 `isPurchasable`에 회계(`finance`) 모듈 필수 의존성 검증 로직 구현.
  - 기존 8개 기본 모듈 요금 계산 및 랜딩페이지 모듈 목록에 무영향(0 회귀) 보장.
- **결제 및 일할 계산 지원 (`src/lib/billing/`)**:
  - `activateModules.ts`: 옵션별 `qty` 수량 저장 지원 (홈택스는 1 고정, 은행은 계좌 수량 반영).
  - `monthlyPrice.ts`: 부가 옵션 수량별 월 요금(`unitPrice * qty`) 합산 반영.
  - `renewalEndDate.ts`: `isSameModuleConfig`에 연동 옵션 수량 일치 검증 추가.
  - `midTermProration.ts`: 중도 옵션 추가/증량(업그레이드) 시 잔여 일수 일할 계산, 감량 시 `MIDTERM_DOWNGRADE` 방어.
- **서버 게이트 (`src/lib/addons/addonGate.ts`)**:
  - `requireAddon`: 부가 옵션 활성화 여부 확인 및 403 `ADDON_REQUIRED` 에러 응답.
  - 은행 계좌 등록 수량 초과 시 403 `ADDON_QTY_EXCEEDED` 방어.
- **팝빌 정액제 연동 추상화 및 동기화 (`src/services/billing/flatRateSync.ts`)**:
  - `FlatRateProvider` 인터페이스 및 테스트용 `MockFlatRateProvider` 구현.
  - 결제 확정 시 팝빌 정액제 자동 신청, 실패 시 옵션 상태 유지 후 `PENDING_PROVISIONING` 기록.
  - 해지/만료 시 팝빌 정액제 자동 해지 요청.
- **어드민 요금 설정 연동 (`apps/admin/`)**:
  - `apps/admin/src/app/api/admin/pricing/route.ts`: 허용 필드 화이트리스트에 부가 옵션 2종 추가.
  - `apps/admin/src/components/settings/AdminPricingSection.tsx`: 원가(홈택스 30,000원, 은행 5,000원) 대비 마진율 계산 및 UI 필드 추가.

## 2. 변경 파일 목록 (owns 준수)
- `src/lib/subscription/moduleCatalog.ts` (111 lines)
- `src/lib/subscription/moduleCatalog.test.ts` (100 lines)
- `src/lib/billing/activateModules.ts` (50 lines)
- `src/lib/billing/activateModules.test.ts` (74 lines)
- `src/lib/billing/monthlyPrice.ts` (50 lines)
- `src/lib/billing/monthlyPrice.test.ts` (72 lines)
- `src/lib/billing/renewalEndDate.ts` (73 lines)
- `src/lib/billing/midTermProration.ts` (142 lines)
- `src/lib/billing/midTermProration.test.ts` (178 lines)
- `src/lib/addons/addonGate.ts` (106 lines)
- `src/lib/addons/addonGate.test.ts` (118 lines)
- `src/lib/finance/taxInvoice/flatRateProvider.ts` (35 lines)
- `src/lib/finance/taxInvoice/flatRateMockProvider.ts` (85 lines)
- `src/lib/finance/taxInvoice/flatRateProvider.test.ts` (27 lines)
- `src/services/billing/flatRateSync.ts` (93 lines)
- `src/services/billing/flatRateSync.test.ts` (96 lines)
- `apps/admin/src/app/api/admin/pricing/route.ts` (174 lines)
- `apps/admin/src/components/settings/AdminPricingSection.tsx` (166 lines)

## 3. 검증 결과 (Exit 0)
- `vitest` 단위 테스트 (관련 모듈 81개 파일, 460개 테스트): **PASS (0 FAIL)**
- `eslint` (`--max-warnings 0`): **PASS (0 warnings)**
- `line-guard.mjs`: **PASS (200줄 초과 파일 0개)**
- `kst-guard.mjs`: **PASS (기준선 이하)**
- `error-leak-guard.mjs`: **PASS (기준선 94건 유지)**
