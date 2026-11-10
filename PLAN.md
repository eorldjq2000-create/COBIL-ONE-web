---
intent: "PGR30-AU3 — 조사 보고서(ag-inv-au/REPORT_AG-INV-AU.md)의 해당 묶음 절을 그대로 이행: 화면·서버를 v2 로 실제 연결하고 실패하는 시험부터."
risk: medium
bundle: "W4 화면 연결 — 조사 보고서가 컴포넌트 3~6개 단위로 나눈 묶음 하나."
owns:
  - "src/components/approval/components/ApprovalDetailModal.tsx"
  - "src/components/approval/components/ApprovalActionFooter.tsx"
  - "src/components/approval/components/ApprovalDocInfoGrid.tsx"
  - "src/components/approval/components/ApprovalCommentHistory.tsx"
  - "src/components/approval/ApprovalTimelineWidget.tsx"
  - "src/hooks/approval/useApprovalWithdraw.ts"
  - "src/hooks/approval-dashboard/approvalProcessActions.ts"
  - "src/hooks/approval-dashboard/approvalWithdrawActions.ts"
  - "src/hooks/approval/useApprovalWithdraw.test.ts"
  - "src/lib/approval/lineHelpers.withdraw.test.ts"
  - "tests/ui/w4_approval_detail_actions.test.tsx"
  - "REPORT_PGR30-AU3.md"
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

### 묶음 3: A-U3 — 결재 상세 모달, 승인/반려/회수 처리 및 타임라인 연결
- **목적**: 결재 문서 상세 조회 시 v2 `approval-instances` 및 `approval-step-instances`를 조회하고, 승인/반려/회수 액션을 v2 `/api/v2/engines/approval/act`로 호출.
- **owns 범위 (컴포넌트·훅 6개, 시험 3개)**:
  - `src/components/approval/components/ApprovalDetailModal.tsx`
  - `src/components/approval/components/ApprovalActionFooter.tsx`
  - `src/components/approval/components/ApprovalDocInfoGrid.tsx`
  - `src/components/approval/components/ApprovalCommentHistory.tsx`
  - `src/components/approval/ApprovalTimelineWidget.tsx`
  - `src/hooks/approval/useApprovalWithdraw.ts`
  - `src/hooks/approval-dashboard/approvalProcessActions.ts`
  - `src/hooks/approval-dashboard/approvalWithdrawActions.ts`
  - `src/hooks/approval/useApprovalWithdraw.test.ts`
  - `src/lib/approval/lineHelpers.withdraw.test.ts`
  - `tests/ui/w4_approval_detail_actions.test.tsx` (신규 제안)
- **실패하는 시험 후보 (이름과 단언)**:
  - 시험명: `should process approve and withdraw via v2 act endpoint`
  - 단언 1: `expect(fetchMock).toHaveBeenCalledWith('/api/v2/engines/approval/act', expect.objectContaining({ method: 'POST', body: expect.stringContaining('"action":"APPROVE"') }))`
  - 단언 2: `expect(fetchMock).toHaveBeenCalledWith('/api/v2/engines/approval/act', expect.objectContaining({ method: 'POST', body: expect.stringContaining('"action":"WITHDRAW"') }))`
- **서버가 "없음"이라 막히는 항목**:
  - **결재 예약 승인(`RESERVE`)**: v2 엔진에 차례 전 사전 예약 승인 로직 부재 (임시 숨김 처리 또는 상태 전이 스키마 확장 필요).
  - **직인 등록(`POST /api/workflow/stamp/register`)**: 사원 직인 URL 저장 전용 v2 라우트 부재.
  - **위변조 검증(`GET /api/approval/verify`)**: 클라이언트 WORM 해시 검증 v2 API 부재.


## 금지
- 기능·분기·라우트 삭제, 항상 503, 단언 삭제·완화, 시험 제한 시간 늘리기, 요청과 무관하게 성공을 주는 가짜 fetch.
- owns 밖 파일 수정, 커밋, 공용 클라이언트 src/lib/v2/client.ts 수정.
- 새 파일 200줄 초과(line-guard) — 시험은 새 파일로 나눈다.
- 아래 옛 데이터 출처 줄(조사 보고서 대조표)을 그대로 남긴 채 통과시키는 것. 각 줄은 v2 엔드포인트 호출로 바뀌어야 한다:
  | `[lang]/approval/page.tsx` | `approvalProcessActions.ts` (`src/hooks/approval-dashboard/`) | 옛 API 호출 · `approvalProcessActions.ts:22, 94`<br>`POST /api/approval/approve`<br>(`action: "RESERVE"`, `action: "PROCESS"`) | `src/app/api/v2/engines/approval/act/route.ts` | **승인/반려**: `POST /api/v2/engines/approval/act/route.ts`<br>**예약 승인**: 없음 (v2 엔진 미지원) |
  | `[lang]/approval/page.tsx` | `approvalWithdrawActions.ts` (`src/hooks/approval-dashboard/`) | 옛 API 호출 · `approvalWithdrawActions.ts:23, 58`<br>`POST /api/approval/approve`<br>(`action: "WITHDRAW"`, `action: "RESUBMIT"`) | `src/app/api/v2/engines/approval/act/route.ts`<br>`src/app/api/v2/r/[resource]/[id]/cancel/route.ts` (`approval-instances`) | **회수**: `POST /api/v2/engines/approval/act/route.ts` (`action: "WITHDRAW"`)<br>**재상신**: `POST /api/v2/engines/approval/submit/route.ts` |
  | `[lang]/approval/page.tsx` | `ApprovalDetailModal.tsx` (`src/components/approval/components/`) | 옛 API · `ApprovalDetailModal.tsx:80`<br>`POST /api/workflow/stamp/register`<br>하위 훅(`useApprovalWithdraw`, `useApprovalIntegrity`) | `src/app/api/v2/engines/approval/act/route.ts`<br>`src/app/api/v2/r/[resource]/route.ts` (`approval-actions`, readOnly: true) | **승인/반려/회수**: `POST /api/v2/engines/approval/act/route.ts`<br>**직인 등록**: 없음 (사원 직인 v2 업데이트 라우트 부재)<br>**예약 승인**: 없음 |
  | `[lang]/approval/page.tsx` | `useApprovalWithdraw.ts` (`src/hooks/approval/`) | `withdrawApprovalDocAction` (`approvalWithdrawActions.ts:23`) 경유 `POST /api/approval/approve` | `src/app/api/v2/engines/approval/act/route.ts` (`action: "WITHDRAW"`) | **결재 회수**: `POST /api/v2/engines/approval/act/route.ts` |
