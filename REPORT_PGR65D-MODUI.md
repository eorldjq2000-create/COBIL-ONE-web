# REPORT_PGR65D-MODUI

PGR65D-MODUI: 모듈 탭 연결 안내, v2 prepare 모듈 일할 결제, 페이지 가드 W4 적용, 403 MODULE_DISABLED / MODULE_READ_ONLY 안내 구현 완료 보고서.

## 1. 바뀐 파일 및 라인 수 검증 (전체 200줄 이하)

| 파일 경로 | 라인 수 | 200줄 판정 | 비고 |
|---|---|---|---|
| `src/lib/subscription/modulePurchaseView.ts` | 54 | PASS (≤200) | 신규 순수 함수 |
| `src/lib/subscription/modulePurchaseView.test.ts` | 69 | PASS (≤200) | V1~V6 단위 시험 |
| `src/app/[lang]/settings/billing/components/v2ModulePurchase.ts` | 129 | PASS (≤200) | v2 prepare/verify 결제 흐름 |
| `src/app/[lang]/settings/billing/components/useBillingPaymentActions.ts` | 196 | PASS (≤200) | v2 결제 분기 연동 |
| `src/app/[lang]/settings/billing/components/useBillingPaymentActions.v2.test.ts` | 165 | PASS (≤200) | H1~H9 훅 시험 |
| `src/app/[lang]/settings/billing/components/ModuleLinksBox.tsx` | 58 | PASS (≤200) | 신규 W1 안내 박스 |
| `src/app/[lang]/settings/billing/components/ModulePurchaseResult.tsx` | 69 | PASS (≤200) | 신규 W2 구매 결과 카드 |
| `src/app/[lang]/settings/billing/components/tabs/SubscriptionModuleTab.tsx` | 191 | PASS (≤200) | 모듈 탭 UI 연동 |
| `src/app/[lang]/settings/billing/components/BillingPageContent.tsx` | 200 | PASS (≤200) | serverRights 연계 |
| `src/app/[lang]/settings/billing/components/__tests__/moduleLinksBox.ui.test.tsx` | 112 | PASS (≤200) | B1~B4 UI 시험 |
| `src/app/[lang]/settings/billing/components/__tests__/modulePurchaseResult.ui.test.tsx` | 75 | PASS (≤200) | R1~R3 UI 시험 |
| `src/components/SubscriptionGuard.tsx` | 69 | PASS (≤200) | W4 가드 및 W3 잠금 화면 |
| `src/components/common/ModuleAccessNotice.tsx` | 50 | PASS (≤200) | W5 읽기 전용/미구매 모듈 배너 및 토스트 |
| `src/components/common/__tests__/subscriptionGuardFlags.ui.test.tsx` | 144 | PASS (≤200) | G1~G5 가드 시험 |
| `src/components/common/__tests__/moduleAccessNotice.ui.test.tsx` | 80 | PASS (≤200) | N1~N3 공용 안내 시험 |
| `src/components/layout/AppRootShell.tsx` | 68 | PASS (≤200) | ModuleAccessNotice 배치 |
| `src/contexts/FeatureFlagContext.tsx` | 148 | PASS (≤200) | modulesReady 플래그 추가 |
| `src/lib/v2/client.ts` | 146 | PASS (≤200) | 403 커스텀 이벤트 디스패치 |
| `src/lib/v2/client.moduleErrors.test.ts` | 86 | PASS (≤200) | E1~E4 오류 이벤트 시험 |

## 2. §0 구현 전 실패 확인 내역 (TDD Red)

구현 착수 전 작성한 7개 신규 시험 파일이 모두 정상적으로 실패(Red)함을 확인하였습니다.

- `src/lib/subscription/modulePurchaseView.test.ts`: `Cannot find module './modulePurchaseView'` (미구현으로 인한 import 실패)
- `src/app/[lang]/settings/billing/components/useBillingPaymentActions.v2.test.ts`: H1, H2, H3, H4, H6, H7, H8, H9 실패 (v2ModulePurchase 미구현으로 인한 Assertion 실패)
- `src/lib/v2/client.moduleErrors.test.ts`: E1, E2, E4 실패 (client.ts의 403 이벤트 미발행으로 인한 호출 0회 Assertion 실패)
- `src/components/common/__tests__/moduleAccessNotice.ui.test.tsx`: `Failed to resolve import "../ModuleAccessNotice"` (미구현으로 인한 import 실패)
- `src/components/common/__tests__/subscriptionGuardFlags.ui.test.tsx`: G1, G2, G3, G5 실패 (W4 가드 미반영으로 인한 Assertion 실패)
- `src/app/[lang]/settings/billing/components/__tests__/moduleLinksBox.ui.test.tsx`: `Failed to resolve import "../ModuleLinksBox"` (미구현으로 인한 import 실패)
- `src/app/[lang]/settings/billing/components/__tests__/modulePurchaseResult.ui.test.tsx`: `Failed to resolve import "../ModulePurchaseResult"` (미구현으로 인한 import 실패)

