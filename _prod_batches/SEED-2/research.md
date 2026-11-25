# SEED-2 조사 (2026-11-26, 클로드)

## 결정 근거
- 부모 지시: /settings/billing 로 보내는 링크·버튼(D18 목록)을 로컬 모드에서 숨긴다. 지우지 않는다(O2).
- 기준선(E2E-C1 baseline.md): SaaS 잔재 93화면 중 결제 링크가 86건이다. 전부 SubscriptionGuard 의 "모듈 보기" 버튼이다. 문구 잔재는 7건(/billing·/billing/fail·/billing/success·/settings·/mobile/search 등)이다.
- 로컬 판정은 `src/lib/local/localMode.ts` 의 `isLocalInstallMode()` 로 한다. 호출할 때마다 env 를 읽는다.

## ① 고칠 곳(지금 글자, 파일은 CRLF)
- `src/components/SubscriptionGuard.tsx:56` "모듈 보기" 링크, `:65` "auth.manageSubscription" 링크. 둘 다 `isBillingAdmin(appUser) && <Link` 로 시작한다. 계약에는 줄 전체를 펜스로 넣는다.
- `src/components/common/ModuleAccessNotice.tsx:20` onDisabled 토스트 action(→ /settings/billing), `:46` 띠의 "결제 화면" 링크.
- `src/components/settings/CompanyCodeSection.tsx:44` FREE 요금제 분기: "요금제를 업그레이드" 안내와 결제 버튼.
- `src/components/settings/tabs/WorkspaceTabContent.tsx:76` 두 번째 `{isMasterOrAdmin && (` 블록인 첫 설정 가이드. "새 모듈을 구독했다면" 문구가 있고, 버튼이 옛 `/api/companies/onboarding` 을 불러 로컬에서 410 이 난다. 같은 줄이 :67 에도 있어서, :67 은 그대로 둔다고 계약에 적는다.
- `src/data/searchableShortcuts.ts:69` "구독 & 결제 관리" 검색 항목.
- `src/components/topnav/topNavBreadcrumb.ts:135` /billing·/settings/billing 이동 경로 이름. 로컬에서는 기존 키 `local.license.title`("로컬 라이선스")를 쓴다.
- 새 파일 `src/app/[lang]/billing/layout.tsx`: 로컬이면 /billing/* 을 /{lang}/settings/billing 으로 보낸다. /settings/billing 은 BillingPageContent.tsx:33 이 이미 로컬 라이선스 화면을 보여 준다.

## 이미 로컬 처리가 있어 건드리지 않는 곳
LockedModuleModal.tsx:20, SidebarFooterNav.tsx:27, BillingPageContent.tsx:33, SubscriptionSection.tsx:28, dashboardShortcutDefinitions.ts:41, WorkspaceTabContent.tsx:60-62.
SubscriptionSection 은 로컬 라이선스 카드를 보여 주고 localModeAndCutover.test 가 이를 단언한다. 숨기면 회귀라서 숨기지 않는다.

## 범위 밖(후속, 번역 키가 필요하거나 별도 화면)
- SubscriptionGuard 의 잠금 문구 "auth.subscriptionRequired"·"auth.subscriptionHelp": 로컬용 새 키가 필요하다(S1).
- ModuleAccessNotice 띠 문구 "결제가 정지되어 조회만 가능해요"(S1).
- IntegrationCenterCard "유료 요금제에서 사용 가능", MobileSearchLockModal 문구, /settings/billing/history.

## ② 영향 grep
`grep -rl --exclude-dir=node_modules --exclude-dir=.next --include=*.test.ts --include=*.test.tsx -e "모듈 보기" -e "auth.manageSubscription" -e "settings/billing" -e "구독 및 결제 관리" -e "구독 & 결제" -e "요금제를 업그레이드" -e "첫 설정 가이드" -e "결제 화면" src tests`
결과는 7개다: useBillingPaymentActions.test.ts, useBillingPaymentActions.v2.test.ts, moduleAccessNotice.ui.test.tsx, subscriptionGuardFlags.ui.test.tsx, SidebarFooterNav.ui.test.tsx, billing.fix6.test.ts, localModeAndCutover.test.ts.
SubscriptionGuard 를 쓰는 파일은 76개다. 바뀌는 것은 로컬 env 일 때 링크가 빠지는 것뿐이고 props·export 는 그대로다. 그래서 영향은 위 문자열 grep 으로 잡는다.

## ③ HEAD verify
- vitest ui 2파일(subscriptionGuardFlags·moduleAccessNotice): 9/9 pass.
- eslint: exit 0.
- localModeAndCutover 는 디스패치 전에 따로 돌린다(precheck.txt).
