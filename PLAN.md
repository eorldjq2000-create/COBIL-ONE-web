---
intent: "PGR65D-MODUI: 모듈 탭에서 켜질 연결을 미리 보여 주고, 모듈 결제를 v2 prepare(modules·일할)로 보내 결제 완료 화면에 지금 켜진 연결을 띄우며, 페이지 가드를 me/flags W4 값으로 바꾸고 403 MODULE_DISABLED·MODULE_READ_ONLY 를 v2 클라이언트 한 곳에서 안내(W3·W5)한다"
risk: high
base: "a009f9a4"
design: "docs/design/module-activation/PRD.md, SPEC.md(하단 '검수 반영 R1~R7' 이 앞 절보다 우선), FLOW.md, WIREFRAME.md — 이번 범위 SPEC F5 + R6(화면 쪽) + WIREFRAME W1·W2·W3·W5 + FLOW A·B2·B5·B7·B8. 이 계약은 PGR65C(rebuild/pgr65c-link 1a9db338) 병합본 위에서 돈다 — base 는 클로드가 C 병합 뒤 채운다"
owns:
  - src/lib/subscription/modulePurchaseView.ts
  - src/lib/subscription/modulePurchaseView.test.ts
  - src/app/[lang]/settings/billing/components/v2ModulePurchase.ts
  - src/app/[lang]/settings/billing/components/useBillingPaymentActions.ts
  - src/app/[lang]/settings/billing/components/useBillingPaymentActions.v2.test.ts
  - src/app/[lang]/settings/billing/components/ModuleLinksBox.tsx
  - src/app/[lang]/settings/billing/components/ModulePurchaseResult.tsx
  - src/app/[lang]/settings/billing/components/tabs/SubscriptionModuleTab.tsx
  - src/app/[lang]/settings/billing/components/BillingPageContent.tsx
  - src/app/[lang]/settings/billing/components/__tests__/moduleLinksBox.ui.test.tsx
  - src/app/[lang]/settings/billing/components/__tests__/modulePurchaseResult.ui.test.tsx
  - src/components/SubscriptionGuard.tsx
  - src/components/common/ModuleAccessNotice.tsx
  - src/components/common/__tests__/subscriptionGuardFlags.ui.test.tsx
  - src/components/common/__tests__/moduleAccessNotice.ui.test.tsx
  - src/components/layout/AppRootShell.tsx
  - src/contexts/FeatureFlagContext.tsx
  - src/lib/v2/client.ts
  - src/lib/v2/client.moduleErrors.test.ts
  - src/app/[lang]/settings/billing/components/useBillingPaymentActions.test.ts
  - src/lib/billing/testing/billing.fix6.test.ts
  - src/app/[lang]/settings/billing/components/useAutoPayCheckout.test.ts
  - src/app/[lang]/settings/billing/components/useAutoPayCheckout.wiring.test.ts
  - src/app/[lang]/settings/billing/__tests__/pgr55_billing_honest.ui.test.tsx
  - src/app/[lang]/settings/billing/__tests__/w4_subscription.ui.test.tsx
  - src/app/[lang]/settings/billing/__tests__/w4_refund.ui.test.tsx
  - src/app/[lang]/billing/__tests__/w4_checkout.ui.test.tsx
  - src/app/[lang]/billing/__tests__/w4_result.ui.test.tsx
  - src/components/common/__tests__/w4_shared.ui.test.tsx
  - src/components/layout/__tests__/AppRootShellMfaI18n.ui.test.tsx
  - src/components/sidebar/__tests__/SidebarMenuList.ui.test.tsx
  - src/contexts/FeatureFlagContext.demo.test.ts
  - src/lib/v2/client.errors.test.ts
  - src/lib/v2/client.test.ts
  - src/lib/v2/legacyClient.test.ts
  - src/lib/subscription/moduleLinks.test.ts
  - REPORT_PGR65D-MODUI.md
