---
intent: BASE-REQ — 사장님 결정(2026-10-06 "기본 모듈은 필수야") 기본(core: 창고·재고·거래처·캘린더·사내톡) 모듈을 모든 구독의 필수로. 지금은 core 도 선택 해제가 가능해 영업만 산 회사는 출하가 막히고(재고 API 차단), 생산만 산 회사는 재고 화면을 못 본다. 할인 계산은 바꾸지 않는다(클로드 결정 A: core 도 할인 개수에 포함 → 가격 그대로).
risk: high
owns:
  - src/lib/subscription/moduleCatalog.ts
  - src/lib/subscription/coreRequired.test.ts
  - src/app/api/portone/prepare-subscription/route.ts
  - src/app/api/portone/pay-with-credits/route.ts
  - src/app/api/portone/prepare-subscription/route.coreRequired.test.ts
  - src/app/api/portone/pay-with-credits/route.coreRequired.test.ts
  - src/app/[lang]/settings/billing/components/useBillingPricing.ts
  - src/app/[lang]/settings/billing/components/tabs/SubscriptionModuleTab.tsx
  - PROGRESS_BASEREQ.md
owns_source: 클로드가 읽고 확인 — moduleCatalog.ts:15-26(core sellable, price 10000), :121-130(isPurchasable), prepare-subscription/route.ts:7(moduleCatalog import)·:85-92(modules required:false 로 computeSubscriptionTotal — 199줄), pay-with-credits/route.ts:9·:36·:59·:80(187줄), useBillingPricing.ts:43-54(활성 모듈로 초기 선택, toggleModule 무조건 반전), SubscriptionModuleTab.tsx:64-81(module.required 스타일 분기). 기존 결제 테스트 30여 개가 selectedModules 에 core 없이 요청({sales:true} 17건 등) — 아래 규칙으로 깨지지 않게 설계
verify: node scripts/harness/view-inline-guard.mjs && npx tsc --noEmit -p . && npx vitest run src/lib/subscription src/lib/billing src/app/api/portone "src/app/[lang]/settings/billing" && node scripts/harness/line-guard.mjs && npx eslint --max-warnings 0 src/lib/subscription/moduleCatalog.ts src/app/api/portone/prepare-subscription/route.ts src/app/api/portone/pay-with-credits/route.ts "src/app/[lang]/settings/billing/components/useBillingPricing.ts" "src/app/[lang]/settings/billing/components/tabs/SubscriptionModuleTab.tsx"
attempt: 2
prior_failure:
  - 1차는 쿼터 소진(429)으로 중단 — 구현(moduleCatalog 판정 함수·두 라우트 거절·화면)과 기존 테스트 회사 목 수정, 새 테스트 3개가 작업 트리에 남아 있다. 같은 날 다른 레인이 부분 verify 만 돌려 view-inline 게이트를 놓친 적이 있어 verify 에 그 게이트를 추가함
open:
  - none
---

# attempt 2 — 이어서
작업 트리(`git status`·`git diff`)에 1차 결과가 있다. 다시 쓰지 말고 **verify 를 돌려 실패만 고친 뒤** 커밋하라. 아래 1~4절 규칙은 그대로. 특히 기존 테스트는 회사 목에 `activeModules.core` 를 넣는 것 외 수정 금지.

# BASE-REQ — 기본 모듈 필수

포그라운드로만. `npm install` 금지. 먼저 owns 의 소스 5개와 `prepare-subscription/route.test.ts`·`pay-with-credits/route.test.ts` 의 회사 목(activeModules) 구성을 끝까지 읽어라.

## 1. 판정 함수 (moduleCatalog.ts — 기존 import 줄에 이름만 추가해 쓰므로 라우트에 import 줄이 늘지 않는다)
```ts
export const REQUIRED_MODULE_IDS: readonly ModuleId[] = ['core'];
export function isRequiredModule(id: string): boolean { return (REQUIRED_MODULE_IDS as readonly string[]).includes(id); }
/** 필수 모듈이 이번 선택에도 없고 회사에서 ACTIVE/TRIAL 도 아니면 그 id 목록. */
export function missingRequiredModules(selected: Record<string, unknown> | null | undefined, activeModules?: Record<string, { status?: string } | undefined>): string[]
```
- 선택 판정은 truthy(`selected?.[id]`). 회사 쪽은 `status === 'ACTIVE' || 'TRIAL'`.
- **규칙의 이유**: 기간 중 추가처럼 core 가 이미 켜진 회사가 다른 모듈만 보내는 요청은 통과해야 한다.