## 3. verify 단계별 실행 결과 (전체 exit 0)

| 단계 | 명령 | 결과 | 통과 수 |
|---|---|---|---|
| 타입 검사 (기본) | `npx tsc --noEmit -p .` | exit 0 | 0 에러 |
| 타입 검사 (엄격) | `npm run typecheck:strict` | exit 0 | 0 에러 |
| 단위 시험 | `npx vitest run ...` (11개 파일) | exit 0 | 11 passed (78 tests) |
| UI 시험 | `npx vitest run -c vitest.ui.config.mts ...` (29개 파일) | exit 0 | 29 passed (115 tests) |
| 하네스 가드 1 | `node scripts/harness/modal-portal-guard.mjs` | exit 0 | PASS (0 unportaled) |
| 하네스 가드 2 | `node scripts/harness/view-inline-guard.mjs` | exit 0 | PASS (0 violations) |
| 하네스 가드 3 | `node scripts/harness/direct-fetch-ratchet.mjs` | exit 0 | PASS (117 ≤ 129) |
| 하네스 가드 4 | `node scripts/harness/line-guard.mjs` | exit 0 | PASS (200줄 초과 파일 0개) |
| 하네스 가드 5 | `node scripts/harness/kst-guard.mjs` | exit 0 | PASS |
| 하네스 가드 6 | `node scripts/harness/test-collection-guard.mjs` | exit 0 | PASS (미수집 4개 ≤ 기준선 4개) |
| 코드 스타일 | `npm run lint` | exit 0 | errors=0, warnings=206 ≤ max=220 |

### 단위 시험 통과 상세 (11개 파일 78개 테스트)
- `src/lib/subscription/modulePurchaseView.test.ts` (6 passed)
- `src/lib/subscription/moduleLinks.test.ts` (1 passed)
- `src/app/[lang]/settings/billing/components/useBillingPaymentActions.v2.test.ts` (9 passed)
- `src/app/[lang]/settings/billing/components/useBillingPaymentActions.test.ts` (6 passed)
- `src/lib/billing/testing/billing.fix6.test.ts` (2 passed)
- `src/app/[lang]/settings/billing/components/useAutoPayCheckout.test.ts` (9 passed)
- `src/contexts/FeatureFlagContext.demo.test.ts` (5 passed)
- `src/lib/v2/client.moduleErrors.test.ts` (4 passed)
- `src/lib/v2/client.errors.test.ts` (11 passed)
- `src/lib/v2/client.test.ts` (18 passed)
- `src/lib/v2/legacyClient.test.ts` (7 passed)

### UI 시험 통과 상세 (29개 파일 115개 테스트)
- `src/components/common/__tests__/moduleAccessNotice.ui.test.tsx` (3 passed)
- `src/components/common/__tests__/subscriptionGuardFlags.ui.test.tsx` (5 passed)
- `src/components/common/__tests__/w4_shared.ui.test.tsx` (8 passed)
- `src/app/[lang]/settings/billing/components/__tests__/moduleLinksBox.ui.test.tsx` (4 passed)
- `src/app/[lang]/settings/billing/components/__tests__/modulePurchaseResult.ui.test.tsx` (3 passed)
- `src/app/[lang]/settings/billing/__tests__/pgr55_billing_honest.ui.test.tsx` (4 passed)
- `src/app/[lang]/settings/billing/__tests__/w4_subscription.ui.test.tsx` (3 passed)
- `src/app/[lang]/settings/billing/__tests__/w4_refund.ui.test.tsx` (3 passed)
- `src/app/[lang]/billing/__tests__/w4_checkout.ui.test.tsx` (3 passed)
- `src/app/[lang]/billing/__tests__/w4_result.ui.test.tsx` (2 passed)
- `src/components/layout/__tests__/AppRootShellMfaI18n.ui.test.tsx` (1 passed)
- `src/components/sidebar/__tests__/SidebarMenuList.ui.test.tsx` (4 passed)
- `src/lib/v2/**/*.test.ts` / `src/lib/v2/**/*.ui.test.tsx` (모두 통과)

## 4. 남은 막음 표 (Leftover Blocks)

| 파일:줄 | 기다리는 기능 / 사유 |
|---|---|
| 없음 | 모든 필수 요구사항 구현 및 검증 완료 |

## 5. 결론 및 커밋 안내

PLAN.md의 계약에 따라 owns 목록에 포함된 파일들만 수술적으로 생성/수정하였으며, 전체 타입 검사, 단위 시험, UI 시험 및 하네스 게이트들을 exit 0으로 통과 완료하였습니다.
지시에 따라 owns 파일과 PLAN.md만 커밋하고 push는 하지 않습니다.