owns_source: "클로드 조사(pgr35-all HEAD 7a1f1900 + pgr65c-link 1a9db338). 바뀌는 기존 파일 8개의 import 처(시험 제외): useBillingPaymentActions 는 src/app/[lang]/settings/billing/components/BillingPageContent.tsx:13, src/app/[lang]/billing/components/BillingSettingsContent.tsx:11(호출 :46 — serverRights 를 넘기지 않으므로 옛 경로 그대로, 수정 안 함). SubscriptionModuleTab 은 BillingPageContent.tsx:15 하나. BillingPageContent 의 import 처는 없음(grep 결과 0 — 페이지가 동적 로드). AppRootShell 은 src/app/[lang]/layout.tsx:10. SubscriptionGuard 는 props 타입(SubscriptionGuard.tsx:10-14)을 바꾸지 않으므로 아래 64곳은 수정하지 않는다 — grep -rn components/SubscriptionGuard src(시험 제외), 경로는 src/app/[lang]/ 아래: ai-governance/page.tsx:2, approval/enterprise/page.tsx:2, approval/page.tsx:2, collaboration/assets/page.tsx:4, collaboration/components/CollaborationContent.tsx:4, collaboration/documents/page.tsx:4, collaboration/helpdesk/page.tsx:4, collaboration/projects/page.tsx:4, collaboration/rental/page.tsx:2, dashboard/security/page.tsx:2, finance/aging/page.tsx:2, finance/analytics/page.tsx:5, finance/bank/components/BankContent.tsx:4, finance/budget/page.tsx:2, finance/cards/components/CardsContent.tsx:4, finance/expenses/page.tsx:2, finance/fixed-assets/page.tsx:2, finance/general-ledger/page.tsx:2, finance/journal-entries/components/JournalEntriesContent.tsx:6, finance/page.tsx:2, finance/tax-finance/page.tsx:2, finance/treasury/page.tsx:2, finance/vat/components/VatContent.tsx:6, finance/year-close/page.tsx:2, hr/components/HrClientWrapper.tsx:4, hr/contracts/page.tsx:2, hr/evaluation/page.tsx:2, hr/insurances/page.tsx:2, hr/mbo/page.tsx:2, hr/recruiting/logs/page.tsx:2, hr/recruiting/page.tsx:2, hr/year-end/page.tsx:2, mobile/approval/page.tsx:2, orders/estimates/page.tsx:2, orders/imports/page.tsx:4, orders/inbound/inspect/page.tsx:2, orders/inbound/page.tsx:2, orders/page.tsx:2, orders/purchase-orders/page.tsx:2, orders/quality-claims/page.tsx:2, orders/request/page.tsx:2, orders/returns/page.tsx:2, orders/sales-orders/page.tsx:2, orders/shipments/page.tsx:2, orders/trade-docs/lc/page.tsx:6, orders/trade-docs/page.tsx:6, orders/trade-docs/[id]/page.tsx:7, production/bom/page.tsx:2, production/components/ProductionClientWrapper.tsx:4, production/crp/page.tsx:2, production/equipment/page.tsx:2, production/forecast/page.tsx:2, production/mps/page.tsx:2, production/mrp/page.tsx:2, production/qc/certifications/page.tsx:2, production/qc/page.tsx:2, production/routing/page.tsx:2, production/shadow-tracker/page.tsx:2, production/shifts/page.tsx:2, sales/[[...slug]]/page.tsx:2, scm/page.tsx:2, settings/compliance/page.tsx:2, settings/compliance/worm/page.tsx:2, warehouse/[[...slug]]/page.tsx:2. FeatureFlagContext 는 FeatureFlagState 에 칸 1개(modulesReady)만 더하고 기존 칸은 그대로라 import 처 23곳 수정 없음 — src/app/[lang]/(dashboard)/analytics/useAnalyticsData.ts:4, src/app/[lang]/billing/components/BillingSettingsContent.tsx:6, src/app/[lang]/dashboard/components/DashboardContent.tsx:10, src/app/[lang]/finance/components/FinanceClientWrapper.tsx:5, src/app/[lang]/hr/components/HrClientWrapper.tsx:7, src/app/[lang]/production/components/ProductionClientWrapper.tsx:12, src/app/[lang]/scm/components/ScmDashboardContent.tsx:7, src/app/[lang]/settings/billing/components/BillingPageContent.tsx:6, src/app/[lang]/settings/billing/components/useAutoPayCheckout.ts:7, src/components/billing/AutoPayStatus.tsx:4, src/components/billing/CheckoutConsentBox.tsx:5, src/components/common/DemoBadge.tsx:4, src/components/DashboardCalendar.tsx:8, src/components/layout/AppRootShell.tsx:7, src/components/production/frames/ProductionDashboardFrame.tsx:14, src/components/sales/SalesClientWrapper.tsx:19, src/components/sidebar/SidebarMenuList.tsx:8, src/hooks/useApprovalDashboard.ts:8, src/hooks/useFinanceDashboard.ts:8, src/hooks/useHrDashboard.ts:6, src/hooks/useMydbDashboard.ts:4, src/hooks/useProduction.ts:8, src/hooks/useSalesDashboard.ts:6. src/lib/v2/client.ts 는 import 처 145곳(grep -rl @/lib/v2/client src, 시험 제외)이지만 v2Fetch·v2Mutate 의 시그니처·반환·throw 는 그대로이고 throw 직전에 window 이벤트만 더하므로 호출부 수정 없음."
tests_checked: "바뀌는 파일을 import·렌더하는 기존 시험: useBillingPaymentActions.test.ts(:126 이 serverRights 없는 호출에서 옛 /api/portone/prepare-subscription 을 단언 — 그대로 통과해야 한다), billing.fix6.test.ts(:131,:178 훅 호출, serverRights 없음), w4_shared.ui.test.tsx(:4 진짜 SubscriptionGuard 렌더, FeatureFlag 제공자 없음 → 기본 컨텍스트라 modulesReady false → 옛 판정 그대로), AppRootShellMfaI18n.ui.test.tsx(:93 AppRootShell 렌더, sonner 를 Toaster 만 있는 목으로 둠 :86-88), client.errors.test.ts·client.test.ts·legacyClient.test.ts(v2Fetch), FeatureFlagContext.demo.test.ts, SidebarMenuList.ui.test.tsx(useFeatureFlags), w4_checkout.ui.test.tsx·w4_result.ui.test.tsx(BillingSettingsContent 가 같은 훅 사용), pgr55_billing_honest.ui.test.tsx·w4_subscription.ui.test.tsx·w4_refund.ui.test.tsx(설정 결제 화면), moduleLinks.test.ts(PGR65C, 읽기만). SubscriptionGuard 를 vi.mock 으로 대체하는 시험 6개(collaboration.ui, imports.ui, lc.ui, trade-doc-detail.ui, trade-docs.ui, trade-realtime.ui)는 진짜 가드를 타지 않아 영향 없음. 전부 수정 금지, verify 포함."
verify: npx tsc --noEmit -p . && npm run typecheck:strict && npx vitest run src/lib/subscription/modulePurchaseView.test.ts src/lib/subscription/moduleLinks.test.ts settings/billing/components/useBillingPaymentActions.v2.test.ts settings/billing/components/useBillingPaymentActions.test.ts src/lib/billing/testing/billing.fix6.test.ts settings/billing/components/useAutoPayCheckout src/contexts/FeatureFlagContext.demo.test.ts src/lib/v2/client.moduleErrors.test.ts src/lib/v2/client.errors.test.ts src/lib/v2/client.test.ts src/lib/v2/legacyClient.test.ts && npx vitest run -c vitest.ui.config.mts src/components/common/__tests__ settings/billing/components/__tests__ settings/billing/__tests__ billing/__tests__/w4_checkout billing/__tests__/w4_result src/components/layout/__tests__/AppRootShellMfaI18n src/components/sidebar/__tests__/SidebarMenuList src/lib/v2 && node scripts/harness/modal-portal-guard.mjs && node scripts/harness/view-inline-guard.mjs && node scripts/harness/direct-fetch-ratchet.mjs && node scripts/harness/line-guard.mjs && node scripts/harness/kst-guard.mjs && node scripts/harness/test-collection-guard.mjs && npm run lint
attempt: 1
open:
  - "me/flags 는 access_mode 를 돌려주지 않는다(src/server/modules/readModules.ts:45-47 readCompanyModules 가 module_id, enabled 만 SELECT, src/server/auth/readFeatureFlags.ts:10,15,20 이 그대로 modules 로 반환). R6 의 'me/flags 가 access_mode 를 함께 돌려준다'는 서버 미구현 — 이번 계약은 서버 수정 금지라 W5 배너는 403 MODULE_READ_ONLY 이벤트로만 켠다. 다음 서버 계약 후보: readFeatureFlags 반환에 readOnly: boolean(늘 켜짐 밖 행 중 access_mode='READ_ONLY' 가 하나라도 있으면 true) 추가 → FeatureFlagContext 가 받아 배너를 페이지 진입 때부터 띄운다"
  - "v2 prepare 입력(src/server/billing/schemas.ts:4-17)에 쿠폰·애드온·추가 좌석·자동결제 칸이 없다 → 이번 계약은 그 넷 중 하나라도 걸리면 옛 /api/portone/prepare-subscription 경로를 그대로 탄다(§3-1 canUseV2ModulePurchase). v2 쪽 쿠폰·애드온·좌석·빌링키 결제는 서버 계약 후보"
  - "WIREFRAME W1 의 [결제하기] 비활성(금액 0원·보유와 같음)과 견적 스켈레톤, W4 skippedLinks 토스트는 이번 범위 밖 — 금액은 지금처럼 화면 계산(BillingPageContent.tsx:109)으로 보이고, 실제 금액은 v2 prepare 응답 amountKrw 로 확인 창에서 보여 준다(§3-2 7번). skippedLinks 는 응답 본문 위치가 화면마다 달라(src/server/logistics/w4/shipment.ts:101,189, src/server/logistics/w4/directShipment.ts:127) 화면별 계약으로 넘긴다"
  - "rights 응답(src/server/billing/profile.ts:72-82)에 planVersionId 가 없어 화면이 GET /api/v2/r/subscriptions/<id> 를 한 번 더 부른다(§3-2 4번). 서버 계약 때 profile 반환에 planVersionId 를 넣으면 이 호출을 뺀다"
---

# PGR65D-MODUI 모듈 구매 화면 — 연결 안내·v2 결제·가드·읽기 전용 안내

