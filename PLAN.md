---
intent: "PGR30-UICOL2 — F-U5·A-U6·A-U8 의 새 시험 3개가 시험 설정 수집 경로 밖이라 한 번도 안 돌았다. 수집 경로로 옮기고 실제로 돌려 실패를 고친다."
risk: medium
owns:
  - "tests/finance/f-u5-tax-vat-assets.test.ts"
  - "tests/ui/w4_enterprise_approval.test.tsx"
  - "tests/ui/w4_approval_policy.test.tsx"
  - "src/hooks/__tests__/fu5TaxVatAssets.test.ts"
  - "src/components/approval/__tests__/w4EnterpriseApproval.ui.test.tsx"
  - "src/components/approval/__tests__/w4ApprovalPolicy.ui.test.tsx"
  - "src/app/[lang]/approval/enterprise/components/EnterpriseApprovalContent.tsx"
  - "src/app/[lang]/finance/fixed-assets/components/useFixedAssets.ts"
  - "src/app/[lang]/finance/vat/components/VatContent.tsx"
  - "src/app/[lang]/orders/approvals/page.tsx"
  - "src/app/api/approval/policy/route.test.ts"
  - "src/components/approval/enterprise/EnterpriseDocCard.tsx"
  - "src/components/approval/policy/ApprovalPolicyManage.tsx"
  - "src/components/finance/AnalyticsChartContent.tsx"
  - "src/components/finance/__tests__/expenseDashboardTotals.ui.test.tsx"
  - "src/hooks/tax-finance/useTaxInvoiceActions.ts"
  - "src/hooks/useFinanceDashboard.ts"
  - "src/hooks/useInventoryValuation.ts"
  - "src/hooks/useTaxFinance.tsx"
  - "src/hooks/useWorkflowEngine.ts"
  - "REPORT_PGR30-UICOL2.md"
owns_source: "클로드 확인(11-10 10:58) — 3개 레인 커밋을 이 레인에 병합(2d475e90~82bc30fb), owns 는 git diff --name-only rebuild/pgr2-int HEAD 결과 그대로. 수집 경로는 vitest.ui.config.mts:10-16, vitest.config.mts:10. tests/ui 와 tests/finance 는 어느 설정에도 없다."
verify: "npx tsc --noEmit && npx vitest run && npx vitest run -c vitest.ui.config.mts && node scripts/harness/modal-portal-guard.mjs && node scripts/harness/view-inline-guard.mjs"
attempt: 1
open:
  - none
---

포그라운드로만. 하위 에이전트 금지. 커밋하지 마라. BOM 없이. 비밀값 출력 금지. 설계 문서는 읽지 마라.
**기능을 지우거나 항상 503 으로 바꾸거나 단언을 지우거나 느슨하게 하거나 시험 제한 시간을 늘려 통과시키는 것 금지(사장님 규칙). 못 고치면 파일:줄과 이유를 REPORT 에 적고 멈춘다.**

## 원인 (클로드가 확정했다)
vitest.ui.config.mts:10-16 은 src/components/**/__tests__/*.ui.test.tsx 등만 모으고, vitest.config.mts:10 은 src/**/*.test.ts 만 모은다. 그래서 아래 3개 파일은 어디서도 돌지 않았다. 레인들의 통과 보고는 이 시험을 빼고 나온 것이다.

## 할 일
1. git mv 로 옮긴다(내용은 그대로, import 경로만 맞춘다):
   - tests/finance/f-u5-tax-vat-assets.test.ts → src/hooks/__tests__/fu5TaxVatAssets.test.ts (시험 3개, 첫 줄 `// @vitest-environment jsdom` 유지)
   - tests/ui/w4_enterprise_approval.test.tsx → src/components/approval/__tests__/w4EnterpriseApproval.ui.test.tsx (시험 2개)
   - tests/ui/w4_approval_policy.test.tsx → src/components/approval/__tests__/w4ApprovalPolicy.ui.test.tsx (시험 1개)
2. `npx vitest run -c vitest.ui.config.mts` 와 `npx vitest run src/hooks/__tests__/fu5TaxVatAssets.test.ts` 를 돌려 새 파일 3개 이름과 각 결과가 찍힌 원문을 REPORT 에. 시험 수 합계 6개가 모두 실행돼야 한다(6 미만이면 실패로 본다).
3. 실패하는 시험은 owns 안 화면·훅 코드를 고쳐 통과시킨다. 시험이 틀렸다고 판단되면 고치지 말고 그 시험 파일:줄, 기대값, 실제값, 이유를 REPORT 에 적고 멈춘다.
4. 시험의 가짜 fetch 는 경로·메서드·x-company-id 헤더가 맞을 때만 성공을 주고 틀리면 400 을 준다. 지금 그렇지 않은 가짜 fetch 는 그렇게 바꾼다(단언 수는 줄이지 않는다).
5. src/components/finance/__tests__/expenseDashboardTotals.ui.test.tsx 는 F-U5 가 바꿨다 — 바꾼 전후 단언 수를 `git diff rebuild/pgr2-int -- <파일>` 로 세어 REPORT 에(줄었으면 되돌리고 화면 코드를 고친다).
6. 검증: npx tsc --noEmit, npx vitest run, npx vitest run -c vitest.ui.config.mts, node scripts/harness/modal-portal-guard.mjs, node scripts/harness/view-inline-guard.mjs. 요약 줄 원문을 REPORT 최종 검증 절에.

## 금지
- vitest.ui.config.mts:10-16 과 vitest.config.mts:10 수정(옮기는 것으로 해결한다).
- 시험 파일 삭제, it.skip, 단언 삭제·완화, 시험 수 줄이기.
- owns 밖 파일 수정, src/lib/v2/client.ts 수정.
- 서버(src/server, src/app/api 의 route.ts) 수정 — 서버가 막으면 REPORT 에 파일:줄.
