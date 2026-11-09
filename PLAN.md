---
intent: "W4-AU2 — 조사 보고서(A:/lanes/ag-inv-au/REPORT_AG-INV-AU.md)의 해당 묶음 절을 그대로 이행: 화면·서버를 v2 로 실제 연결하고 실패하는 시험부터."
risk: medium
bundle: "W4 화면 연결 — 조사 보고서가 컴포넌트 3~6개 단위로 나눈 묶음 하나."
owns:
  - "src/components/approval/ApprovalFormModal.tsx"
  - "src/components/approval/approval-form/useApprovalFormData.ts"
  - "src/components/approval/approval-form/useApprovalFormSubmit.ts"
  - "src/components/approval/approval-form/ApproverLineSelector.tsx"
  - "src/components/approval/approval-form/GeneralFormSection.tsx"
  - "src/components/approval/approval-form/LeaveFormSection.tsx"
  - "src/hooks/approval-dashboard/approvalActions.ts"
  - "src/hooks/approval-dashboard/approvalActions.test.ts"
  - "tests/ui/w4_approval_form_submit.test.tsx"
  - "REPORT_W4-AU2.md"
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

### 묶음 2: A-U2 — 신규 결재 기안 작성 및 결재선 지정 모달 연결
- **목적**: 결재 기안서/휴가신청서/지출결의서 작성 폼에서 직원 목록을 v2 `/api/v2/r/employees`로 가져오고, 기안 상신 시 v2 `/api/v2/engines/approval/submit`을 호출.
- **owns 범위 (컴포넌트·훅 6개, 시험 2개)**:
  - `src/components/approval/ApprovalFormModal.tsx`
  - `src/components/approval/approval-form/useApprovalFormData.ts`
  - `src/components/approval/approval-form/useApprovalFormSubmit.ts`
  - `src/components/approval/approval-form/ApproverLineSelector.tsx`
  - `src/components/approval/approval-form/GeneralFormSection.tsx`
  - `src/components/approval/approval-form/LeaveFormSection.tsx`
  - `src/hooks/approval-dashboard/approvalActions.ts`
  - `src/hooks/approval-dashboard/approvalActions.test.ts`
  - `tests/ui/w4_approval_form_submit.test.tsx` (신규 제안)
- **실패하는 시험 후보 (이름과 단언)**:
  - 시험명: `should submit approval draft via v2 submit endpoint`
  - 단언 1: `expect(fetchMock).toHaveBeenCalledWith('/api/v2/engines/approval/submit', expect.objectContaining({ method: 'POST', body: expect.stringContaining('"document_type"') }))`
  - 단언 2: `expect(useApprovalFormDataResult.availableStaff[0]).toHaveProperty('id')`
  - 단언 3: `expect(screen.queryByText('Firestore')).toBeNull()`
- **서버가 "없음"이라 막히는 항목**:
  - 원문서가 없는 독립 기안(단순 텍스트 품의)의 경우, submit API가 `document_id: UUID`를 필수로 요구함 (`SubmitApprovalSchema`). 독립 품의용 기본 문서 생성 메커니즘 또는 `approval-instances` 직접 생성 계약 명확화 필요.