## 확정 사실 (클로드 조사 끝 — 다시 조사하지 마라)
- 이 계약은 PGR65C 병합본 위에서 돈다. C 가 만든 `src/lib/subscription/moduleLinks.ts`(C 레인 1a9db338): `SALES_MODULE_W4`(:3-12, core→I,G,D / scm→L,T / production→N / sales→S,P,U / finance→F / hr→H / approval→A / qms→Q), `ALWAYS_ON_W4`(:14), `type LinkId = 'L1'..'L4'`(:16), `MODULE_LINKS`(:18-23, 순서 L1 sales+scm '주문→출하 자동 연결' / L2 scm+finance '출하→매출 전표 자동 연결' / L3 approval+sales '결재→발주 자동 연결' / L4 production+sales '자재 부족→구매요청 연결', 칸 이름 `labelKey`). 이 파일은 읽기만 한다.
- me/flags 응답 모양: `src/app/api/v2/me/flags/route.ts:19-21` 이 `readFeatureFlags` 결과를 그대로 JSON 으로 준다 → `src/server/auth/readFeatureFlags.ts:15,20` `{ flags, status: 'absent'|'configured', modules }`. `modules` = `readCompanyModules`(`src/server/modules/readModules.ts:39-69`)의 `Record<W4ModuleId, boolean>` 18칸(행 없음=false, 늘 켜짐 C·B·Z·X·AD=true). SELECT 는 `module_id, enabled` 뿐(`:45-47`) — **access_mode 는 응답에 없다**(open 1). PGR65C 는 me/flags·readModules 를 바꾸지 않았다(C 의 변경 파일 20개에 없음).
- 서버 모듈 오류(PGR65B): `src/server/modules/checkModule.ts:25-27` 403 `MODULE_DISABLED`('비활성화된 모듈입니다'), `:28-30` READ_ONLY 이고 GET·HEAD 가 아니면 403 `MODULE_READ_ONLY`('읽기 전용 모듈입니다'), `src/server/modules/assertRouteModules.ts:18,34` 403 `MODULE_UNMAPPED`. 연결 꺼짐은 409 `LINK_DISABLED`(C `src/server/modules/hasModules.ts:31`). 응답 본문은 `{ error: { code, message } }` → 클라이언트 `src/lib/v2/errors.ts:17-27` responseError 가 `V2Error(status, code, message)` 로 만든다.
- v2 클라이언트 오류 처리 한 곳: `src/lib/v2/client.ts:100-107`(`!response.ok` → responseError → 403 MFA_REQUIRED 면 `window.dispatchEvent(new CustomEvent('cobil:mfa-required'))`(:102-104) → throw). 이벤트 수신 본보기 `src/contexts/AuthContext.tsx:54-57`. `v2Mutate`(:130-142)는 v2Fetch 를 부르고 403 은 재시도하지 않는다(:138). 메서드는 `:63` `method` 변수, 경로는 `:49` `url.pathname`.
- FeatureFlagContext(`src/contexts/FeatureFlagContext.tsx`): 응답 스키마 `:30-38`(modules optional), 폴링 `:75-106`(성공 `:85-91` setState, 실패 `:92-99` 기본값), 값 `:116-131`, `isModuleEnabled` 는 모르는 id 를 true 로 본다(`:125-129`). 제공자 없을 때 기본값 `defaultState`(`:18-28`).
- SubscriptionGuard(`src/components/SubscriptionGuard.tsx`, 46줄): props `:10-14`, 옛 판정 `subscribed`(`:21-26`, appUser.activeModules + subscriptionStatus), `assigned`(`:27-31`, moduleAccess), 막힘 화면 `:36-44`(링크는 isBillingAdmin 일 때만, 경로 `/${lang === 'JP' ? 'ja' : lang.toLowerCase()}/settings/billing`).
- 결제 훅 `src/app/[lang]/settings/billing/components/useBillingPaymentActions.ts`(190줄): 옵션 타입 `:17-26`, 구조분해 `:35-38`, `requestCardPayment` `:61-69`, `handleSubscribe` `:71-161` — 가격 무효 `:75`, 동의 `:76-79`, 좌석 `:81`, 시도 키 `:82-83`, 크레딧(최종 0원) `:85-97`, `activeCoupon` `:99`, 옛 본문 `:100-107`, **옛 준비 호출 `:108` `apiFetch('/api/portone/prepare-subscription', ...)`**, 옛 오류 `:114-127`, 자동결제 `:139-142`, 카드 `:144`, **옛 확정 `:147` `/api/portone/verify`**, 성공 뒤 1.5초 새로고침 `:151`.
- v2 결제 준비 `src/app/api/v2/billing/payments/prepare/route.ts:5-13`(POST, 201). 입력 = `quoteInputSchema`(`src/server/billing/payments/schemas.ts:4` → `src/server/billing/schemas.ts:4-17`): `planVersionId`(uuid), `seats`(정수 ≥1), `startsOn`·`endsOn`('YYYY-MM-DD'), `modules`(MODULE_IDS 8개 중, 1~8개, 선택), `prorate`(boolean, 선택), `.strict()`. 반환 `src/server/billing/payments/prepare.ts:91-98` `{ paymentId, storeId, amountKrw: string(부가세 포함 합계), currency: 'KRW', expiresAt, orderName }`. 400 `PAYMENT_NOT_REQUIRED`(:26-28), 409 `SUBSCRIPTION_REQUIRED`(:37-39), 일할 거부는 400 `QUOTE_UNAVAILABLE`(PGR65A moduleQuote.ts, 메시지 한국어). `defineRoute` 는 handler 반환값을 감싸지 않고 그대로 JSON 으로 준다(`src/server/http/defineRoute.ts:160-163`).
- 일할 규칙(PGR65A): `prorate: true` 는 활성(ACTIVE) 구독에서 `startsOn` = 오늘(KST), `endsOn` = 구독 ends_on, `modules` = 보유 전체 + 추가분(보유를 빼면 400), 새로 추가가 하나도 없으면 400. prorate 가 없는 결제가 PAID 되면 구독의 plan·starts_on·ends_on 을 그 결제 기간으로 덮어쓴다. 갱신 기간 규칙은 `src/server/billing/autopay/renewal.ts:67-70`(시작일 + 1개월 − 1일, PG 날짜 연산 = 말일 보정).
- v2 결제 확정 `src/app/api/v2/billing/payments/verify/route.ts:5-12` 본문 `{ paymentId }` → `confirmPayment` 반환 `{ status: 'PAID'|'PENDING'|'FAILED', ... }`(`src/server/billing/payments/confirm.ts:49-113`). 개통(W4 행·entitlement)은 PAID 와 같은 트랜잭션(PGR65A).
- 보유 정보: `useBillingPricing`(`src/app/[lang]/settings/billing/components/useBillingPricing.ts:43-53`)이 companyId 없이 `v2Fetch('/api/v2/billing/rights')` 를 부르고 `serverRights` 로 돌려준다(`:99`). 모양 `src/server/billing/rights.ts:35-44` `{ subscription, modules, ... }`, subscription = `src/server/billing/profile.ts:72-82` `{ id, status, planCode, startsOn, endsOn, paymentStatus, maxStaff, maxLists, modules }` — **planVersionId 없음**(open 4). status 는 ends_on 이 지났으면 'EXPIRED'(`:44-45`). modules 는 feature_code 별 `{ status: 'ACTIVE'|'TRIAL'|'EXPIRED', expiresAt }`(`:55-69`).
- 구독 행 읽기: 자원 `subscriptions`(`src/server/resources/domains/subscription_ai_portal_billing.ts:38-60`) listColumns 에 `plan_version_id` 가 있고, `GET /api/v2/r/subscriptions/<uuid>`(`src/app/api/v2/r/[resource]/[id]/route.ts:13-`)가 행 하나를 준다. 클라이언트 경로는 `resourcePath('subscriptions', id)`(`src/lib/v2/client.ts:114-117`).
- 화면 파일: `BillingPageContent.tsx` **198줄**(구조분해 `:38-39`, 훅 호출 `:112-115`, 탭 `:159-177`), `tabs/SubscriptionModuleTab.tsx` 180줄(props `:14-38`, 구조분해 `:41-45`, 왼쪽 열 `:91`, 카드 map `:98-141`, 배지 `:120-121`, 목록 끝 `:142`, 애드온 `:144-154`). `AppRootShell.tsx:44` `<DemoBadge />`.
- 모듈 이름: `getCatalogModule(id)`(`src/lib/subscription/moduleCatalog.ts` 의 export, MODULE_CATALOG `:20-29`), 화면 표시 본보기 `t(m.nameKey) !== m.nameKey ? t(m.nameKey) : m.name`(SubscriptionModuleTab.tsx:119). scm 이름 '스마트 SCM & 물류', 설명 'B2B 숏츠형 물류 뷰어, 수불 관리, 타임라인'. MODULE_IDS 순서 core, scm, production, sales, finance, hr, approval, qms(`:63`).
- KST 날짜: `toKstDateString()`(`src/lib/kst.ts:35`).
- 하네스: line-guard 는 src 의 200줄 초과 파일 **개수** 래칫(`scripts/harness/line-guard.mjs:18,41-56`) → 바꾸거나 만드는 파일(시험 포함)은 전부 200줄 이하. kst-guard 는 timeZone 없는 toLocale 계열 서식 함수 호출과 9*60*60*1000 리터럴을 센다(`scripts/harness/kst-guard.mjs:24-34`) — 금액 서식은 `new Intl.NumberFormat('ko-KR').format(n)`. modal-portal-guard 는 portal 밖 `fixed` + `inset-0`/세로 꽉 채움 클래스를 잡는다 → 배너는 `sticky top-0`. direct-fetch-ratchet 은 새 `fetch(` 호출을 잡는다 → v2Fetch 만 쓴다.
- 시험 수집: `vitest.ui.config.mts` include = `src/lib/v2/**/*.test.ts`, `src/lib/v2/**/*.ui.test.tsx`, `src/hooks/v2/**/*.test.ts`, `src/app/**/hr/contracts/**/*.test.tsx`, `src/app/**/__tests__/*.ui.test.tsx`, `src/components/**/__tests__/*.ui.test.tsx`(jsdom). 기본 `vitest.config.mts` = `src/**/*.test.ts`(node). 그래서 `.ui.test.tsx` 는 반드시 `__tests__/` 안에, jsdom 이 필요한 `.test.ts` 는 첫 줄 `// @vitest-environment jsdom`(본보기 `src/lib/v2/client.errors.test.ts:1`, 시험 도구 `src/lib/v2/__tests__/fixtures.ts` 의 `fakeAuth`·`jsonResponse`, `setAuthProviderForTest` `src/lib/v2/auth`).
- 기존 훅 시험 본보기 `src/app/[lang]/settings/billing/components/useBillingPaymentActions.test.ts:1-48`(sonner·FeatureFlagContext·react useRef 목, `globalThis.window` 직접 대입) — 훅을 React 밖에서 부르므로 **훅 안에 useState·useEffect 를 새로 넣지 마라**.

## §0 할 일 1번: 실패하는 시험부터
아래 시험 6개 파일(각 200줄 이하)을 먼저 쓰고, §1 전에 돌려서 전부 실패(모듈 없음 포함)하는 것을 보고서에 적는다. 이름은 그대로 `it('<이름> ...')` 앞머리에 쓴다.

### 파일 1 `src/lib/subscription/modulePurchaseView.test.ts` (새, node)
| 이름 | 입력 | 기대 |
|---|---|---|
| V1 | `ownedModuleIds({ core: { status: 'ACTIVE' }, sales: { status: 'TRIAL' }, scm: { status: 'EXPIRED' }, addon_bank: { status: 'ACTIVE' }, hr: 'ACTIVE' })`, `ownedModuleIds(undefined)`, `ownedModuleIds(null)` | 첫째 `toEqual(['core','sales','hr'])`(MODULE_IDS 순서, EXPIRED·애드온 제외, 문자열 상태도 읽음). 뒤 둘은 `[]` |
| V2 | `selectedModuleIds({ scm: true, sales: 2, finance: false, addon_bank: true })`, `selectedModuleIds({})` | `['core','scm','sales']`, `['core']`(core 는 늘 포함) |
| V3 | `previewLinks(['core','sales'], ['core','sales','scm'])` | `willEnable.map(l => l.id)` = `['L1']`, `oneMore.map(l => [l.id, l.missing])` = `[['L2','finance'],['L3','approval'],['L4','production']]` |
| V4 | `previewLinks(['core','sales','scm'], ['core','sales','scm'])`, `previewLinks(['core'], ['core'])` | 앞: willEnable `[]`, oneMore id `['L2','L3','L4']`. 뒤: willEnable `[]`, oneMore `[]` |
| V5 | `newlyEnabledLinks(['core','scm'], ['core','scm','finance','sales'])`, `newlyEnabledLinks(['core','sales'], ['core','sales'])` | `['L1','L2']`, `[]` |
| V6 | `nextMonthEnd('2026-11-12')`, `('2027-01-31')`, `('2026-12-01')`, `('2028-01-30')`, `('2027-01-30')` | `'2026-12-11'`, `'2027-02-27'`, `'2026-12-31'`, `'2028-02-28'`, `'2027-02-27'` |

