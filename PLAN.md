---
intent: "PGR34-HU3 — 조사 보고서(ag-inv-hu/REPORT_AG-INV-HU.md)의 해당 묶음 절을 그대로 이행: 화면·서버를 v2 로 실제 연결하고 실패하는 시험부터."
risk: medium
bundle: "W4 화면 연결 — 조사 보고서가 컴포넌트 3~6개 단위로 나눈 묶음 하나."
owns:
  - "src/app/[lang]/hr/components/HrClientWrapper.tsx"
  - "src/hooks/useHrDashboard.ts"
  - "src/hooks/hr/useEmploymentContracts.ts"
  - "src/components/hr/HrLeaveTab.tsx"
  - "src/components/hr/HrLeaveFormModal.tsx"
  - "src/hooks/hr/useWbsTimesheet.ts"
  - "src/components/hr/__tests__/hrLeave.ui.test.tsx"
  - "src/components/hr/__tests__/hrContracts.ui.test.tsx"
  - "src/components/hr/__tests__/hrWbs.ui.test.tsx"
  - "tests/pg/w4_h_attendance_leave.test.ts"
  - "REPORT_PGR34-HU3.md"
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

### [H-U3] 근태·휴가·근로계약 및 대시보드 화면 연결 계약 (6개 파일)
- **intent**: 출퇴근 체크인, 휴가 신청 및 상태 전이, 근로계약서 등록 폼을 기구현된 v2 자원 및 엔드포인트에 100% 밀착 연결
- **owns**:
  - `src/app/[lang]/hr/components/HrClientWrapper.tsx`
  - `src/hooks/useHrDashboard.ts`
  - `src/hooks/hr/useEmploymentContracts.ts`
  - `src/components/hr/HrLeaveTab.tsx`
  - `src/components/hr/HrLeaveFormModal.tsx`
  - `src/hooks/hr/useWbsTimesheet.ts`
  - `src/components/hr/__tests__/hrLeave.ui.test.tsx`
  - `src/components/hr/__tests__/hrContracts.ui.test.tsx`
  - `src/components/hr/__tests__/hrWbs.ui.test.tsx`
  - `tests/pg/w4_h_attendance_leave.test.ts` (신규 제안)
- **실패하는 시험 후보**:
  - 이름: `should request leave via /api/v2/r/leave-requests and log WBS timesheet via /api/v2/r/timesheets`
  - 단언:
    - `expect(leaveRes.status).toBe(201)` (POST `/api/v2/r/leave-requests`)
    - `expect(transitionRes.status).toBe(200)` (POST `/api/v2/r/leave-requests/${id}/transition`)
    - `expect(contractRes.status).toBe(201)` (POST `/api/v2/r/employment-contracts`)
    - `expect(timesheetRes.status).toBe(201)` (POST `/api/v2/r/timesheets`)
- **서버가 "없음"이라 막히는 항목**:
  - **없음** (근태·휴가·계약·타임시트의 기본 CRUD 및 상태 전이 v2 자원이 이미 완벽히 준비되어 즉시 연결 가능).


