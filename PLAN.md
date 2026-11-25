---
intent: SEED-2 — 로컬판 기준선 크롤(2026-11-26)에서 SaaS 잔재가 93화면이었다(결제 링크 86, 문구 7). 로컬판에는 결제·구독이 없으므로, /settings/billing·/billing 으로 보내는 링크·버튼·검색 항목·업그레이드 안내를 로컬 모드에서만 숨긴다(지우지 않음, 사장님 결정 O2). SaaS 동작은 그대로 둔다.
risk: medium
manual: contract-v1
owns:
  - src/components/SubscriptionGuard.tsx
  - src/components/common/ModuleAccessNotice.tsx
  - src/components/settings/CompanyCodeSection.tsx
  - src/components/settings/tabs/WorkspaceTabContent.tsx
  - src/data/searchableShortcuts.ts
  - src/components/topnav/topNavBreadcrumb.ts
  - src/app/[lang]/billing/layout.tsx
  - src/components/common/__tests__/subscriptionGuardFlags.ui.test.tsx
  - src/components/common/__tests__/moduleAccessNotice.ui.test.tsx
  - src/lib/local/__tests__/localBillingHidden.test.ts
  - PLAN.md
  - REPORT_SEED-2.md
owns_source: git ls-files src/components/SubscriptionGuard.tsx src/components/common/ModuleAccessNotice.tsx src/components/settings/CompanyCodeSection.tsx src/components/settings/tabs/WorkspaceTabContent.tsx src/data/searchableShortcuts.ts src/components/topnav/topNavBreadcrumb.ts src/components/common/__tests__/subscriptionGuardFlags.ui.test.tsx src/components/common/__tests__/moduleAccessNotice.ui.test.tsx
impact_source: grep -rl --exclude-dir=node_modules --exclude-dir=.next --include=*.test.ts --include=*.test.tsx -e "모듈 보기" -e "auth.manageSubscription" -e "settings/billing" -e "구독 및 결제 관리" -e "구독 . 결제" -e "요금제를 업그레이드" -e "첫 설정 가이드" -e "결제 화면" src tests
tests_checked: grep -rl --exclude-dir=node_modules --include=*.test.ts --include=*.test.tsx -e searchableShortcuts -e topNavBreadcrumb -e CompanyCodeSection -e WorkspaceTabContent -e ModuleAccessNotice src tests
verify: npx vitest run -c vitest.ui.config.mts src/components/common/__tests__/subscriptionGuardFlags.ui.test.tsx src/components/common/__tests__/moduleAccessNotice.ui.test.tsx src/components/sidebar/__tests__/SidebarFooterNav.ui.test.tsx && npx vitest run src/lib/local/__tests__/localBillingHidden.test.ts && npx eslint src/components/SubscriptionGuard.tsx src/components/common/ModuleAccessNotice.tsx src/components/settings/CompanyCodeSection.tsx src/components/settings/tabs/WorkspaceTabContent.tsx src/data/searchableShortcuts.ts src/components/topnav/topNavBreadcrumb.ts src/app/[lang]/billing/layout.tsx src/lib/local/__tests__/localBillingHidden.test.ts src/components/common/__tests__/subscriptionGuardFlags.ui.test.tsx src/components/common/__tests__/moduleAccessNotice.ui.test.tsx --max-warnings 0 && node scripts/harness/modal-portal-guard.mjs && node scripts/harness/view-inline-guard.mjs
attempt: 1
open:
  - none
---

# SEED-2 — 로컬 모드에서 결제 화면으로 보내는 링크·안내 숨김

이 계약은 owns 에 적은 파일만 고친다. 기존 화면은 SaaS(로컬 env 없음)에서 지금과 똑같이 그려져야 한다. 숨김은 모두 `isLocalInstallMode()` 조건으로만 한다. 줄이나 컴포넌트를 지우지 않는다.
BOM 없이 UTF-8로 쓰고, 한글은 파일 편집 도구로 넣는다(셸 echo 금지). 기존 파일은 CRLF 줄끝이니 그대로 유지한다. 새 번역 키를 만들지 않는다(`src/locales/**` 는 다른 세션 몫).
시험 수: subscriptionGuardFlags 5→7, moduleAccessNotice 4→6, 새 파일 localBillingHidden 7개. 기존 시험 이름·단언은 그대로 둔다.