### 파일 2 `src/app/[lang]/settings/billing/components/useBillingPaymentActions.v2.test.ts` (새, node)
셋업은 `useBillingPaymentActions.test.ts:1-48` 을 그대로 본뜨되 다음을 더한다: sonner 목에 `info: vi.fn()`, `vi.mock('@/lib/v2/client', () => ({ v2Fetch: mocks.v2Fetch, resourcePath: (r: string, id: string) => \`/api/v2/r/${r}/${id}\`, V2Error: class V2Error extends Error { constructor(public status: number, public code: string, message?: string) { super(message ?? code) } } }))`, `vi.mock('@/lib/kst', async (orig) => ({ ...(await orig<typeof import('@/lib/kst')>()), toKstDateString: () => '2026-11-12' }))`. window 에 `confirm: mocks.confirm`(기본 true), `sessionStorage: { setItem: mocks.setItem }`, `location.reload`. 기본 옵션 = 기존 defaultOptions + `agreePenalty: { agreed: true, buyer: { is_business: false } }`, `subscriptionTotal: { appliedCredits: 0, finalPrice: 20000, invalid: false }`, `serverRights: R_ACTIVE`. `R_ACTIVE = { subscription: { id: 'sub-1', status: 'ACTIVE', startsOn: '2026-11-01', endsOn: '2026-11-30' }, modules: { core: { status: 'ACTIVE' }, sales: { status: 'ACTIVE' } } }`. v2Fetch 목은 경로로 응답: `/api/v2/r/subscriptions/sub-1` → `{ id: 'sub-1', plan_version_id: 'pv-1' }`, `/api/v2/billing/payments/prepare` → `{ paymentId: 'cbl_1', amountKrw: '8800', orderName: '구독 2026-11-12~2026-11-30' }`, `/api/v2/billing/payments/verify` → `{ status: 'PAID' }`. requestPayment 는 `{}` 로 resolve.

| 이름 | 입력 | 기대 |
|---|---|---|
| H1 일할 추가 | selectedModules `{ core: true, sales: true, scm: true }`, handleSubscribe() | `mocks.apiFetch` 호출 0. v2Fetch 호출 경로 순서 `['/api/v2/r/subscriptions/sub-1','/api/v2/billing/payments/prepare','/api/v2/billing/payments/verify']`. prepare 호출의 init.method `'POST'`, `JSON.parse(init.body)` toEqual `{ planVersionId: 'pv-1', seats: 1, startsOn: '2026-11-12', endsOn: '2026-11-30', modules: ['core','scm','sales'], prorate: true }`. confirm 1회. requestPayment 1회, 인자 paymentId `'cbl_1'`, totalAmount `8800`, orderName `'구독 2026-11-12~2026-11-30'`. verify 본문 `{ paymentId: 'cbl_1' }`. `mocks.setItem` 가 `('cobil_module_purchase_result', JSON.stringify({ modules: ['scm'], links: ['L1'] }))` 로 1회. toast.success 1회 |
| H2 정지 뒤 재결제 | serverRights.subscription.status `'SUSPENDED'`, selectedModules `{ core: true, sales: true }` | prepare 본문 toEqual `{ planVersionId: 'pv-1', seats: 1, startsOn: '2026-11-12', endsOn: '2026-12-11', modules: ['core','sales'] }`(prorate 키 없음). setItem 값 `{ modules: [], links: [] }` |
| H3 기간 중 빼기 | ACTIVE, selectedModules `{ core: true, scm: true }`(sales 뺌) | toast.error `'구독 기간 중에는 모듈·좌석을 줄일 수 없습니다. 만료일 이후 갱신 때 변경해 주세요.'`. v2Fetch·requestPayment·apiFetch 호출 0 |
| H4 추가 없음 | ACTIVE, selectedModules `{ core: true, sales: true }` | toast.error `'새로 추가할 모듈을 선택해 주세요.'`. v2Fetch·requestPayment 호출 0 |
| H5 옛 경로 유지 | ① serverRights 없음 ② couponCode 인자 `'C1'` ③ agreePenalty.payMethod `'auto'` ④ extraSeats `{ scm: 2 }` + selectedModules `{ core: true, sales: true, scm: true }` ⑤ selectedModules 에 `addon_bank: true` 추가 — 각각 apiFetch 목은 `{ ok: false, status: 500, json: async () => ({ error: 'X' }) }` | 다섯 경우 모두 `mocks.apiFetch.mock.calls[0][0]` === `'/api/portone/prepare-subscription'`, v2Fetch 호출 0 |
| H6 준비 거부 | prepare 가 `new V2Error(400, 'QUOTE_UNAVAILABLE', '일할 계산 기간은 현재 구독 기간 안이어야 합니다')` 로 reject | toast.error `'일할 계산 기간은 현재 구독 기간 안이어야 합니다'`. requestPayment 0, verify 호출 0 |
| H7 확정 상태 | ① verify → `{ status: 'PENDING' }` ② verify → `{ status: 'FAILED' }` ③ verify reject `new Error('net')` | ① toast.info `'결제를 확인하고 있어요. 잠시 후 새로고침해 주세요.'`, setItem 0 ② toast.error `'결제가 승인되지 않았습니다.'`, setItem 0 ③ toast.error `'결제 확인에 실패했습니다. 잠시 후 새로고침해 주세요.'`, setItem 0 |
| H8 확인 취소 | confirm → false | requestPayment 0, verify 호출 0. confirm 인자 문자열에 `'8,800'` 포함 |
| H9 카드 실패 | requestPayment → `{ code: 'FAILURE_TYPE_PG', message: '한도 초과' }` | toast.error `'결제 실패: 한도 초과'`, verify 호출 0 |

### 파일 3 `src/lib/v2/client.moduleErrors.test.ts` (새, 첫 줄 `// @vitest-environment jsdom`)
셋업은 `src/lib/v2/client.errors.test.ts:1-15` 그대로(fakeAuth, setAuthProviderForTest, fetch stub). 각 시험에서 `window.addEventListener('cobil:module-disabled', onDisabled)`, `('cobil:module-read-only', onReadOnly)`, afterEach 에서 제거.

| 이름 | 입력 | 기대 |
|---|---|---|
| E1 | fetch → `jsonResponse({ error: { code: 'MODULE_DISABLED', message: '비활성화된 모듈입니다' } }, 403)`, `v2Fetch('/api/v2/shipments')` | rejects `{ status: 403, code: 'MODULE_DISABLED' }`. onDisabled 1회, `event.detail` toEqual `{ path: '/api/v2/shipments', method: 'GET' }`. onReadOnly 0 |
| E2 | 403 `MODULE_READ_ONLY`, `v2Fetch('/api/v2/shipments', { method: 'POST', body: '{}' })` | rejects code `'MODULE_READ_ONLY'`. onReadOnly 1회, detail.method `'POST'`. onDisabled 0 |
| E3 | ① 403 `BRANCH_FORBIDDEN` ② 409 `LINK_DISABLED` ③ 403 `MODULE_UNMAPPED` | 세 경우 모두 onDisabled 0, onReadOnly 0, 원래 code 로 reject |
| E4 | 403 `MODULE_READ_ONLY`, `v2Mutate('/api/v2/shipments', { body: '{}' })` | onReadOnly 정확히 1회, fetch 호출 1회 |

### 파일 4 `src/components/common/__tests__/moduleAccessNotice.ui.test.tsx` (새)
목: `@/contexts/LanguageContext` → `useLanguage: () => ({ t: (k: string) => k, lang: 'KO' })`, `sonner` → `toast: { error: vi.fn() }`.

