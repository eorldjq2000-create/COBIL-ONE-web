---
intent: "W4-FU3 — 조사 보고서(A:/lanes/ag-inv-fu/REPORT_AG-INV-FU.md)의 해당 묶음 절을 그대로 이행: 화면·서버를 v2 로 실제 연결하고 실패하는 시험부터."
risk: medium
bundle: "W4 화면 연결 — 조사 보고서가 컴포넌트 3~6개 단위로 나눈 묶음 하나."
owns:
  - "src/app/[lang]/finance/bank/components/BankContent.tsx"
  - "src/hooks/finance/useBankReconcile.ts"
  - "src/components/finance/bank/BankCreateAccountModal.tsx"
  - "src/hooks/useTreasuryFlows.ts"
  - "src/components/finance/CashFlowForecastPanel.tsx"
  - "tests/finance/f-u3-bank-treasury.test.ts"
  - "REPORT_W4-FU3.md"
owns_source: "클로드 확인(11-10) — 위 보고서의 묶음 절 owns 목록을 그대로 옮김(백틱 경로 추출). 통합 브랜치 da9e9ef3 기준."
verify: "npx tsc --noEmit && npx vitest run"
attempt: 1
open:
  - none
---

포그라운드로만. 하위 에이전트 금지. 커밋하지 마라. BOM 없이. 비밀값 출력 금지. 설계 문서는 읽지 마라.
**기능을 지우거나 항상 503 으로 바꾸거나 단언을 지우거나 느슨하게 하거나 시험 제한 시간을 늘려 통과시키는 것 금지(사장님 규칙). 가짜 fetch 가 요청 내용과 상관없이 성공을 주는 시험 금지 — 목은 경로·메서드·x-company-id 헤더가 맞을 때만 성공을 돌려준다. 못 고치면 파일:줄과 이유를 REPORT 에 적고 멈춘다.**

## 할 일 — 아래 절이 계약 본문이다(보고서에서 그대로 옮김)
1. 아래 "실패하는 시험 후보"를 먼저 쓰고 실패를 확인(원문을 REPORT 에).
2. 아래 목적대로 owns 안의 화면·훅·서버를 고쳐 시험을 통과시킨다. owns 밖 파일이 필요하면 고치지 말고 REPORT 에 파일:줄과 이유.
3. 검증(포그라운드, Postgres 127.0.0.1:5432 확인 후): npx tsc --noEmit, npx vitest run, npx vitest run -c vitest.ui.config.mts, 서버 파일을 바꿨으면 npx vitest run -c vitest.pg.config.mts. 요약 줄 원문을 REPORT 최종 검증 절에.

### 묶음 3: `F-U3` [자금수지, 은행 계좌 & 대사 (Bank Reconcile & Treasury)]
- **목표**: 법인 은행 계좌 관리, 통장 대사 세션/매칭, 일일 자금수지 및 현금흐름 예측 화면의 v2 전환.
- **owns**:
  - `src/app/[lang]/finance/bank/components/BankContent.tsx`
  - `src/hooks/finance/useBankReconcile.ts`
  - `src/components/finance/bank/BankCreateAccountModal.tsx`
  - `src/hooks/useTreasuryFlows.ts`
  - `src/components/finance/CashFlowForecastPanel.tsx`
  - `tests/finance/f-u3-bank-treasury.test.ts` (신규 시험)
- **실패하는 시험 후보 및 단언**:
  1. `it('should fetch bank reconciliation candidates from v2 engine')`:
     - 단언: `expect(fetchMock).toHaveBeenCalledWith(expect.stringContaining('/api/v2/engines/bankrec/'), expect.anything())`
  2. `it('should submit treasury cash flow plan item to /api/v2/finance/treasury')`:
     - 단언: `expect(fetchMock).toHaveBeenCalledWith('/api/v2/finance/treasury', expect.objectContaining({ method: 'POST', body: expect.stringContaining('"action":"ADD_ITEMS"') }))`
- **서버 '없음' 블로커**:
  - 은행 계좌 자동 스크래핑(CODEF/오픈뱅킹 수집) outbox 트리거 엔드포인트 부재.

