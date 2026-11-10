---
intent: "PGR36-TCOL — 어느 시험 설정에도 안 잡혀 한 번도 돌지 않던 실제 앱 시험 13개를 수집되게 옮기고(돌려서 통과시키고), 수집 경로 게이트가 잡음 폴더(.agents, node_modules)를 대상에서 빼 기준선을 실제 앱 기준으로 다시 잡는다."
risk: medium
owns:
  - "src/components/approval/ApprovalAiBriefingCard.test.tsx"
  - "src/components/billing/AutoPayConsentSection.test.tsx"
  - "src/components/billing/CheckoutConsentBox.test.tsx"
  - "src/components/common/confirm/useConfirm.test.tsx"
  - "src/components/finance/journal/EditDraftJournalModal.test.tsx"
  - "src/components/finance/ledger/EditCounterpartyModal.test.tsx"
  - "src/components/layout/__tests__/AppRootShellMfaI18n.test.tsx"
  - "src/components/seo/JsonLd.test.tsx"
  - "src/components/approval/__tests__/ApprovalAiBriefingCard.ui.test.tsx"
  - "src/components/billing/__tests__/AutoPayConsentSection.ui.test.tsx"
  - "src/components/billing/__tests__/CheckoutConsentBox.ui.test.tsx"
  - "src/components/common/confirm/__tests__/useConfirm.ui.test.tsx"
  - "src/components/finance/journal/__tests__/EditDraftJournalModal.ui.test.tsx"
  - "src/components/finance/ledger/__tests__/EditCounterpartyModal.ui.test.tsx"
  - "src/components/layout/__tests__/AppRootShellMfaI18n.ui.test.tsx"
  - "src/components/seo/__tests__/JsonLd.ui.test.tsx"
  - "vitest.config.mts"
  - "scripts/harness/test-collection-guard.mjs"
  - "scripts/harness/test-collection-guard.test.mjs"
  - "scripts/harness/test-collection-baseline.json"
  - "REPORT_PGR36-TCOL.md"
owns_source: "클로드 확인(11-10 20:25) — 합류 레인 pgr35-all 9bb8d290 의 수집 경로 게이트 기준선(scripts/harness/test-collection-baseline.json 475개) 중 .agents·node_modules 를 뺀 실제 앱 시험 14개를 클로드가 뽑음. 화면 시험 설정 vitest.ui.config.mts:10-16 은 __tests__ 폴더의 .ui.test.tsx 만, 단위 설정 vitest.config.mts:10 은 src 아래 .test.ts 만 모은다. 저장소 맨 위의 [id]/dispose/route.test.ts 와 depreciation/run/route.test.ts 는 git ls-files 에 있는 엉뚱한 위치의 파일이고, packages/core 에는 자체 vitest.config.mts 가 있다. tests/perf/perf-10k.spec.ts 는 성능 측정용이라 이번 범위 밖."
verify: "npx tsc --noEmit && npx vitest run -c vitest.ui.config.mts src/components && npx vitest run scripts/e2e/seed && node scripts/harness/test-collection-guard.test.mjs && node scripts/harness/test-collection-guard.mjs && node scripts/harness/modal-portal-guard.mjs && node scripts/harness/view-inline-guard.mjs"
attempt: 1
open:
  - none
---

포그라운드로만. 하위 에이전트 금지. 커밋하지 마라. BOM 없이. 비밀값 출력 금지.
**시험 삭제·skip·단언 약화 금지. 한 번도 안 돌던 시험이라 돌리면 실패할 수 있다 — 아래 규칙대로 처리하고 못 하면 파일:줄과 이유를 REPORT 에 적고 멈춘다.**

## 할 일
1. **컴포넌트 시험 8개 이동.** owns 앞 8개를 git mv 로 같은 컴포넌트 폴더의 `__tests__/<이름>.ui.test.tsx`(owns 9~16번째 경로)로 옮긴다(내용은 import 경로만 맞춤). `npx vitest run -c vitest.ui.config.mts` 로 돌려 각 파일 결과 원문을 REPORT 에.
   - 실패하면: 시험이 지금 소스와 다른 옛 동작(문구·호출 경로)을 기대하는 것이면 지금 소스 동작에 맞게 시험을 고치고(단언 수 유지 이상), 그 차이를 파일:줄로 REPORT 에. 시험 이름이 보안·동의·결제(AutoPayConsentSection, CheckoutConsentBox, AppRootShellMfaI18n 등)를 가리키는데 소스가 그 보호를 하지 않아 실패하면 **시험을 고치지 말고** 그 파일을 REPORT 에 "소스 회귀 의심"으로 적고 멈춘다(소스는 owns 밖).
2. **scripts/e2e/seed 시험 2개.** vitest.config.mts:10 의 include 에 `'scripts/e2e/seed/**/*.test.ts'` 를 추가하고 돌린다. 통과 원문을 REPORT 에.
3. **packages/core.** packages/core/vitest.config.mts 로 `npx vitest run -c packages/core/vitest.config.mts` 가 core.test.ts 를 실제로 도는지 확인하고 원문을 REPORT 에. 돌면 4번 게이트의 설정 목록에 packages/core/vitest.config.mts 를 추가한다.
4. **수집 경로 게이트(scripts/harness/test-collection-guard.mjs).** 대상 파일 목록에서 `.agents/` 로 시작하는 경로와 `/node_modules/` 가 들어간 경로를 뺀다(다른 저장소·외부 패키지 시험이라 이 앱의 수집 대상이 아님). self-test(test-collection-guard.test.mjs)에 그 두 제외 규칙 시험을 더한다. 그다음 기준선 json 을 다시 만든다 — 남는 것은 tests/perf/perf-10k.spec.ts 와 맨 위 [id]/dispose/route.test.ts·depreciation/run/route.test.ts 정도여야 한다(실제 결과 원문을 REPORT 에).
5. **맨 위 엉뚱한 파일 2개는 지우지 않는다.** `[id]/dispose/route.test.ts` 와 `depreciation/run/route.test.ts` 가 src/app/api 아래 같은 이름 파일과 내용이 같은지 `git diff --no-index` 로 비교한 결과만 REPORT 에 적는다(같으면 "중복 사본 — 사장님 확인 뒤 정리 후보").
6. 검증(포그라운드): verify 전체, 그다음 `npx vitest run` 단위 전체. 요약 줄 원문과 기준선 개수 변화(475 → N)를 REPORT 에.

## 금지
- 소스 파일(시험 아닌 .ts/.tsx) 수정, 시험 삭제·skip, 단언 수 줄이기.
- 게이트에서 .agents·node_modules 외의 경로를 대상에서 빼는 것, 기준선에 새 앱 시험을 넣어 통과시키는 것.
- [id]/·depreciation/ 파일 삭제·이동, tests/perf 이동.