## 할 일 (순서대로)

### 0. 먼저 한 줄로 답하라: 이 작업이 파일 편집 + CLI 만으로 가능한가 yes/no

### 1. 실패하는 시험 먼저
1-1. src/components/common/__tests__/subscriptionGuardFlags.ui.test.tsx 파일 맨 끝, `describe('SubscriptionGuard Flags', () => {` 블록을 닫는 마지막 `});` 뒤에 빈 줄 하나를 두고, 그 뒤에 아래를 글자 그대로 붙인다.
```tsx
describe('SubscriptionGuard 로컬 모드', () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllEnvs();
  });

  it('G6 로컬 모드 잠금 화면에는 결제 화면 링크가 없다', () => {
    vi.stubEnv('NEXT_PUBLIC_COBIL_LOCAL_MODE', 'true');
    mockFlags = { modulesReady: true, modules: w4([]) };
    mockUser = { role: 'master', subscriptionStatus: 'ACTIVE', activeModules: {} };
    render(
      <SubscriptionGuard moduleId="scm">
        <div data-testid="c" />
      </SubscriptionGuard>,
    );
    expect(screen.getByTestId('module-locked')).toBeDefined();
    expect(screen.queryByRole('link', { name: '모듈 보기' })).toBeNull();
  });

  it('G7 로컬 모드 구독 안내에는 구독 관리 링크가 없다', () => {
    vi.stubEnv('NEXT_PUBLIC_COBIL_LOCAL_MODE', 'true');
    mockFlags = { modulesReady: false, modules: {} };
    mockUser = { role: 'master', subscriptionStatus: 'SUSPENDED', activeModules: {} };
    render(
      <SubscriptionGuard moduleId="scm">
        <div data-testid="c" />
      </SubscriptionGuard>,
    );
    expect(screen.queryByTestId('c')).toBeNull();
    expect(screen.queryByRole('link', { name: 'auth.manageSubscription' })).toBeNull();
  });
});
```
1-2. src/components/common/__tests__/moduleAccessNotice.ui.test.tsx:2 `import { describe, expect, it, vi } from 'vitest';` 를 `import { afterEach, describe, expect, it, vi } from 'vitest';` 로 바꾼다.
1-3. 같은 파일 맨 끝, `describe('ModuleAccessNotice', () => {` 블록을 닫는 마지막 `});` 뒤에 빈 줄 하나를 두고, 그 뒤에 아래를 글자 그대로 붙인다.
```tsx
describe('ModuleAccessNotice 로컬 모드', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    flagState.readOnly = false;
  });

  it('N5 로컬 모드 module-disabled 토스트에는 결제 화면 버튼이 없다', () => {
    vi.clearAllMocks();
    vi.stubEnv('NEXT_PUBLIC_COBIL_LOCAL_MODE', 'true');
    const { unmount } = render(<ModuleAccessNotice />);
    act(() => {
      window.dispatchEvent(new CustomEvent('cobil:module-disabled', { detail: { path: '/api/v2/r/items', method: 'GET' } }));
    });
    expect(toast.error).toHaveBeenCalledTimes(1);
    expect(vi.mocked(toast.error).mock.calls[0]).toEqual(['이 기능은 사용 중인 모듈에 포함되어 있지 않아요.']);
    unmount();
  });

  it('N6 로컬 모드 조회 전용 띠에는 결제 화면 링크가 없다', () => {
    vi.stubEnv('NEXT_PUBLIC_COBIL_LOCAL_MODE', 'true');
    flagState.readOnly = true;
    const { unmount } = render(<ModuleAccessNotice />);
    expect(screen.getByTestId('module-read-only-banner')).toBeDefined();
    expect(screen.queryByRole('link', { name: '결제 화면' })).toBeNull();
    unmount();
  });
});
```
1-4. 새 파일 src/lib/local/__tests__/localBillingHidden.test.ts 를 아래 글자 그대로 만든다.
```ts
import fs from 'fs';
import path from 'path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { getBreadcrumb } from '@/components/topnav/topNavBreadcrumb';
import CompanyCodeSection from '@/components/settings/CompanyCodeSection';

vi.mock('@/contexts/LanguageContext', () => ({
  useLanguage: () => ({ t: (k: string) => k, lang: 'KO' }),
}));

const redirectMock = vi.hoisted(() => vi.fn((url: string) => { throw new Error(`NEXT_REDIRECT:${url}`); }));
vi.mock('next/navigation', () => ({ redirect: redirectMock }));

const ROOT = path.resolve(__dirname, '../../../..');
const LAYOUT = path.join(ROOT, 'src/app/[lang]/billing/layout.tsx');
const fallback = (_k: string, f: string) => f;
const codeProps = { appUser: { role: 'master', planType: 'FREE', company_code: 'CO-1' }, copied: false, handleCopyCode: () => {}, router: { push: () => {} } };

describe('로컬 모드 결제 진입점 숨김', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    redirectMock.mockClear();
  });

  it('L1 로컬 모드 결제 화면 이동 경로는 로컬 라이선스다', () => {
    vi.stubEnv('NEXT_PUBLIC_COBIL_LOCAL_MODE', 'true');
    expect(getBreadcrumb('/settings/billing', null, fallback)).toEqual(['로컬 라이선스', '로컬 라이선스']);
    expect(getBreadcrumb('/billing', null, fallback)).toEqual(['로컬 라이선스', '로컬 라이선스']);
  });

  it('L2 SaaS 결제 화면 이동 경로는 그대로다', () => {
    expect(getBreadcrumb('/settings/billing', null, fallback)).toEqual(['구독 및 결제 관리', '구독 및 결제 관리']);
  });

  it('L3 로컬 모드 검색 색인에 결제 메뉴가 없다', async () => {
    vi.stubEnv('NEXT_PUBLIC_COBIL_LOCAL_MODE', 'true');
    vi.resetModules();
    const { searchableShortcuts } = await import('@/data/searchableShortcuts');
    expect(searchableShortcuts.filter((s) => s.path === '/settings/billing')).toHaveLength(0);
    expect(searchableShortcuts.some((s) => s.path === '/settings')).toBe(true);
  });

  it('L4 SaaS 검색 색인에는 결제 메뉴가 있다', async () => {
    vi.resetModules();
    const { searchableShortcuts } = await import('@/data/searchableShortcuts');
    expect(searchableShortcuts.filter((s) => s.path === '/settings/billing')).toHaveLength(1);
  });

  it('L5 로컬 모드 /billing 은 설정 결제 화면(로컬 라이선스)으로 보낸다', async () => {
    expect(fs.existsSync(LAYOUT), 'src/app/[lang]/billing/layout.tsx 없음').toBe(true);
    const { default: BillingLayout } = await import(/* @vite-ignore */ LAYOUT);
    vi.stubEnv('NEXT_PUBLIC_COBIL_LOCAL_MODE', 'true');
    await expect(BillingLayout({ children: null, params: Promise.resolve({ lang: 'ko' }) })).rejects.toThrow('NEXT_REDIRECT:/ko/settings/billing');
    expect(redirectMock).toHaveBeenCalledWith('/ko/settings/billing');
    vi.unstubAllEnvs();
    const child = React.createElement('div', { id: 'pay' });
    await expect(BillingLayout({ children: child, params: Promise.resolve({ lang: 'ko' }) })).resolves.toBe(child);
  });

  it('L6 로컬 모드 회사 식별 코드는 업그레이드 안내 없이 보인다', () => {
    vi.stubEnv('NEXT_PUBLIC_COBIL_LOCAL_MODE', 'true');
    const html = renderToStaticMarkup(React.createElement(CompanyCodeSection, codeProps));
    expect(html).toContain('CO-1');
    expect(html).not.toContain('요금제를 업그레이드하고 회사 식별 코드를 잠금 해제하세요.');
  });

  it('L7 SaaS FREE 요금제는 업그레이드 안내가 그대로다', () => {
    const html = renderToStaticMarkup(React.createElement(CompanyCodeSection, codeProps));
    expect(html).toContain('요금제를 업그레이드하고 회사 식별 코드를 잠금 해제하세요.');
  });
});
```