## 2. 서버 거절 (두 라우트)
- `prepare-subscription/route.ts`·`pay-with-credits/route.ts`: 요청 본문 검증 직후, 회사 문서(activeModules)를 읽은 뒤 가장 이른 지점에서 `missingRequiredModules(selectedModules, companyData.activeModules).length > 0` 이면 `NextResponse.json({ error: 'CORE_MODULE_REQUIRED', message: '기본 모듈은 모든 구독에 필수입니다.' }, { status: 400 })`. **어떤 쓰기(결제 대기 문서·크레딧 차감·멱등 키)보다도 앞**.
- import 는 기존 `from '@/lib/subscription/moduleCatalog'` 줄에 이름만 추가. **prepare-subscription 은 200줄 이하**(지금 199) — 거절은 한 줄로.
- 할인·가격 계산(`required: false`)은 **바꾸지 마라**.

## 3. 화면
- `useBillingPricing.ts`: 초기 선택(:43-50)에서 `core` 를 항상 true 로 포함. `toggleModule` 은 `isRequiredModule(id)` 면 아무것도 하지 않음.
- `SubscriptionModuleTab.tsx`: `module.required || isRequiredModule(module.id)` 일 때 기존 required 스타일(cursor-default) + 모듈 이름 옆 작은 배지 `필수`(기존 배지 스타일 재사용, 없으면 text-xs 회색 테두리). 다른 UI 변경 금지.

## 4. 테스트
- 새 `src/lib/subscription/coreRequired.test.ts`: missingRequiredModules — (a) {sales:true}, 회사 core 없음 → ['core'] (b) {sales:true}, 회사 core ACTIVE → [] (c) {sales:true}, core TRIAL → [] (d) {core:true} → [] (e) {core:'yes'} → [] (truthy) (f) {core:false}, 회사 core EXPIRED → ['core'] (g) null 선택 → ['core'].
- 새 `route.coreRequired.test.ts` 2개(각 라우트): core 없음+회사 core 없음 → 400 CORE_MODULE_REQUIRED **이고 Firestore 쓰기 0회·결제 준비/크레딧 차감 0회**; core 없음+회사 core ACTIVE → 400 아님(기존 흐름 진행).
- **기존 테스트가 이 규칙으로 깨지면**: 그 테스트의 **회사 목에 `activeModules.core = { status: 'ACTIVE' }` 를 넣는 것만** 허용(selectedModules·금액 단언·기대 상태코드는 한 글자도 바꾸지 마라). 그래도 깨지면 멈추고 PROGRESS 에 테스트 이름·이유를 적어라. 깨진 테스트 파일은 이 경우에 한해 수정 허용(owns 밖이지만 위 한 가지 변경만) — 수정한 파일 목록을 PROGRESS 에 반드시 적는다.
- 새 테스트 파일 200줄 이하.

## 금지
가격·할인 계산 변경, 웹훅/verify 라우트 수정, 테스트 단언 변경, 환경 감지 분기, `typeof` SDK 분기, 하네스 전체 실행, push, 금고 접근.

## 끝
verify 포그라운드 통과 후 owns 와 (위 규칙으로 고친) 테스트 파일만 add 해서 `git -c core.hooksPath=/dev/null commit -m "feat(billing): BASE-REQ 기본(core) 모듈 필수 — 결제 준비·크레딧 결제에서 core 미선택+미보유 시 400 CORE_MODULE_REQUIRED(쓰기 전 거절), 결제 화면 core 고정·필수 배지, 할인 계산 불변"`
`PROGRESS_BASEREQ.md`: 변경 요약, 테스트 이름, 회사 목만 고친 기존 테스트 파일 목록, verify 끝 10줄.
