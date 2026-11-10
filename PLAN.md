---
intent: "PGR32-UICOL3 — A-U1·A-U2·F-U1·F-U2·F-U3 의 새 시험 5개가 시험 설정 수집 경로 밖이라 한 번도 안 돌았다. 수집 경로로 옮기고 실제로 돌려 실패를 고친다. 흔들리는 시험 보정(CX-FLAKY)의 화면 시험 수정도 F-U5 버전 위에 다시 적용한다."
risk: medium
owns:
  - "tests/finance/f-u1-ledger-journal.test.ts"
  - "tests/finance/f-u2-openitem-aging.test.ts"
  - "tests/finance/f-u3-bank-treasury.test.ts"
  - "tests/ui/w4_approval_dashboard.test.tsx"
  - "tests/ui/w4_approval_form_submit.test.tsx"
  - "src/hooks/__tests__/fu1LedgerJournal.test.ts"
  - "src/hooks/__tests__/fu2OpenItemAging.test.ts"
  - "src/hooks/__tests__/fu3BankTreasury.test.ts"
  - "src/components/approval/__tests__/w4ApprovalDashboard.ui.test.tsx"
  - "src/components/approval/__tests__/w4ApprovalFormSubmit.ui.test.tsx"
  - "src/components/finance/__tests__/expenseDashboardTotals.ui.test.tsx"
  - "src/app/[lang]/finance/bank/components/BankContent.tsx"
  - "src/components/approval/ApprovalFormModal.tsx"
  - "src/components/approval/approval-form/useApprovalFormData.ts"
  - "src/components/finance/CashFlowForecastPanel.tsx"
  - "src/components/finance/bank/BankCreateAccountModal.tsx"
  - "src/components/finance/ledger/useGeneralLedger.ts"
  - "src/components/finance/yearClose/useYearClose.ts"
  - "src/hooks/approval-dashboard/approvalActions.test.ts"
  - "src/hooks/approval-dashboard/approvalActions.ts"
  - "src/hooks/approval-dashboard/fetchApprovalData.ts"
  - "src/hooks/finance/journal/useJournalApi.ts"
  - "src/hooks/finance/useBankReconcile.ts"
  - "src/hooks/finance/useClientLedger.ts"
  - "src/hooks/finance/useFinancialStatements.ts"
  - "src/hooks/finance/useJournalEntries.ts"
  - "src/hooks/finance/useLedgerAllocations.ts"
  - "src/hooks/useAgingChart.ts"
  - "src/hooks/useApprovalDashboard.ts"
  - "src/hooks/useTreasuryFlows.ts"
  - "REPORT_PGR32-UICOL3.md"
owns_source: "클로드 확인(11-10 13:00) — 5개 레인 커밋을 이 레인에 병합, owns 는 git diff --name-only rebuild/pgr2-int HEAD 결과 그대로 + 옮길 새 경로 + expenseDashboardTotals.ui.test.tsx(CX-FLAKY 충돌 파일). 수집 경로는 vitest.ui.config.mts:10-16, vitest.config.mts:10. CX-FLAKY 변경 원문은 A:/lanes/cx-flaky 커밋 b6a51711."
verify: "npx tsc --noEmit && npx vitest run && npx vitest run -c vitest.ui.config.mts && node scripts/harness/modal-portal-guard.mjs && node scripts/harness/view-inline-guard.mjs"
attempt: 1
open:
  - none
---

포그라운드로만. 하위 에이전트 금지. 커밋하지 마라. BOM 없이. 비밀값 출력 금지. 설계 문서는 읽지 마라.
**기능을 지우거나 항상 503 으로 바꾸거나 단언을 지우거나 느슨하게 하거나 시험 제한 시간을 늘려 통과시키는 것 금지(사장님 규칙). 못 고치면 파일:줄과 이유를 REPORT 에 적고 멈춘다.**

## 원인 (클로드가 확정했다)
vitest.ui.config.mts:10-16 은 src/components/**/__tests__/*.ui.test.tsx 등만 모으고, vitest.config.mts:10 은 src/**/*.test.ts 만 모은다. 아래 5개 파일은 어디서도 돌지 않았다. 앞선 PGR30-UICOL 은 같은 방법으로 옮겨 11개 시험을 실제로 돌렸다(선례).

## 할 일
1. git mv 로 옮긴다(내용 그대로, import 경로만 맞춘다. 첫 줄 `// @vitest-environment jsdom` 유지):
   - tests/finance/f-u1-ledger-journal.test.ts → src/hooks/__tests__/fu1LedgerJournal.test.ts (시험 3개)
   - tests/finance/f-u2-openitem-aging.test.ts → src/hooks/__tests__/fu2OpenItemAging.test.ts (시험 2개)
   - tests/finance/f-u3-bank-treasury.test.ts → src/hooks/__tests__/fu3BankTreasury.test.ts (시험 2개)
   - tests/ui/w4_approval_dashboard.test.tsx → src/components/approval/__tests__/w4ApprovalDashboard.ui.test.tsx (시험 1개)
   - tests/ui/w4_approval_form_submit.test.tsx → src/components/approval/__tests__/w4ApprovalFormSubmit.ui.test.tsx (시험 1개)
2. 옮긴 파일을 실행해 이름과 결과가 찍힌 원문을 REPORT 에. 합계 9개 시험이 모두 실행돼야 한다(9 미만이면 실패로 본다).
3. 실패하는 시험은 owns 안 화면·훅 코드를 고쳐 통과시킨다. 시험이 틀렸다고 판단되면 고치지 말고 시험 파일:줄, 기대값, 실제값, 이유를 REPORT 에 적고 멈춘다.
4. 가짜 fetch 는 경로·메서드·x-company-id 가 맞을 때만 성공, 틀리면 400. 아니면 그렇게 바꾼다(단언 수 유지 이상).
5. CX-FLAKY 재적용: src/components/finance/__tests__/expenseDashboardTotals.ui.test.tsx 에 `git -C A:/lanes/cx-flaky show b6a51711 -- src/components/finance/__tests__/expenseDashboardTotals.ui.test.tsx` 의 두 가지만 지금 파일 위에 다시 넣는다: (a) 파일 위쪽 `vi.mock('recharts', ...)` 블록(ResponsiveContainer·LineChart 는 children 만 렌더, Line·Tooltip 은 null), (b) 없음. CX_PROFILE console.info 줄은 넣지 마라. 단언은 지금 파일 그대로.
6. 검증: npx tsc --noEmit, npx vitest run, npx vitest run -c vitest.ui.config.mts, 가드 2개. 요약 줄 원문을 REPORT 최종 검증 절에.

## 금지
- vitest.ui.config.mts:10-16 과 vitest.config.mts:10 수정.
- 시험 파일 삭제, it.skip, 단언 삭제·완화, 시험 수 줄이기.
- owns 밖 파일 수정, src/lib/v2/client.ts 수정, 서버(src/server, src/app/api) 수정.