### 2. src/components/SubscriptionGuard.tsx
2-1. src/components/SubscriptionGuard.tsx:9 `import { isBillingAdmin } from '@/components/billing/billingAccessGuard';` 바로 아래에 `import { isLocalInstallMode } from '@/lib/local/localMode';` 한 줄을 넣는다.
2-2. src/components/SubscriptionGuard.tsx:56 (잠금 화면 section 안, `{t('모듈 보기')}` 가 있는 줄) 지금 글자:
```tsx
        {isBillingAdmin(appUser) && <Link href={`/${lang === 'JP' ? 'ja' : lang.toLowerCase()}/settings/billing`} className="inline-block rounded bg-blue-600 p-3 text-white hover:bg-blue-700 focus-visible:ring-2">{t('모듈 보기')}</Link>}
```
이 줄의 맨 앞 `{isBillingAdmin(appUser) &&` 를 `{!isLocalInstallMode() && isBillingAdmin(appUser) &&` 로 바꾼다. 나머지 글자는 그대로 둔다.
2-3. src/components/SubscriptionGuard.tsx:65 (마지막 return 의 section 안, `{t('auth.manageSubscription')}` 가 있는 줄) 지금 글자:
```tsx
      {isBillingAdmin(appUser) && <Link href={`/${lang === 'JP' ? 'ja' : lang.toLowerCase()}/settings/billing`} className="inline-block rounded bg-blue-600 p-3 text-white hover:bg-blue-700 focus-visible:ring-2">{t('auth.manageSubscription')}</Link>}
```
이 줄도 같은 방식으로 맨 앞 `{isBillingAdmin(appUser) &&` 를 `{!isLocalInstallMode() && isBillingAdmin(appUser) &&` 로 바꾼다.