| 이름 | 입력 | 기대 |
|---|---|---|
| N1 | `render(<ModuleAccessNotice />)` 뒤 `act(() => window.dispatchEvent(new CustomEvent('cobil:module-read-only', { detail: { path: '/api/v2/shipments', method: 'POST' } })))` | 처음엔 `queryByTestId('module-read-only-banner')` null. 이벤트 뒤 배너 있음, 문구 `'결제가 정지되어 조회만 가능해요'`, `getByRole('link', { name: '결제 화면' })` href `'/ko/settings/billing'`, 배너 className 에 `'sticky'` 포함·`'fixed'` 미포함. toast.error 가 `'결제가 정지되어 조회만 가능해요.'` 로 1회 |
| N2 | `cobil:module-disabled` 이벤트 | toast.error 가 `('이 기능은 사용 중인 모듈에 포함되어 있지 않아요.', expect.objectContaining({ action: expect.objectContaining({ label: '모듈 보기' }) }))` 로 1회. 배너 없음 |
| N3 | unmount 뒤 두 이벤트 | toast.error 호출 0 |

### 파일 5 `src/components/common/__tests__/subscriptionGuardFlags.ui.test.tsx` (새)
목: `@/contexts/AuthContext` → `useAuth: () => ({ appUser: mockUser, loading: false })`, `@/contexts/LanguageContext` → `{ t: k => k, lang: 'KO' }`, `@/contexts/FeatureFlagContext` → `useFeatureFlags: () => mockFlags`. W4 18칸 도우미 `w4(on: string[])` = 18개 id 를 false 로 두고 on 과 C·B·Z·X·AD 만 true.

| 이름 | 입력 | 기대 |
|---|---|---|
| G1 W4 켜짐 우선 | mockFlags `{ modulesReady: true, modules: w4(['L','T']) }`, mockUser `{ role: 'master', subscriptionStatus: 'SUSPENDED', activeModules: {} }`, `<SubscriptionGuard moduleId="scm"><div data-testid="c" /></SubscriptionGuard>` | `getByTestId('c')` 있음 |
| G2 W4 꺼짐 = W3 | mockFlags `{ modulesReady: true, modules: w4(['L']) }`(T 꺼짐), mockUser `{ role: 'master', subscriptionStatus: 'ACTIVE', activeModules: { scm: { status: 'ACTIVE', expiresAt: '2099-12-31' } }, moduleAccess: ['scm'] }` | `queryByTestId('c')` null. `getByTestId('module-locked')` 있음, 문구 `'이 기능은 스마트 SCM & 물류 모듈에 포함돼요'`, `'B2B 숏츠형 물류 뷰어, 수불 관리, 타임라인'`, `getByRole('link', { name: '모듈 보기' })` href `'/ko/settings/billing'` |
| G3 배정 없음 | G1 의 flags, mockUser 에 `moduleAccess: ['sales']` | 'c' 없음, `'auth.moduleNotAssigned'` 문구 |
| G4 flags 준비 전 = 옛 판정 | mockFlags `{ modulesReady: false, modules: {} }`, ① mockUser `{ subscriptionStatus: 'ACTIVE', activeModules: { scm: { status: 'ACTIVE', expiresAt: '2099-12-31' } }, moduleAccess: ['scm'] }` ② mockUser `{ subscriptionStatus: 'ACTIVE', activeModules: {} }` | ① 'c' 있음 ② 'c' 없음 + `'auth.subscriptionRequired'`, `queryByTestId('module-locked')` null |
| G5 feature·차단 | ① flags `{ modulesReady: true, modules: w4(['S','P','U']) }`, mockUser `{ role: 'master', activeModules: {} }`, `<SubscriptionGuard feature="purchase">` ② ①에 mockUser.is_blocked = true ③ flags `{ modulesReady: true, modules: w4([]) }`, `moduleId="addon_bank"`, mockUser `{ subscriptionStatus: 'ACTIVE', activeModules: { addon_bank: { status: 'ACTIVE', expiresAt: '2099-12-31' } } }` | ① 'c' 있음(purchase = sales·scm 중 sales 충족) ② 'c' 없음 ③ 'c' 있음(애드온은 W4 대응이 없어 옛 판정) |

### 파일 6 `src/app/[lang]/settings/billing/components/__tests__/moduleLinksBox.ui.test.tsx` (새)
목: `@/lib/apiClient` → `useApiClient: () => vi.fn()`, `'../BillingSummaryCard'` → `{ BillingSummaryCard: () => null }`, `'../CouponInput'` → `{ CouponInput: () => null }`, `'@/components/billing/AddonSubscriptionCard'` → `{ AddonSubscriptionCard: () => null }`, `'../ModulePurchaseResult'` → `{ ModulePurchaseResult: () => null }`, `sonner` → `toast: { error: vi.fn(), success: vi.fn(), info: vi.fn() }`.

| 이름 | 입력 | 기대 |
|---|---|---|
| B1 | `<ModuleLinksBox owned={['core','sales']} selected={{ core: true, sales: true, scm: true }} t={k => k} />` | 제목 `'함께 쓰면 자동으로 연결돼요'`. `within(getByTestId('links-will-enable'))` 에 `'이번 구매로 켜지는 연결'`, `'주문→출하 자동 연결'`, `'영업 & 구매 사이클'`, `'스마트 SCM & 물류'`. `within(getByTestId('links-one-more'))` 에 `'하나만 더 사면 켜지는 연결'`, `'출하→매출 전표 자동 연결'`, `'스마트 회계 & 세무 모듈을 추가하면'` |
| B2 | owned `['core']`, selected `{ core: true }` | `queryByTestId('module-links-box')` null |
| B3 | owned `['core','sales','scm']`, selected 같음 | `queryByTestId('links-will-enable')` null, `links-one-more` 있음 |
| B4 | `<SubscriptionModuleTab ... serverRights={{ modules: { core: { status: 'ACTIVE' }, sales: { status: 'ACTIVE' } } }} selectedModules={{ core: true, sales: true, scm: true }} modules={[core, sales, scm] as any} .../>`(나머지 props 는 `subscriptionTotal: { basePrice: 0, discountRate: 0, discountAmount: 0, appliedCredits: 0, finalPrice: 0, invalid: false }`, `serviceCredits: 0`, `agreePenalty: false`, 함수는 `vi.fn()`, `formatCurrency: String`, `t: k => k`; 모듈 객체는 `{ id, name, nameKey: id, desc: '', descKey: id, price: 1000, required: id === 'core' }`) | `getByTestId('module-links-box')` 있음. `getByTestId('module-card-sales')` 안에 `'사용 중'` 있음, `module-card-scm` 안에는 없음, `module-card-core` 안에는 없음(필수 배지만) |

### 파일 7 `src/app/[lang]/settings/billing/components/__tests__/modulePurchaseResult.ui.test.tsx` (새)
목: `@/contexts/LanguageContext` → `{ t: k => k, lang: 'KO' }`. beforeEach `sessionStorage.clear()`.

| 이름 | 입력 | 기대 |
|---|---|---|
| R1 | `sessionStorage.setItem('cobil_module_purchase_result', JSON.stringify({ modules: ['scm'], links: ['L1'] }))` 뒤 `render(<ModulePurchaseResult />)` | `findByText('스마트 SCM & 물류 모듈이 열렸어요')`, `'지금 켜진 연결'`, `'주문→출하 자동 연결'`. `getByRole('link', { name: '해당 메뉴로' })` href `'/ko/scm'`. 렌더 뒤 `sessionStorage.getItem('cobil_module_purchase_result')` null. `getByRole('button', { name: '닫기' })` 클릭 → `queryByTestId('module-purchase-result')` null |
| R2 | `{ modules: ['finance'], links: [] }` | 결과 상자 있음, `queryByText('지금 켜진 연결')` null, 링크 href `'/ko/finance'` |
| R3 | ① 저장값 없음 ② 저장값 `'x'`(JSON 아님) ③ `{ modules: [], links: [] }` | 세 경우 모두 `queryByTestId('module-purchase-result')` null, 예외 없음. ②③도 저장값은 지워진다 |

## §1 순수 함수 `src/lib/subscription/modulePurchaseView.ts` (새, 80줄 이하)
import: `MODULE_IDS`, `type BaseModuleId` from `./moduleCatalog`, `MODULE_LINKS`, `type LinkId` from `./moduleLinks`.
1. `export interface RightsView { subscription?: { id?: unknown; status?: unknown; startsOn?: unknown; endsOn?: unknown } | null; modules?: Record<string, unknown> | null }`.
2. `export function ownedModuleIds(modules: Record<string, unknown> | null | undefined): BaseModuleId[]` — MODULE_IDS 를 순서대로 돌며 값 v 의 상태(`typeof v === 'string' ? v : (v && typeof v === 'object' ? (v as { status?: unknown }).status : undefined)`)가 'ACTIVE' 또는 'TRIAL' 인 id 만.
3. `export function selectedModuleIds(selected: Record<string, unknown>): BaseModuleId[]` — MODULE_IDS 순서, `id === 'core' || Boolean(selected[id])`.
4. `export function newlyEnabledLinks(before: readonly string[], after: readonly string[]): LinkId[]` — MODULE_LINKS 순서로, requires 가 전부 after 에 있고 전부 before 에 있지는 않은 id.
5. `export function previewLinks(owned: readonly string[], selected: readonly string[])` → `{ willEnable: { id: LinkId; labelKey: string; requires: readonly BaseModuleId[] }[]; oneMore: { id: LinkId; labelKey: string; missing: BaseModuleId }[] }`. union = owned ∪ selected. willEnable = `newlyEnabledLinks(owned, union)` 에 해당하는 MODULE_LINKS 항목. oneMore = requires 중 union 에 없는 것이 정확히 1개인 항목(missing = 그 1개), MODULE_LINKS 순서.
6. `export function nextMonthEnd(startsOn: string): string` — `const [y, m, d] = startsOn.split('-').map(Number)`, `ny = m === 12 ? y + 1 : y`, `nm = m === 12 ? 1 : m + 1`, `last = new Date(Date.UTC(ny, nm, 0)).getUTCDate()`, `t = new Date(Date.UTC(ny, nm - 1, Math.min(d, last)) - 86400000)`, 반환 `${t.getUTCFullYear()}-${String(t.getUTCMonth() + 1).padStart(2, '0')}-${String(t.getUTCDate()).padStart(2, '0')}`(서버 `renewal.ts:67-70` 과 같은 결과).
7. `export const PURCHASE_RESULT_KEY = 'cobil_module_purchase_result'`.

