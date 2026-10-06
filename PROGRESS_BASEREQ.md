# BASE-REQ — 기본 모듈 필수 작업 진행 및 검증 결과

## 1. 변경 요약
- **판정 함수 추가 (`src/lib/subscription/moduleCatalog.ts`)**: `REQUIRED_MODULE_IDS` (['core']), `isRequiredModule`, `missingRequiredModules` 함수 구현. 이번 선택에 없더라도 회사의 `activeModules` 상태가 `ACTIVE` 또는 `TRIAL`이면 누락으로 보지 않아 기간 중 모듈/좌석 추가 시 안전하게 통과되도록 설계.
- **서버 검증 및 조기 거절 (`src/app/api/portone/prepare-subscription/route.ts`, `src/app/api/portone/pay-with-credits/route.ts`)**: 회사 정보 조회 직후, 쓰기 작업(DB 생성/트랜잭션) 이전에 `missingRequiredModules`를 검사하여 누락 시 `400 CORE_MODULE_REQUIRED`로 차단. 기간 중 추가(`computeMidTermCharge`) 시 회사가 이미 보유 중인 `core` 모듈이 의도치 않게 해지(MIDTERM_DOWNGRADE)로 인식되지 않도록 보유 중인 core를 midTermSelected에 보존하여 전달. 두 라우트 모두 200줄 이하 엄격 준수.
- **결제 화면 UI 반영 (`src/app/[lang]/settings/billing/components/useBillingPricing.ts`, `SubscriptionModuleTab.tsx`)**: 초기 선택에 `core: true` 기본 포함 및 `toggleModule`에서 core 해제 차단. 구독 모듈 탭에서 `core` 모듈에 필수 배지 노출 및 비활성화 스타일 적용. 기존 할인 및 가격 계산 산식 불변 유지.

## 2. 신규 테스트
- `src/lib/subscription/coreRequired.test.ts` (7개 케이스: core 미선택+미보유 시 누락, 보유 시 빈 목록, truthy 판정 등)
- `src/app/api/portone/prepare-subscription/route.coreRequired.test.ts` (미선택+미보유 시 400 및 쓰기 0회, 보유 시 정상 진행)
- `src/app/api/portone/pay-with-credits/route.coreRequired.test.ts` (미선택+미보유 시 400 및 쓰기 0회, 보유 시 정상 진행)

## 3. 회사 목만 수정한 기존 테스트 파일 목록
(PLAN.md 규칙 52에 따라 `activeModules.core = { status: 'ACTIVE' }` 목 주입만 적용, selectedModules/단언/상태코드 불변)
- `src/app/api/portone/prepare-subscription/route.catalog.test.ts`
- `src/app/api/portone/prepare-subscription/route.seat.test.ts`
- `src/app/api/portone/prepare-subscription/route.midterm.test.ts`
- `src/app/api/portone/pay-with-credits/route.test.ts`
- `src/app/api/portone/pay-with-credits/route.seat.test.ts`
- `src/app/api/portone/pay-with-credits/route.midterm.test.ts`
- `src/lib/billing/testing/billing.fix6.test.ts`

## 4. verify 결과 (끝 10줄)
```
PASS view-inline guard: 0 violations found

 RUN  v4.1.11 A:/안티그래비티/코빌원/MY-DB-basereq


 Test Files  54 passed (54)
      Tests  338 passed (338)
   Start at  18:34:05
   Duration  10.46s (transform 4.85s, setup 0ms, import 100.14s, tests 1.40s, environment 8ms)

[Line Guard] 200줄 초과 파일 개수: 28 (기준선: 28)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
```