## 금지
- 기능·분기·라우트 삭제, 항상 503, 단언 삭제·완화, 시험 제한 시간 늘리기, 요청과 무관하게 성공을 주는 가짜 fetch.
- owns 밖 파일 수정, 커밋, 공용 클라이언트 src/lib/v2/client.ts 수정.
- 새 파일 200줄 초과(line-guard) — 시험은 새 파일로 나눈다.
- 화면 시험을 수집 경로 밖(tests/ui, tests/finance 등)에 두는 것. vitest.ui.config.mts:10-16 이 모으는 곳은 src/components/**/__tests__/*.ui.test.tsx·src/app/**/__tests__/*.ui.test.tsx 다. 전체 UI 실행 원문에 새 시험 파일 이름이 찍혀야 한다.
- tests/e2e 의 page.route 가 메서드·x-company-id 를 보지 않고 성공을 주는 것, route 처리기 안 expect.
- 아래 옛 데이터 출처 줄(조사 보고서 대조표)을 그대로 남긴 채 통과시키는 것. 각 줄은 v2 엔드포인트 호출로 바뀌어야 한다:
  | `[lang]/hr/contracts` | `src/app/[lang]/hr/contracts/components/ContractsContent.tsx` | 훅 호출 · `src/hooks/hr/useEmploymentContracts.ts:14`<br>컴포넌트 · `src/components/hr/HrPending.tsx:9` (`"임금 조건·전자서명"`) | 범용 계약: `/api/v2/r/employment-contracts` (`src/app/api/v2/r/[resource]/route.ts:11`)<br>범용 직원: `/api/v2/r/employees` (`:11`) | 계약 기본정보 등록: `hr.createContract` → `POST /api/v2/r/employment-contracts` | 부분 (v2 단독 + 일부 준비중) |
  | `[lang]/hr/contracts` | `src/hooks/hr/useEmploymentContracts.ts` | v2 훅 · `useHrRows('employment-contracts')` (`src/hooks/hr/useEmploymentContracts.ts:15`)<br>v2 훅 · `useHrRows('employees')` (`:16`) | 범용 목록: `/api/v2/r/employment-contracts`<br>범용 직원: `/api/v2/r/employees`<br>전용 라우트: `POST /api/v2/hr/contracts` (`src/app/api/v2/hr/contracts/route.ts:5`) | 계약 생성: `mutation.mutate` (`:20`) → `POST /api/v2/r/employment-contracts` (또는 `/api/v2/hr/contracts`) | **완료 (v2 단독)** |
  | `[lang]/hr` | `src/app/[lang]/hr/components/HrClientWrapper.tsx` | 훅 호출 · `src/hooks/useHrDashboard.ts:24`<br>컨텍스트 · `useFeatureFlags` (`isDemoMode`) | 세션/권한: `/api/v2/me` | 탭 전환 및 자식 프레임 상태 위임 | 레거시의존 (하위 StaffFrame 레거시) |
  | `[lang]/hr` | `src/hooks/useHrDashboard.ts` | 훅 호출 · `useHrDashboardLoader` (`src/hooks/hr/useHrDashboardLoader.ts:8`)<br>훅 호출 · `useHrCheckInAction` (`src/hooks/hr/useHrCheckInAction.ts:13`)<br>훅 호출 · `useHrDashboardActions` (`src/hooks/hr/useHrDashboardActions.ts:7`) | 범용 직원: `/api/v2/r/employees`<br>범용 근태사건: `/api/v2/r/attendance-events`<br>범용 휴가신청: `/api/v2/r/leave-requests` | 출퇴근 기록: `handleCheckIn` → `POST /api/v2/r/attendance-events`<br>급여/휴가 처리: 현재 준비중 에러 (`HR_NOT_AVAILABLE`) | 부분 |
  | `[lang]/hr` | `src/components/hr/HrLeaveTab.tsx` | v2 훅 · `useHrRows('leave-requests')` (`src/components/hr/HrLeaveTab.tsx:20`)<br>v2 훅 · `useHrRows('employees')` (`:21`) | 범용 휴가: `/api/v2/r/leave-requests`<br>전용 잔여조회: `GET /api/v2/engines/attendance/leave-balances` | 휴가 승인/반려/제출 상태 전이: `mutation.mutate` (`:30`) → `POST /api/v2/r/leave-requests/[id]/transition` | 부분 (v2 단독 + 일부 준비중) |
  | `[lang]/hr` | `src/components/hr/HrLeaveFormModal.tsx` | v2 훅 · `useHrRows('employees')` (`src/components/hr/HrLeaveFormModal.tsx:22`)<br>v2 훅 · `useHrRows('leave-policies')` (`:23`) | 범용 직원: `/api/v2/r/employees`<br>범용 정책: `/api/v2/r/leave-policies`<br>범용 휴가: `/api/v2/r/leave-requests` | 휴가 초안 신청: `mutation.mutate` (`:37`) → `POST /api/v2/r/leave-requests` | **완료 (v2 단독)** |
  | `[lang]/hr/wbs-timesheet` | `src/app/[lang]/hr/wbs-timesheet/components/WbsTimesheetContent.tsx` | 훅 호출 · `src/hooks/hr/useWbsTimesheet.ts:9` | 프로젝트: `/api/v2/r/projects`<br>과제: `/api/v2/r/project-tasks`<br>타임시트: `/api/v2/r/timesheets` | 과제 등록, 공수 입력, 공수 제출/승인 | **완료 (v2 단독)** |
  | `[lang]/hr/wbs-timesheet` | `src/hooks/hr/useWbsTimesheet.ts` | v2 훅 · `useHrRows('projects')` (`src/hooks/hr/useWbsTimesheet.ts:19`)<br>v2 훅 · `useHrRows('project-tasks')` (`:20`)<br>v2 훅 · `useHrRows('timesheets')` (`:21`)<br>v2 훅 · `useHrRows('employees')` (`:22`) | 범용 프로젝트: `/api/v2/r/projects`<br>범용 과제: `/api/v2/r/project-tasks`<br>범용 타임시트: `/api/v2/r/timesheets`<br>범용 직원: `/api/v2/r/employees` | ① 과제 등록: `taskMutation.mutate` (`:28`) → `POST /api/v2/r/project-tasks`<br>② 공수 투입 기록: `timeMutation.mutate` (`:36`) → `POST /api/v2/r/timesheets`<br>③ 공수 제출/승인: `timeMutation.mutate` (`:44`) → `POST /api/v2/r/timesheets/[id]/transition` | **완료 (v2 단독)** |