## §2 v2 클라이언트 오류 한 곳 `src/lib/v2/client.ts:100-107`
`:104`(MFA 이벤트 if 블록 닫는 줄) 바로 뒤, `:105` 앞에 한 블록:
```ts
if (error.status === 403 && (error.code === 'MODULE_DISABLED' || error.code === 'MODULE_READ_ONLY') && typeof window !== 'undefined') {
  window.dispatchEvent(new CustomEvent(error.code === 'MODULE_DISABLED' ? 'cobil:module-disabled' : 'cobil:module-read-only', { detail: { path: url.pathname, method } }));
}
```
`throw error`(:106)와 그 밖의 줄은 그대로. 이벤트 이름 두 개는 문자열 그대로 쓴다(ModuleAccessNotice 와 시험이 같은 문자열을 쓴다).

## §3 결제 준비를 v2 로 (F5·R1·R7·B7)
### §3-1 `src/app/[lang]/settings/billing/components/v2ModulePurchase.ts` (새, 130줄 이하)
import: `v2Fetch`, `resourcePath`, `V2Error` from `@/lib/v2/client`, `toKstDateString` from `@/lib/kst`, `toast` from `sonner`, `ownedModuleIds`, `selectedModuleIds`, `newlyEnabledLinks`, `nextMonthEnd`, `PURCHASE_RESULT_KEY`, `type RightsView` from `@/lib/subscription/modulePurchaseView`, `type CheckoutConsent` from `@/components/billing/CheckoutConsentBox`.
1. `export function canUseV2ModulePurchase(a: { serverRights?: RightsView | null; selectedModules: Record<string, unknown>; consent: CheckoutConsent; coupon?: string; filteredSeats?: Record<string, number> }): boolean` — 다음이 모두 참일 때만 true: `typeof a.serverRights?.subscription?.id === 'string'`, `a.consent.payMethod !== 'auto'`, `!a.coupon`, `!a.filteredSeats`, selectedModules 에 값이 참인 `addon_` 키가 없음.
2. `export async function runV2ModulePurchase(a: { serverRights: RightsView; selectedModules: Record<string, unknown>; idempotencyKey: string; attemptKeyRef: { current: string | null }; requestCardPayment: (paymentId: string, orderName: string, totalAmount: number) => Promise<{ code?: string; message?: string } | null | undefined>; t: (k: string) => string }): Promise<void>` 순서:
   1. `sub = a.serverRights.subscription!`, `owned = ownedModuleIds(a.serverRights.modules)`, `modules = selectedModuleIds(a.selectedModules)`, `today = toKstDateString()`, `added = modules.filter(m => !owned.includes(m))`.
   2. `active = sub.status === 'ACTIVE' && typeof sub.startsOn === 'string' && typeof sub.endsOn === 'string' && sub.startsOn <= today && today <= sub.endsOn`.
   3. active 일 때: owned 중 modules 에 없는 것이 있으면 `toast.error(t('구독 기간 중에는 모듈·좌석을 줄일 수 없습니다. 만료일 이후 갱신 때 변경해 주세요.'))` 후 return. added 가 비면 `toast.error(t('새로 추가할 모듈을 선택해 주세요.'))` 후 return.
   4. `row = await v2Fetch<{ plan_version_id?: unknown }>(resourcePath('subscriptions', sub.id as string))`. `typeof row?.plan_version_id !== 'string'` 이면 `toast.error(t('구독 정보를 불러오지 못했습니다.'))` 후 return.
   5. 본문: active 면 `{ planVersionId, seats: 1, startsOn: today, endsOn: sub.endsOn, modules, prorate: true }`, 아니면 `{ planVersionId, seats: 1, startsOn: today, endsOn: nextMonthEnd(today), modules }`(prorate 키를 넣지 마라 — 서버 .strict 는 통과하지만 시험 H2 가 toEqual 로 본다).
   6. `prep = await v2Fetch<{ paymentId: string; amountKrw: string; orderName: string }>('/api/v2/billing/payments/prepare', { method: 'POST', headers: { 'Idempotency-Key': a.idempotencyKey }, body: JSON.stringify(body) })`. 4~6번 v2Fetch 는 한 try 로 감싸고 catch(e) 에서: `e instanceof V2Error && e.status === 409` 면 `a.attemptKeyRef.current = null`; `toast.error(e instanceof V2Error && e.message ? e.message : t('결제 중 오류가 발생했습니다.'))`; return.
   7. `amount = Number(prep.amountKrw)`. `!Number.isSafeInteger(amount) || amount <= 0 || !prep.paymentId` 면 `toast.error(t('결제 정보를 준비하지 못했습니다.'))` 후 return. `window.confirm(t('이번 결제 금액: {amount}원 (부가세 포함). 진행할까요?').replace('{amount}', new Intl.NumberFormat('ko-KR').format(amount)))` 가 false 면 return.
   8. `res = await a.requestCardPayment(prep.paymentId, prep.orderName, amount)`. res 가 null·undefined 면 return(PortOne 없음 안내는 requestCardPayment 가 이미 띄움). `res.code != null` 이면 `toast.error(\`결제 실패: ${res.message}\`)` 후 return.
   9. try `out = await v2Fetch<{ status?: string }>('/api/v2/billing/payments/verify', { method: 'POST', body: JSON.stringify({ paymentId: prep.paymentId }) })`, catch → `toast.error(t('결제 확인에 실패했습니다. 잠시 후 새로고침해 주세요.'))` 후 return.
   10. `out.status === 'PAID'`: `a.attemptKeyRef.current = null`; try `window.sessionStorage.setItem(PURCHASE_RESULT_KEY, JSON.stringify({ modules: added, links: newlyEnabledLinks(owned, modules) }))` catch 무시; `toast.success(t('결제가 완료되어 모듈이 열렸어요.'))`; `setTimeout(() => window.location.reload(), 1500)`. `'PENDING'`: `toast.info(t('결제를 확인하고 있어요. 잠시 후 새로고침해 주세요.'))`. 그 밖: `toast.error(t('결제가 승인되지 않았습니다.'))`.
   (H2 의 setItem 값: SUSPENDED 라 owned = core·sales, modules = core·sales → added `[]`, links `[]`.)
### §3-2 `useBillingPaymentActions.ts` (190줄 → 196줄 이하)
1. import 두 줄: `import { canUseV2ModulePurchase, runV2ModulePurchase } from './v2ModulePurchase'`, `import type { RightsView } from '@/lib/subscription/modulePurchaseView'`.
2. 옵션 타입 `:25` 끝에 `; serverRights?: RightsView | null`, 구조분해 `:37` 끝 `couponCode: defaultCoupon,` 뒤에 `serverRights,`.
3. `:99` `const activeCoupon = ...` 바로 뒤에:
```ts
if (canUseV2ModulePurchase({ serverRights, selectedModules, consent, coupon: activeCoupon, filteredSeats })) {
  await runV2ModulePurchase({ serverRights: serverRights as RightsView, selectedModules, idempotencyKey, attemptKeyRef, requestCardPayment, t }); return
}
```
4. `:100-155` 옛 경로(prepare-subscription·verify·자동결제·카드)는 한 글자도 바꾸지 마라. `handleChargeTokens`(:163-187)도 그대로. 훅 안에 useState·useEffect 추가 금지.
### §3-3 `BillingPageContent.tsx` (198줄 → 199줄 이하)
1. `:38` 구조분해 끝 `trialDaysLeft` 뒤에 `, serverRights`(같은 줄).
2. `:114` `setAiTokenAmount, setIsChargingTokens, subscriptionTotal, t,` 끝에 ` serverRights,`(같은 줄).
3. `:176` `seatShortfall={seatShortfall}` 다음 줄에 `serverRights={serverRights}` 한 줄. 이 세 곳 말고 바꾸지 마라.