### 3. src/components/common/ModuleAccessNotice.tsx
3-1. src/components/common/ModuleAccessNotice.tsx:7 `import { useFeatureFlags } from '@/contexts/FeatureFlagContext';` 바로 아래에 `import { isLocalInstallMode } from '@/lib/local/localMode';` 한 줄을 넣는다.
3-2. src/components/common/ModuleAccessNotice.tsx:20 `    const onDisabled = () => {` 바로 아래(onDisabled 함수 첫 줄)에 아래 네 줄을 넣는다. 그 아래 기존 `toast.error(..., { action: ... })` 호출은 그대로 둔다.
```tsx
      if (isLocalInstallMode()) {
        toast.error(t('이 기능은 사용 중인 모듈에 포함되어 있지 않아요.'));
        return;
      }
```
3-3. 띠의 결제 화면 링크 세 줄(:46 `      <Link href={`${base}/settings/billing`} className="font-bold underline focus-visible:ring-2">` 부터 :48 `      </Link>` 까지)을 아래로 바꾼다. 링크 글자는 그대로 두고 `{!isLocalInstallMode() && (` … `)}` 로 감싸기만 한다.
```tsx
      {!isLocalInstallMode() && (
        <Link href={`${base}/settings/billing`} className="font-bold underline focus-visible:ring-2">
          {t('결제 화면')}
        </Link>
      )}
```

### 4. src/components/settings/CompanyCodeSection.tsx
4-1. src/components/settings/CompanyCodeSection.tsx:5 `import { useLanguage } from "@/contexts/LanguageContext";` 바로 아래에 `import { isLocalInstallMode } from "@/lib/local/localMode";` 한 줄을 넣는다.
4-2. src/components/settings/CompanyCodeSection.tsx:44 `            {(appUser?.planType as any) !== 'FREE' ? (` 를 `            {isLocalInstallMode() || (appUser?.planType as any) !== 'FREE' ? (` 로 바꾼다.

