---
intent: "PGR30-AU6 — 조사 보고서(ag-inv-au/REPORT_AG-INV-AU.md)의 해당 묶음 절을 그대로 이행: 화면·서버를 v2 로 실제 연결하고 실패하는 시험부터."
risk: medium
bundle: "W4 화면 연결 — 조사 보고서가 컴포넌트 3~6개 단위로 나눈 묶음 하나."
owns:
  - "src/app/[lang]/approval/enterprise/page.tsx"
  - "src/app/[lang]/approval/enterprise/components/EnterpriseApprovalContent.tsx"
  - "src/components/approval/enterprise/EnterpriseHeader.tsx"
  - "src/components/approval/enterprise/EnterpriseKpiCards.tsx"
  - "src/components/approval/enterprise/EnterpriseDocCard.tsx"
  - "src/components/approval/enterprise/EnterpriseRejectModal.tsx"
  - "src/hooks/useWorkflowEngine.ts"
  - "src/server/engines/approval/approval.test.ts"
  - "tests/ui/w4_enterprise_approval.test.tsx"
  - "REPORT_PGR30-AU6.md"
owns_source: "클로드 확인(11-10) — 위 보고서의 묶음 절 owns 목록을 그대로 옮김(백틱 경로 추출). 통합 브랜치 da9e9ef3 기준."
verify: "npx tsc --noEmit && npx vitest run && node scripts/harness/modal-portal-guard.mjs && node scripts/harness/view-inline-guard.mjs && node scripts/harness/line-guard.mjs"
attempt: 1
open:
  - none
---

포그라운드로만. 하위 에이전트 금지. 커밋하지 마라. BOM 없이. 비밀값 출력 금지. 설계 문서는 읽지 마라.
**기능을 지우거나 항상 503 으로 바꾸거나 단언을 지우거나 느슨하게 하거나 시험 제한 시간을 늘려 통과시키는 것 금지(사장님 규칙). 가짜 fetch 가 요청 내용과 상관없이 성공을 주는 시험 금지 — 목은 경로·메서드·x-company-id 헤더가 맞을 때만 성공을 돌려준다. 못 고치면 파일:줄과 이유를 REPORT 에 적고 멈춘다.**

## 할 일 — 아래 절이 계약 본문이다(보고서에서 그대로 옮김)
1. 아래 "실패하는 시험 후보"를 먼저 쓰고 실패를 확인(원문을 REPORT 에).
2. 아래 목적대로 owns 안의 화면·훅·서버를 고쳐 시험을 통과시킨다. owns 밖 파일을 고쳐야 통과하는 경우 그 파일은 고치지 말고 REPORT 에 파일:줄과 이유.
3. 검증(포그라운드, Postgres 127.0.0.1:5432 확인 후): npx tsc --noEmit, npx vitest run, npx vitest run -c vitest.ui.config.mts, 서버 파일을 바꿨으면 npx vitest run -c vitest.pg.config.mts. 요약 줄 원문을 REPORT 최종 검증 절에.

### 묶음 6: A-U6 — 엔터프라이즈 자동전결 화면 연결
- **목적**: 엔터프라이즈 전결 화면(`[lang]/approval/enterprise`)에서 Firestore `Workflow_Docs` 대신 v2 `/api/v2/r/approval-instances`와 `/api/v2/engines/approval/act`를 연결.
- **owns 범위 (컴포넌트·훅 5개, 시험 2개)**:
  - `src/app/[lang]/approval/enterprise/page.tsx`
  - `src/app/[lang]/approval/enterprise/components/EnterpriseApprovalContent.tsx`
  - `src/components/approval/enterprise/EnterpriseHeader.tsx`
  - `src/components/approval/enterprise/EnterpriseKpiCards.tsx`
  - `src/components/approval/enterprise/EnterpriseDocCard.tsx`
  - `src/components/approval/enterprise/EnterpriseRejectModal.tsx`
  - `src/hooks/useWorkflowEngine.ts`
  - `src/server/engines/approval/approval.test.ts`
  - `tests/ui/w4_enterprise_approval.test.tsx` (신규 제안)
- **실패하는 시험 후보 (이름과 단언)**:
  - 시험명: `should fetch enterprise workflow instances from v2 r/approval-instances`
  - 단언 1: `expect(fetchMock).toHaveBeenCalledWith(expect.stringContaining('/api/v2/r/approval-instances'), expect.anything())`
  - 단언 2: `expect(fetchMock).toHaveBeenCalledWith('/api/v2/engines/approval/act', expect.objectContaining({ method: 'POST', body: expect.stringContaining('"action":"APPROVE"') }))`
- **서버가 "없음"이라 막히는 항목**:
  - Firestore의 실시간 동기화(`onSnapshot`)를 대체할 v2 주기적 폴링 또는 상태 갱신 트리거 연동.


## 금지
- 기능·분기·라우트 삭제, 항상 503, 단언 삭제·완화, 시험 제한 시간 늘리기, 요청과 무관하게 성공을 주는 가짜 fetch.
- owns 밖 파일 수정, 커밋, 공용 클라이언트 src/lib/v2/client.ts 수정.
- 새 파일 200줄 초과(line-guard) — 시험은 새 파일로 나눈다.
- 아래 옛 데이터 출처 줄(조사 보고서 대조표)을 그대로 남긴 채 통과시키는 것. 각 줄은 v2 엔드포인트 호출로 바뀌어야 한다:
  | `[lang]/approval/enterprise/page.tsx` | `useWorkflowEngine.ts` (`src/hooks/`) | Firestore 직접 · `useWorkflowEngine.ts:67`<br>`Companies/{company_code}/Workflow_Docs` (`onSnapshot`)<br>옛 API · `useWorkflowEngine.ts:108`<br>`POST /api/approval/approve` (`action: "PROCESS", collectionName: "Workflow_Docs"`) | `src/app/api/v2/engines/approval/inbox/route.ts`<br>`src/app/api/v2/r/[resource]/route.ts` (`approval-instances`, filters: document_type) | **전결 승인/반려**: `POST /api/v2/engines/approval/act/route.ts`<br>(자동 전결선 산출 `buildApprovalLineByAmount`는 서버 definition rule로 이관) |
