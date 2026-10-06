---
intent: C4b attempt 2 — 클로드 검수 정정(cb4901b4 위). ① useAutoPayCheckout.ts:119 resumeFromRedirect 가 어디서도 호출되지 않음(호출부 0건) → 모바일 리다이렉트 복귀 시 activate 안 됨 ② useAutoPayCheckout.ts:33 `isAutoPayReady = true` 기본값 + 호출부(useBillingPaymentActions)가 값을 안 넘김 → 클라이언트 플래그 확인이 사실상 꺼짐.
risk: low
owns:
  - src/app/[lang]/settings/billing/components/useAutoPayCheckout.ts
  - src/app/[lang]/settings/billing/components/useAutoPayCheckout.wiring.test.ts
  - src/app/[lang]/settings/billing/components/useAutoPayCheckout.test.ts
  - REPORT_AUTOPAY_UI.md
owns_source: 클로드 확인 — grep "resumeFromRedirect" 결과 정의(:119)·return(:173) 뿐, useBillingPaymentActions.ts 는 `useAutoPayCheckout({ apiFetch, t })` 로만 호출. FeatureFlagContext 는 isAutoPayReady 를 전역 문서에서 제공(useFeatureFlags 훅 — 파일에서 export 이름 확인)
verify: npx tsc --noEmit -p . && npx eslint --max-warnings=0 "src/app/[lang]/settings/billing/components/useAutoPayCheckout.ts" && npx vitest run "src/app/[lang]/settings/billing" && node scripts/harness/line-guard.mjs
attempt: 2
prior_failure:
  - 리다이렉트 복귀 함수를 만들고 호출부를 안 붙임(정의만 있고 진입점 연결 0)
open:
  - none
---

# C4b attempt 2

포그라운드로만. `npm install` 금지. 설계 문서 읽지 마라. 하위 에이전트 금지. 200줄 이하.

1. `useAutoPayCheckout.ts`: `isAutoPayReady` 를 옵션 기본값으로 받지 말고 **훅 안에서 FeatureFlagContext 의 훅으로 읽는다**(옵션 필드 제거). 꺼져 있으면 run·resumeFromRedirect 모두 발급·activate 0.
2. 같은 훅 안에 `useEffect(() => { resumeFromRedirect() }, [])` 를 추가해 훅이 마운트될 때(결제 화면 진입·복귀) 한 번 실행되게 한다. 쿼리에 billingKey·code 가 없으면 아무것도 안 한다(지금 로직 그대로). 처리 후 `window.history.replaceState` 로 쿼리의 billingKey·code 를 지워 새로고침 시 재실행 방지.
3. 기존 테스트 파일은 옵션 제거 때문에 깨지는 **목 구성만**(FeatureFlagContext 훅 목) 고쳐도 된다 — expect 삭제·수정 금지. 그 외 새 테스트는 `useAutoPayCheckout.wiring.test.ts`: 마운트 시 쿼리 billingKey + sessionStorage pending → activate 1회 + 쿼리 제거 / 쿼리 없음 → activate 0 / 플래그 꺼짐 + 쿼리 billingKey → activate 0.

## 끝
owns + (깨진 목만 고친 경우) 기존 테스트 파일 add → `git -c core.hooksPath=/dev/null commit -m "fix(billing-ui): C4b 모바일 복귀 처리 연결(마운트 시 1회·쿼리 제거)·자동결제 플래그를 컨텍스트에서 읽기"`
`REPORT_AUTOPAY_UI.md` 하단 "attempt 2": 변경 3줄, verify 끝 10줄.

## 금지
owns 밖 수정(단 위 3번의 기존 테스트 목 수정은 허용), expect 삭제, 테스트 환경 감지 분기, typeof 메서드 분기, push, 금고 접근.