### 5. src/components/settings/tabs/WorkspaceTabContent.tsx
src/components/settings/tabs/WorkspaceTabContent.tsx:83 `              {t('첫 설정 가이드')}` 가 들어 있는 블록을 여는 줄(그 7줄 위, 76번 줄)을 바꾼다. 지금 글자:
```tsx
      {isMasterOrAdmin && (
```
바꿀 글자:
```tsx
      {isMasterOrAdmin && !localMode && (
```
같은 글자가 67번 줄에도 있다. 바꿀 것은 첫 설정 가이드 블록을 여는 76번 줄 하나뿐이고, 67번 줄은 그대로 둔다. `localMode` 변수는 src/components/settings/tabs/WorkspaceTabContent.tsx:34 `  const localMode = isLocalInstallMode()` 에 이미 있다.

### 6. src/data/searchableShortcuts.ts
6-1. src/data/searchableShortcuts.ts:1 `export interface SearchItem {` 바로 위에 아래 두 줄(import 한 줄과 빈 줄 하나)을 넣는다.
```ts
import { isLocalInstallMode } from '@/lib/local/localMode';

```
6-2. src/data/searchableShortcuts.ts:69 지금 글자:
```ts
  { name: "구독 & 결제 관리", path: "/settings/billing", desc: "플랜 변경 및 결제 수단 관리", moduleId: "core", keywords: ["구독", "결제", "플랜", "요금", "빌링"] },
```
이 줄을 아래 한 줄로 바꾼다. 객체 글자는 그대로 두고 감싸기만 한다.
```ts
  ...(isLocalInstallMode() ? [] : [{ name: "구독 & 결제 관리", path: "/settings/billing", desc: "플랜 변경 및 결제 수단 관리", moduleId: "core", keywords: ["구독", "결제", "플랜", "요금", "빌링"] }]),
```

### 7. src/components/topnav/topNavBreadcrumb.ts
7-1. src/components/topnav/topNavBreadcrumb.ts:1 `/** Breadcrumb [module, sub] for TopNav by pathname + ?tab (moved verbatim from TopNav). */` 바로 위에 아래 두 줄(import 한 줄과 빈 줄 하나)을 넣는다.
```ts
import { isLocalInstallMode } from '@/lib/local/localMode';

```
7-2. src/components/topnav/topNavBreadcrumb.ts:135 지금 글자:
```ts
  if (path.startsWith('/billing') || path.startsWith('/settings/billing')) return [safeT('nav.billing', '구독 및 결제 관리'), safeT('nav.billing', '구독 및 결제 관리')];
```
이 줄 바로 위에 아래 한 줄을 넣는다. 기존 줄은 그대로 둔다.
```ts
  if (isLocalInstallMode() && (path.startsWith('/billing') || path.startsWith('/settings/billing'))) return [safeT('local.license.title', '로컬 라이선스'), safeT('local.license.title', '로컬 라이선스')];
```

### 8. 새 파일 src/app/[lang]/billing/layout.tsx
아래 글자 그대로 만든다. 같은 폴더의 src/app/[lang]/settings/layout.tsx 와 같은 방식(서버 컴포넌트, params Promise)이다.
```tsx
import { redirect } from 'next/navigation';
import { isLocalInstallMode } from '@/lib/local/localMode';

export default async function BillingLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ lang: string }>;
}) {
  if (isLocalInstallMode()) {
    const { lang } = await params;
    const safeLang = /^[a-z]{2}(?:-[a-zA-Z]{2})?$/.test(lang) ? lang : 'ko';
    redirect(`/${safeLang}/settings/billing`);
  }
  return children;
}
```

| 상황 | 기대 결과 |
|---|---|
| 로컬 모드, 잠긴 모듈 화면 | 잠금 안내는 보이고 "모듈 보기" 링크만 없다 |
| 로컬 모드, module-disabled 이벤트 | 토스트 메시지만 뜨고 버튼은 없다 |
| 로컬 모드, /billing·/billing/success·/billing/fail | /{lang}/settings/billing(로컬 라이선스 화면)으로 이동한다 |
| 로컬 모드, 설정 > 워크스페이스 | 회사 식별 코드가 보이고 업그레이드 안내·첫 설정 가이드는 없다 |
| SaaS(env 없음) | 지금과 똑같다(L2·L4·L7·기존 시험) |