## §4 모듈 탭 안내 (W1·W2)
### §4-1 `src/app/[lang]/settings/billing/components/ModuleLinksBox.tsx` (새, 70줄 이하)
`export function ModuleLinksBox({ owned, selected, t }: { owned: readonly string[]; selected: Record<string, unknown>; t: (k: string) => string })`. `const { willEnable, oneMore } = previewLinks(owned, selectedModuleIds(selected))`. 둘 다 비면 `return null`. 이름 도우미 `name(id)` = `getCatalogModule(id)` 가 있으면 `t(m.nameKey) !== m.nameKey ? t(m.nameKey) : m.name`, 없으면 id.
- 바깥 `<section data-testid="module-links-box" aria-labelledby="module-links-title" className="rounded-2xl border border-blue-200 dark:border-blue-900 bg-blue-50/40 dark:bg-blue-950/20 p-5 space-y-3">`, 제목 `<h3 id="module-links-title" className="font-bold">{t('함께 쓰면 자동으로 연결돼요')}</h3>`.
- willEnable 가 있으면 `<div data-testid="links-will-enable">` 안에 `<p className="text-sm font-semibold">{t('이번 구매로 켜지는 연결')}</p>` + `<ul>` 항목마다 `<li className="text-sm break-words">{t(l.labelKey)} ({l.requires.map(name).join(' + ')})</li>`.
- oneMore 가 있으면 `<div data-testid="links-one-more">` 안에 `<p ...>{t('하나만 더 사면 켜지는 연결')}</p>` + 항목마다 `<li ...>{t(l.labelKey)} — {t('{module} 모듈을 추가하면').replace('{module}', name(l.missing))}</li>`.
- 375px 에서 한 열(그리드·flex-row 를 쓰지 마라), 줄바꿈 허용(`break-words`).
### §4-2 `src/app/[lang]/settings/billing/components/ModulePurchaseResult.tsx` (새, 80줄 이하, `'use client'`)
- 상수 `MODULE_HOME: Record<string, string> = { core: 'dashboard', scm: 'scm', production: 'production', sales: 'sales', finance: 'finance', hr: 'hr', approval: 'approval', qms: 'production/qc' }`.
- `useLanguage()` 에서 `t`, `lang`. `useState<{ modules: string[]; links: string[] } | null>(null)`. `useEffect(() => { ... }, [])` 안에서 `sessionStorage.getItem(PURCHASE_RESULT_KEY)` → 값이 있으면 바로 `removeItem`, JSON.parse 를 try 로 감싸 실패하면 끝, `Array.isArray(v.modules) && Array.isArray(v.links) && v.modules.length > 0` 일 때만 state 로(문자열만 남긴다).
- state 가 null 이면 `return null`. 아니면 `<section data-testid="module-purchase-result" role="status" className="rounded-2xl border border-green-300 dark:border-green-800 bg-green-50 dark:bg-green-950/20 p-5 space-y-3">`: `<h3 className="font-bold">{t('{modules} 모듈이 열렸어요').replace('{modules}', 이름들.join(', '))}</h3>`(이름은 §4-1 과 같은 도우미), links 가 있을 때만 `<p className="text-sm font-semibold">{t('지금 켜진 연결')}</p>` + `<ul>` 항목 `t(MODULE_LINKS 에서 찾은 labelKey)`, 버튼 줄: `<Link href={\`/${lang === 'JP' ? 'ja' : lang.toLowerCase()}/${MODULE_HOME[modules[0]] ?? 'dashboard'}\`} className="rounded bg-blue-600 px-4 py-2 text-white hover:bg-blue-700 focus-visible:ring-2">{t('해당 메뉴로')}</Link>` + `<button type="button" onClick={() => setResult(null)} className="rounded border px-4 py-2 focus-visible:ring-2">{t('닫기')}</button>`.
### §4-3 `tabs/SubscriptionModuleTab.tsx` (180줄 → 190줄 이하)
1. import 세 줄: `ModuleLinksBox` from `'../ModuleLinksBox'`, `ModulePurchaseResult` from `'../ModulePurchaseResult'`, `ownedModuleIds` 와 `type RightsView` from `'@/lib/subscription/modulePurchaseView'`.
2. props(`:37` 뒤)에 `serverRights?: RightsView | null;`, 구조분해(`:44` 끝)에 `serverRights`.
3. `:85` 뒤에 `const owned: string[] = ownedModuleIds(serverRights?.modules);`.
4. `:91` 왼쪽 열 여는 div 바로 다음 줄에 `<ModulePurchaseResult />`.
5. 카드 div(`:104`)에 `data-testid={\`module-card-${module.id}\`}` 속성 추가. `:120` 필수 배지 다음 줄에 `{owned.includes(module.id) && !isReq && <span className="px-2 py-0.5 bg-green-100 dark:bg-green-950 text-green-700 dark:text-green-300 rounded-md text-xs font-bold">{t('사용 중')}</span>}`. `:121` 선택됨 배지는 그대로.
6. `:142` 모듈 목록 닫는 `</div>` 다음 줄(애드온 `:144` 위)에 `<ModuleLinksBox owned={owned} selected={selectedModules} t={t} />`.
7. 그 밖의 줄(쿠폰·요약 카드·좌석 입력·클릭 토글)은 바꾸지 마라.

## §5 가드·플래그 (R6·B2·B8·W3)
### §5-1 `src/contexts/FeatureFlagContext.tsx`
1. `FeatureFlagState`(:8-14)에 `modulesReady: boolean;` 한 줄, `defaultState`(:18-28)에 `modulesReady: false,`.
2. 제공자 state 타입·초기값(:58-66)에 `modulesReady: boolean` / `modulesReady: false`.
3. 성공 setState(:86-90)에 `modulesReady: result.modules !== undefined`, 실패 setState(:94-98)에 `modulesReady: false`.
4. 값(:120-130)에 `modulesReady: isReady && state.modulesReady,`. `isModuleEnabled`·스키마·폴링 주기는 그대로.
### §5-2 `src/components/SubscriptionGuard.tsx` (70줄 이하)
1. import 추가: `useFeatureFlags` from `@/contexts/FeatureFlagContext`, `SALES_MODULE_W4` from `@/lib/subscription/moduleLinks`, `getCatalogModule`, `type BaseModuleId` from `@/lib/subscription/moduleCatalog`, `Lock` from `lucide-react`.
2. 본문 앞: `const { modules: w4, modulesReady } = useFeatureFlags();`, `const fromW4 = (id: string) => modulesReady && id in SALES_MODULE_W4;`, `const w4On = (id: string) => SALES_MODULE_W4[id as BaseModuleId].every(w => w4[w] === true);`.
3. `subscribed`(:21-26) 의 `modules.some(id => ...)` 콜백 첫 줄에 `if (fromW4(id)) return w4On(id);` — 그 아래 옛 판정 줄은 그대로 둔다.
4. `assigned`(:27-31) 콜백 첫 줄에 `if (fromW4(id)) return !Array.isArray(appUser?.moduleAccess) || (appUser.moduleAccess as readonly string[]).includes(id);` — 옛 판정 줄은 그대로.
5. `canEnter`(:33)·`fallback`(:35)·`notAssigned`(:36)는 그대로. `notAssigned` 가 false 이고 `modules.some(fromW4)` 이면, `:37` 옛 막힘 화면 대신 W3 화면을 돌려준다: `const locked = modules.find(id => fromW4(id) && !w4On(id)) ?? modules[0]`, `const m = getCatalogModule(locked)`, `<section data-testid="module-locked" role="status" className="max-w-lg mx-auto m-6 rounded-xl border p-6 text-center space-y-4">` 안에 `<Lock aria-hidden="true" className="mx-auto h-8 w-8 text-neutral-500" />`, `<h2 className="text-xl font-bold text-balance">{t('이 기능은 {module} 모듈에 포함돼요').replace('{module}', 이름)}</h2>`(이름은 §4-1 도우미와 같은 식, m 이 없으면 locked), `<p>{m ? (m.descKey && t(m.descKey) !== m.descKey ? t(m.descKey) : m.desc) : ''}</p>`, `isBillingAdmin(appUser)` 일 때만 `:40-43` 과 같은 Link(같은 href·className)에 문구 `t('모듈 보기')`.
6. W3 화면도 옛 화면도 READ_ONLY 판정은 하지 않는다(READ_ONLY 행은 enabled=true 라 me/flags 에서 켜짐 → 조회 화면 진입, 저장 때 서버 403 → §6 배너).
### §5-3 사이드바
`src/components/sidebar/SidebarMenuList.tsx` 는 이미 me/flags 로 감춘다(R6, `:61`) — 바꾸지 마라.