### 9. REPORT_SEED-2.md 를 만들고 verify 를 포그라운드로 돌린다
REPORT_SEED-2.md 에 바꾼 파일, 파일마다 줄 수(`wc -l`), 시험 수(subscriptionGuardFlags 7, moduleAccessNotice 6, localBillingHidden 7, SidebarFooterNav 3), verify 결과 마지막 10줄을 적는다. verify 가 exit 0 이어야 커밋한다.
`git add src/components/SubscriptionGuard.tsx src/components/common/ModuleAccessNotice.tsx src/components/settings/CompanyCodeSection.tsx src/components/settings/tabs/WorkspaceTabContent.tsx src/data/searchableShortcuts.ts src/components/topnav/topNavBreadcrumb.ts "src/app/[lang]/billing/layout.tsx" src/components/common/__tests__/subscriptionGuardFlags.ui.test.tsx src/components/common/__tests__/moduleAccessNotice.ui.test.tsx src/lib/local/__tests__/localBillingHidden.test.ts PLAN.md REPORT_SEED-2.md`
git commit -m "SEED-2: 로컬 모드에서 결제 화면 링크·검색 항목·업그레이드 안내 숨김, /billing 은 로컬 라이선스로 이동"

## 허용
- REPORT_SEED-2.md, src/lib/local/__tests__/localBillingHidden.test.ts, src/app/[lang]/billing/layout.tsx 를 새로 만드는 것.
- 위 블록을 넣으며 들여쓰기를 주변 코드에 맞추는 것.

## 금지
- owns 밖 파일은 고치지 않는다. 특히 `src/locales/**`(새 번역 키 금지), `src/components/settings/SubscriptionSection.tsx`, `src/components/sidebar/SidebarFooterNav.tsx`, `src/app/[lang]/settings/billing/components/BillingPageContent.tsx`, `src/lib/local/localMode.ts`, `src/lib/local/__tests__/localModeAndCutover.test.ts`, `src/components/sidebar/__tests__/SidebarFooterNav.ui.test.tsx`, `src/app/[lang]/settings/billing/components/useBillingPaymentActions.test.ts`, `src/app/[lang]/settings/billing/components/useBillingPaymentActions.v2.test.ts`, `src/lib/billing/testing/billing.fix6.test.ts`, `src/app/[lang]/mobile/search/components/MobileSearchContent.tsx`, `src/app/[lang]/mobile/search/MobileSearchLockModal.tsx`, `src/app/[lang]/settings/components/SettingsPageContent.tsx`, `src/components/command-palette/CommandPaletteResultList.tsx`, `src/components/layout/AppRootShell.tsx`, `src/components/LocalAiCommandPalette.tsx`, `src/components/TopNav.tsx`, `src/components/__tests__/TopNavBrand.ui.test.tsx`, `package-lock.json`.
- src/components/settings/tabs/WorkspaceTabContent.tsx:67 의 첫 번째 `isMasterOrAdmin` 블록, src/components/settings/tabs/WorkspaceTabContent.tsx:60 의 `UsageMonthlyCard` 줄은 바꾸지 않는다.
- 링크·컴포넌트·검색 항목을 지우지 않는다. 숨김은 `isLocalInstallMode()` 조건으로만 한다. SubscriptionSection(로컬 라이선스 카드)은 숨기지 않는다.
- SaaS 경로의 동작을 바꾸지 않는다. 결제 화면 href·글자·className 은 그대로 둔다.
- 기존 시험(subscriptionGuardFlags G1~G5, moduleAccessNotice N1~N4, SidebarFooterNav 3개)의 이름을 바꾸거나 단언을 삭제·완화·skip 하지 않는다. 새 시험의 단언도 구현에 맞춰 바꾸지 않는다.
- 시험을 감지해 분기하지 않는다(`process.env.VITEST`·스택 검사).
- 개발 서버·next build·playwright 를 띄우지 않는다.