## §6 읽기 전용·안 산 모듈 안내 `src/components/common/ModuleAccessNotice.tsx` (새, 60줄 이하, `'use client'`)
1. `export default function ModuleAccessNotice()`. `useLanguage()` 의 `t`, `lang` → `const base = \`/${lang === 'JP' ? 'ja' : lang.toLowerCase()}\``. `const [readOnly, setReadOnly] = useState(false)`.
2. `useEffect`: `onReadOnly = () => { setReadOnly(true); toast.error(t('결제가 정지되어 조회만 가능해요.')); }`, `onDisabled = () => { toast.error(t('이 기능은 사용 중인 모듈에 포함되어 있지 않아요.'), { action: { label: t('모듈 보기'), onClick: () => window.location.assign(\`${base}/settings/billing\`) } }); }`. `window.addEventListener('cobil:module-read-only', onReadOnly)`, `('cobil:module-disabled', onDisabled)`, 정리 함수에서 둘 다 removeEventListener. 의존성 `[t, base]`.
3. `readOnly` 가 false 면 `return null`. 참이면 `<div data-testid="module-read-only-banner" role="status" className="sticky top-0 z-40 flex flex-wrap items-center justify-center gap-3 bg-amber-100 dark:bg-amber-900/40 px-4 py-2 text-sm text-amber-900 dark:text-amber-100">` 안에 `<span>{t('결제가 정지되어 조회만 가능해요')}</span>` + `<Link href={\`${base}/settings/billing\`} className="font-bold underline focus-visible:ring-2">{t('결제 화면')}</Link>`. `fixed`·`inset-*` 클래스 금지(modal-portal-guard).
4. `src/components/layout/AppRootShell.tsx`: import 한 줄 `import ModuleAccessNotice from '@/components/common/ModuleAccessNotice';`(:15 DemoBadge import 다음), `:44` `<DemoBadge />` 다음 줄에 `<ModuleAccessNotice />`. 다른 줄은 그대로.

## §7 끝내기
verify 를 포그라운드로 끝까지 돌려 exit 0 을 확인한다. 실패하는 기존 시험이 owns 의 회귀 확인용 파일이면 그 시험을 고치지 말고 멈추고, 시험 이름·오류 원문을 보고서에 적는다. `REPORT_PGR65D-MODUI.md`(BOM 없이): 바뀐 파일과 줄 수(전부 200줄 이하인지), §0 구현 전 실패 이름, verify 단계별 결과(파일별 통과 수), 남은 막음 표(없으면 '없음'). 그다음 owns 파일과 PLAN.md 만 `git add` 하고 레인 브랜치에 커밋 1개: `git commit -m "feat(modules): PGR65D 모듈 구매 화면 — 연결 안내·v2 결제·가드·읽기 전용 안내"`. push 금지.

## 설계 대비 정정 (SPEC·WIREFRAME 을 실제 코드로 맞춘 것 — 아래 정정과 다르게 구현 금지)
- SPEC F5 '모듈 구매 분기만 v2 로' → v2 로 가는 조건을 `canUseV2ModulePurchase`(§3-1-1)로 고정: rights 에 구독 id 가 있고, 자동결제·쿠폰·추가 좌석·애드온이 없을 때. v2 prepare 입력(`src/server/billing/schemas.ts:4-17`)에 그 넷의 칸이 없기 때문이다(open 2). 최종 0원(크레딧) 경로 `useBillingPaymentActions.ts:85-97` 은 v2 판정보다 먼저 돌아 지금처럼 옛 크레딧 결제로 간다.
- SPEC F5 'prepare(modules 포함)' → 서버는 planVersionId 를 반드시 받는데 rights 에 없다(`src/server/billing/profile.ts:72-82`) → `GET /api/v2/r/subscriptions/<id>` 의 `plan_version_id` 를 쓴다(open 4). seats 는 1 고정(좌석 규칙은 PRD 제외 항목, PGR65A 확정 사실과 같음).
- 기간: 활성 구독 + 새 모듈 = 일할(R7, `prorate: true`, 오늘~ends_on). 그 밖(SUSPENDED·PAST_DUE·EXPIRED·TRIAL) = 오늘부터 한 달(B7 재결제, `nextMonthEnd` = 서버 갱신 규칙 `renewal.ts:67-70` 과 같은 날짜). 활성 구독에서 보유 모듈 빼기는 화면에서 먼저 막는다(서버도 400).
- WIREFRAME W1 [결제하기] 비활성·견적 스켈레톤·[다시 시도] → 이번 범위 밖(open 3). 금액 확인은 prepare 응답 `amountKrw`(부가세 포함, `prepare.ts:94`)로 확인 창에서 한다 — 화면 계산 금액과 다를 수 있어 옛 경로의 '가격이 변경되었습니다' 비교(`useBillingPaymentActions.ts:135-137`)를 v2 에는 쓰지 않는다.
- WIREFRAME W2 '응답 또는 프로필 재조회' → 결제 확정 응답에는 newLinks 가 없다(`confirm.ts` 반환은 status 뿐) → 화면이 `newlyEnabledLinks(보유, 보유+선택)`로 계산해 sessionStorage 에 남기고 새로고침(기존 `:151` 과 같은 1.5초) 뒤 `ModulePurchaseResult` 가 보여 준다. 서버 outbox `modules_activated.newLinks`(PGR65A)와 같은 규칙(requires 가 전부 새 집합에 있고 전부 옛 집합에 있지는 않음)이다.
- R6 '가드가 me/flags W4 값(+access_mode)으로' → me/flags 에 access_mode 가 없다(open 1). 가드는 W4 enabled 로 진입만 판정하고(READ_ONLY 는 조회 진입 허용), READ_ONLY 안내는 403 MODULE_READ_ONLY 이벤트로 띄운다. me/flags 를 아직 못 받았거나 실패하면(`modulesReady` false) 옛 판정(`SubscriptionGuard.tsx:21-31`)을 그대로 쓴다 — 기존 `w4_shared.ui.test.tsx` 가 제공자 없이 렌더하므로 이 동작이 그 시험을 지킨다. 애드온 id 는 W4 대응이 없어 늘 옛 판정.
- W3 '주소 직접 접근' → 페이지는 가드의 W3 화면(§5-2-5), API 403 MODULE_DISABLED 는 토스트 + [모듈 보기](§6). 403 응답에 모듈 id 가 없어(`checkModule.ts:26`) 토스트에는 모듈 이름을 넣지 않는다.
- W5 '상단 고정 띠' → `sticky top-0`(modal-portal-guard 가 `fixed` 를 잡는다). 배너는 결제 PAID 뒤 새로고침으로 사라진다(B7).

## 금지
- 서버·DB 수정 금지: `src/server/**`, `src/app/api/**`, `db/**`(예: `src/server/auth/readFeatureFlags.ts:9-21`, `src/server/modules/readModules.ts:39-69`, `src/server/billing/schemas.ts:4-17`, `src/server/billing/payments/prepare.ts:8-99`). 서버가 부족한 것은 open 에 적고 화면에서 우회 구현(가짜 응답·하드코딩 planVersionId·me/flags 응답에 없는 칸 읽기) 금지.
- 옛 Firestore 결제 경로 삭제·수정 금지: `useBillingPaymentActions.ts:100-155`(prepare-subscription·verify·자동결제·카드), `:163-187` 토큰 충전, `src/app/api/portone/**` 라우트 전부. 옛 가드 판정 `SubscriptionGuard.tsx:21-31` 의 기존 줄 삭제 금지(앞에 W4 분기 한 줄씩만 더한다).
- 기존 시험의 단언 삭제·완화·skip·기대값 변경 금지 — 특히 `useBillingPaymentActions.test.ts:126-127`(옛 경로), `w4_shared.ui.test.tsx:40-101`(옛 가드 판정). owns 의 기존 시험 파일은 전부 수정 금지(회귀 확인용).
- 기능 삭제·항상 throw 로 바꾸기 금지. `src/lib/v2/client.ts:100-107` 의 throw·MFA 이벤트·401 처리 변경 금지(이벤트 블록만 추가).
- PGR65C 산출물 수정 금지: `src/lib/subscription/moduleLinks.ts:1-40`, `src/lib/subscription/moduleLinks.test.ts`. 연결 표를 화면 파일에 다시 적지 마라(MODULE_LINKS·SALES_MODULE_W4 import 만).
- 훅 `useBillingPaymentActions.ts` 에 useState·useEffect 추가 금지(기존 시험이 React 밖에서 부른다). 새 `fetch(` 직접 호출 금지(v2Fetch 만). timeZone 없는 toLocale 계열 서식 함수 금지(Intl.NumberFormat 사용). `fixed`·`inset-0` 배너 금지.
- 바꾸거나 만드는 파일(시험 포함) 200줄 초과 금지 — `BillingPageContent.tsx` 는 §3-3 세 곳만(199줄 이하).
- `process.env.VITEST`·`NODE_ENV` 같은 시험용 분기를 src 에 넣기 금지. owns 밖 수정·커밋 금지, push 금지, 백그라운드 실행 금지, BOM 금지.
