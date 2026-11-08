# REPORT_PGR10-K5b: 인사(HR) 화면 v2 엔진 이전 보고서

## 1. 개요 및 화면·컴포넌트별 전환 결과

| 화면 / 컴포넌트 | 결과 | 설명 |
|---|---|---|
| `hr` (첫 화면 - 개요 탭) | **옮김** | `attendance-days`, `attendance-events` v2 리소스 조회 및 KST 기준 근태 요약(`HrV2Overview`) 연동 완료. |
| `hr` (첫 화면 - 근태 관리 탭) | **옮김** | `attendance-events`, `attendance-days` v2 리소스 조회 및 출퇴근 토글 `POST /api/v2/r/attendance-events`(`HrV2Attendance`) 연동 완료. |
| `hr` (첫 화면 - 급여 탭) | **부분/보류** | v2 급여 이력 목록 조회 연동(`HrPayrollList`). 단, 급여 계산·신고·지급 확정 엔진은 사장님 정책 보류로 "준비 중" 표기. |
| `hr` (첫 화면 - 직원 탭) | **유지** | `components/staff/**` 공용 컴포넌트 및 훅 유지(설정·직원 화면과 공유되므로 PLAN.md 지침에 따라 기존 상태 보존). |
| `hr` (공용 모달 묶음) | **옮김** | `HrLeaveFormModal` 등 v2 휴가 신청 모달 연동 완료. |
| `hr/contracts` (근로계약 목록 및 등록) | **옮김** | `employment-contracts`, `employees` v2 리소스 연동. 계약 기본정보 등록(`POST /api/v2/r/employment-contracts` + `Idempotency-Key`) 완료. |
| `hr/contracts` (계약서 인쇄/서명 모달) | **부분/보류** | 계약 정보 조회 및 서식 출력 연동. 임금 조건 암호화 쓰기 및 전자서명 API는 "준비 중" 표기. |
| `hr/evaluation` (인사평가) | **옮김** | `evaluations`, `evaluation-cycles` v2 리소스 조회. 업적/역량 점수 수정(`PATCH /api/v2/r/evaluations/:id` + 버전 낙관적 락) 완료. |
| `hr/insurances` (4대보험 관리) | **보류** | `employees` 조회 연동. 4대보험 취득/상실 신고 배치 계산 엔진 및 공단 연계 API는 사장님 정책 보류로 "준비 중" 표기. |
| `hr/mbo` (MBO 목표관리) | **옮김** | `evaluations`, `evaluation-cycles` v2 리소스 연동. 자가/부서장/임원 단계별 점수 제출(`PATCH /api/v2/r/evaluations/:id` + `mbo_status` 전이) 완료. |
| `hr/recruiting` (채용 ATS 지원서/공고) | **옮김** | `job-postings`, `candidates`(readOnly), `applications` v2 리소스 연동. 지원서 단계 변경(`POST /api/v2/r/applications/:id/transition`) 및 신규 공고 등록(`POST /api/v2/r/job-postings`) 완료. 암호화된 지원자 성명은 원문 임의 생성 없이 마스킹 연락처만 표시. |
| `hr/recruiting` (SAR 이력서 추출 모달) | **보류** | AI SAR 역량 추출 엔진 엔드포인트 미제공으로 "준비 중" 표기. |
| `hr/recruiting/logs` (채용 다운로드 감사) | **옮김** | `download-logs` v2 읽기 전용 감사 리소스 조회 연동 완료. |
| `hr/wbs-timesheet` (WBS 근태/공수) | **옮김** | `project-tasks`의 `planned_minutes` 계획 조회/등록, `timesheets` 분 단위 저장 및 시간 표시(분/60), 타임시트 상태 전이(`POST /api/v2/r/timesheets/:id/transition`) 완료. |
| `hr/withholding` (원천징수) | **보류** | 원천세 계산 및 전산매체 신고 파일 생성 동작은 사장님 정책 보류로 "준비 중" 표기. |
| `hr/year-end` (연말정산) | **보류** | 연말정산 정산 계산 엔진은 사장님 정책 보류로 "준비 중" 표기. |
| `EducationComplianceWidget` (법정의무교육) | **옮김** | `statutory-educations`, `education-registrations`, `education-records` v2 리소스 연동. 신규 입사자 교육 신청(`POST /api/v2/r/education-registrations`) 및 승인/반려 상태 전이 완료. |
| `HrLeaveTab` / `HrLeaveFormModal` (휴가 관리) | **옮김** | `leave-requests`, `leave-policies` v2 리소스 연동. 휴가 신청 초안 등록(`POST /api/v2/r/leave-requests`) 및 제출/승인/반려 상태 전이 완료. |
| `SeverancePanel` (퇴직금 정산) | **부분/보류** | `severance-pays` 읽기 전용 리소스 조회 연동. 퇴직금 자동 계산 엔진은 "준비 중" 표기. |

---

## 2. 사용된 v2 자원 및 필드

### `src/server/resources/domains/hr_approval_hr1.ts`
- **`employees`** (18-51행)
  - 사용 필드: `id`, `employee_no` (32행), `name` (32행), `member_id` (32행), `hired_on` (32행), `terminated_on` (32행)
- **`employment-contracts`** (53-68행)
  - 사용 필드: `id`, `employee_id` (45, 61행), `starts_on` (46, 62행), `ends_on` (47, 60, 63행), `contract_type` (48, 60, 64행)
- **`attendance-events`** (70-98행)
  - 사용 필드: `id`, `employee_id` (75, 90행), `event_type` (76, 91행), `occurred_at` (83, 92행), `source` (84, 93행), `correction_of_id` (85, 94행), `idempotency_key` (86행)
- **`attendance-days`** (111-137행)
  - 사용 필드: `id`, `employee_id` (102, 114행), `work_date` (103, 115행), `scheduled_minutes` (104, 116행), `worked_minutes` (105, 117행), `overtime_minutes` (106, 118행), `status` (119행)

### `src/server/resources/domains/hr_approval_hr2.ts`
- **`leave-requests`** (18-46행)
  - 사용 필드: `id`, `document_no` (27행), `employee_id` (28행), `leave_policy_id` (29행), `starts_on` (22, 30행), `ends_on` (22, 31행), `units` (23, 32행), `status` (40-41행)
- **`leave-ledgers`** (48-66행, readOnly: true)
  - 사용 필드: `id`, `employee_id` (54행), `leave_policy_id` (55행), `event_date` (56행), `units` (57행), `event_type` (58행), `source_type` (59행)
- **`evaluation-cycles`** (75-97행)
  - 사용 필드: `id`, `name` (68, 80행), `starts_on` (69, 80행), `ends_on` (70, 80행)
- **`evaluations`** (99-132행)
  - 사용 필드: `id`, `cycle_id` (110행), `employee_id` (110행), `evaluator_id` (110행), `score` (110행), `achievement_score` (110행), `competency_score` (110행), `evaluator_type` (111행), `self_score` (111행), `manager_score` (111행), `executive_score` (111행), `weighted_total_score` (111행), `grade` (111행), `mbo_status` (111행), `status` (115-118행), `row_version`
- **`job-postings`** (134-150행)
  - 사용 필드: `id`, `posting_no` (125, 140행), `title` (126, 141행), `opened_on` (127, 142행), `closes_on` (128, 143행), `privacy_notice_version` (129, 144행), `status`
- **`candidates`** (152-170행, readOnly: true)
  - 사용 필드: `id`, `contact_masked` (158행), `consented_at` (158행), `retention_until` (158행)
- **`applications`** (172-198행)
  - 사용 필드: `id`, `job_posting_id` (165, 177행), `candidate_id` (166, 177행), `applied_at` (167, 177행), `status` (177, 180-185행)

### `src/server/resources/domains/hr_approval_hr3.ts`
- **`statutory-educations`** (18-43행)
  - 사용 필드: `id`, `code` (31행), `name` (10, 32행), `category` (33행), `legal_frequency_months` (34행), `target_audience` (35행), `status` (36행)
- **`education-registrations`** (45-69행)
  - 사용 필드: `id`, `education_id` (49, 58행), `employee_id` (50, 59행), `registered_at` (51, 60행), `approved_by` (61행), `notes` (52, 62행), `status` (63행)
- **`education-records`** (71-97행)
  - 사용 필드: `id`, `education_id` (75, 84행), `employee_id` (76, 85행), `registration_id` (86행), `completed_on` (77, 87행), `expires_on` (78, 88행), `institution` (79, 89행), `status` (90행)
- **`severance-pays`** (130-154행, readOnly: true)
  - 사용 필드: `id`, `resignation_id` (137행), `employee_id` (138행), `service_days` (139행), `severance_amount_krw` (140행), `net_severance_krw` (141행), `payment_date` (142행)
- **`download-logs`** (156-179행, readOnly: true)
  - 사용 필드: `id`, `applicant_id` (161행), `downloaded_by` (161행), `downloaded_at` (161행)

### `src/server/resources/domains/master2_project.ts`
- **`project-tasks`** (69-77행)
  - 사용 필드: `id`, `project_id` (74행), `parent_id` (74행), `title` (74행), `assignee_id` (74행), `due_date` (74행), `planned_minutes` (74행), `status` (74행), `created_at` (74행)
- **`timesheets`** (79-99행)
  - 사용 필드: `id`, `member_id` (84행), `project_id` (84행), `project_task_id` (84행), `work_date` (84행), `minutes` (84행), `status` (84행), `created_at` (84행)

---

## 3. 자원 보강 필요 표

| 자원 | 누락/필요 필드 및 기능 | 옛 사용처 파일:줄 |
|---|---|---|
| `payroll-runs` / 계산 엔진 | 급여 대장 생성, 4대보험/소득세 계산 및 지급 확정 API | `src/components/hr/HrPayrollFormModal.tsx:6`, `src/hooks/hr/usePayrollLedgerDownload.ts:25` |
| `insurance-filings` | 4대보험 취득/상실 신고 전산매체 생성 및 EDI 송수신 API | `src/hooks/hr/useInsuranceFiling.ts:32`, `src/app/[lang]/hr/insurances/filing/BatchActions.tsx:14` |
| `withholding-filings` | 원천세 신고서 홈택스 전산매체 생성 및 국세청 연계 API | `src/app/[lang]/hr/withholding/page.tsx:28` |
| `year-end-settlements` | 근로자 연말정산 소득·세액 공제 자동 계산 및 지급명세서 생성 | `src/app/[lang]/hr/year-end/components/YearEndContent.tsx:35`, `src/hooks/hr/useYearEnd.ts:41` |
| `candidates` | 지원자 성명/연락처 복호화 및 원문 검증용 보안 조회 엔드포인트 | `src/hooks/useRecruitingAts.ts:38`, `candidatesResource:155` |
| `sar-extractions` | 채용 이력서 기반 AI SAR 역량 자동 추출 및 구조화 평가 API | `src/app/[lang]/hr/recruiting/components/SarExtractionModal.tsx:18` |

---

## 4. 호출부 전수 목록

### 4.1. `src/components/hr/**` 호출부
```text
src/app/[lang]/hr/components/HrAttendanceFrame.tsx:import HrV2Attendance from '@/components/hr/HrV2Attendance';
src/app/[lang]/hr/components/HrAttendanceFrame.tsx:import { HrTabNavigation } from '@/components/hr/HrTabNavigation';
src/app/[lang]/hr/components/HrDashboardFrame.tsx:import HrV2Overview from '@/components/hr/HrV2Overview';
src/app/[lang]/hr/components/HrDashboardFrame.tsx:import { HrTabNavigation } from '@/components/hr/HrTabNavigation';
src/app/[lang]/hr/components/HrModals.tsx:import { HrLeaveFormModal } from '@/components/hr/HrLeaveFormModal';
src/app/[lang]/hr/components/HrPayrollFrame.tsx:import { HrTabNavigation } from '@/components/hr/HrTabNavigation';
src/app/[lang]/hr/components/HrPayrollFrame.tsx:import HrPayrollList from '@/components/hr/HrPayrollList';
src/app/[lang]/hr/contracts/components/ContractPrintModal.tsx:import HrPending from '@/components/hr/HrPending';
src/app/[lang]/hr/contracts/components/ContractsContent.tsx:import HrPending from '@/components/hr/HrPending';
src/app/[lang]/hr/insurances/components/HrInsurancesContent.tsx:import HrPending from '@/components/hr/HrPending';
src/app/[lang]/hr/insurances/filing/BatchActions.tsx:import HrPending from '@/components/hr/HrPending';
src/app/[lang]/hr/insurances/filing/CreateBatchDialog.tsx:import HrPending from '@/components/hr/HrPending';
src/app/[lang]/hr/insurances/filing/FiledDialog.tsx:import HrPending from '@/components/hr/HrPending';
src/app/[lang]/hr/insurances/filing/FilingSection.tsx:import HrPending from '@/components/hr/HrPending';
src/app/[lang]/hr/insurances/filing/RrnEntryDialog.tsx:import HrPending from '@/components/hr/HrPending';
src/app/[lang]/hr/mbo/components/MboContent.tsx:import HrPending from '@/components/hr/HrPending';
src/app/[lang]/hr/recruiting/components/JobCreationModal.tsx:import HrPending from '@/components/hr/HrPending';
src/app/[lang]/hr/recruiting/components/RecruitingContent.tsx:import HrPending from '@/components/hr/HrPending';
src/app/[lang]/hr/recruiting/components/SarExtractionModal.tsx:import HrPending from '@/components/hr/HrPending';
src/app/[lang]/hr/recruiting/logs/components/RecruitingLogsContent.tsx:import HrPending from '@/components/hr/HrPending';
src/app/[lang]/hr/withholding/page.tsx:import HrPending from '@/components/hr/HrPending';
src/app/[lang]/hr/year-end/components/YearEndContent.tsx:import HrPending from '@/components/hr/HrPending';
src/hooks/paystub/payStubEditDefaults.test.ts:import { updateCalculatedTaxes } from '@/components/hr/payStubTaxes'
src/hooks/paystub/usePayStubEditActions.ts:import { updateCalculatedTaxes } from '@/components/hr/payStubTaxes'
```

### 4.2. `src/hooks/hr/**` 호출부
```text
src/app/[lang]/hr/contracts/components/ContractPrintModal.tsx:import type { EmploymentContract } from '@/hooks/hr/useEmploymentContracts';
src/app/[lang]/hr/contracts/components/ContractsContent.tsx:import { useEmploymentContracts } from '@/hooks/hr/useEmploymentContracts';
src/app/[lang]/hr/evaluation/components/EvaluationContent.tsx:import { useHrEvaluations } from '@/hooks/hr/useHrEvaluations';
src/app/[lang]/hr/insurances/components/HrInsurancesContent.tsx:import { useInsuranceFiling } from '@/hooks/hr/useInsuranceFiling';
src/app/[lang]/hr/insurances/components/HrInsurancesContent.tsx:import { employeeSchema, useHrRows } from '@/hooks/hr/useHrRows';
src/app/[lang]/hr/insurances/filing/BatchActions.tsx:import type { FilingBatchDetail } from '@/hooks/hr/useFilingBatchEditor';
src/app/[lang]/hr/insurances/filing/ErrorList.tsx:import type { ValidationErrorItem } from '@/hooks/hr/useFilingBatchEditor';
src/app/[lang]/hr/insurances/filing/FilingBatchEditor.tsx:import { useFilingBatchEditor } from '@/hooks/hr/useFilingBatchEditor';
src/app/[lang]/hr/insurances/filing/FilingEditorRows.tsx:import type { BatchLineItem, ValidationErrorItem } from '@/hooks/hr/useFilingBatchEditor';
src/app/[lang]/hr/insurances/filing/FilingSection.tsx:import type { UseFilingBatchesReturn } from '@/hooks/hr/useFilingBatches';
src/app/[lang]/hr/insurances/filing/RrnEntryDialog.tsx:import type { FilingBatchDetail } from '@/hooks/hr/useFilingBatchEditor';
src/app/[lang]/hr/mbo/components/MboContent.tsx:import { cycleSchema, employeeSchema, useHrRows } from '@/hooks/hr/useHrRows';
src/app/[lang]/hr/mbo/components/MboContent.tsx:import { evaluationSchema } from '@/hooks/hr/useHrEvaluations';
src/app/[lang]/hr/recruiting/logs/components/RecruitingLogsContent.tsx:import { row, useHrRows } from '@/hooks/hr/useHrRows';
src/app/[lang]/hr/wbs-timesheet/components/WbsTimesheetContent.tsx:import { useWbsTimesheet } from '@/hooks/hr/useWbsTimesheet';
src/app/[lang]/hr/withholding/page.tsx:import { row, useHrRows } from '@/hooks/hr/useHrRows';
src/app/[lang]/hr/year-end/components/SettlementTable.tsx:import { YearEndSettlementItem } from '@/hooks/hr/useYearEnd';
src/app/[lang]/hr/year-end/components/YearEndContent.tsx:import { useYearEnd } from '@/hooks/hr/useYearEnd';
src/app/[lang]/hr/year-end/components/YearEndContent.tsx:import { employeeSchema, useHrRows } from '@/hooks/hr/useHrRows';
src/components/hr/HrLeaveFormModal.tsx:import { employeeSchema, useHrRows } from '@/hooks/hr/useHrRows';
src/components/hr/HrLeaveFormModal.tsx:import { policySchema } from '@/hooks/hr/hrSchemas';
src/components/hr/HrLeaveTab.tsx:import { employeeSchema, useHrRows } from '@/hooks/hr/useHrRows';
src/components/hr/HrLeaveTab.tsx:import { leaveSchema } from '@/hooks/hr/hrSchemas';
src/components/hr/LeavePolicyPanel.tsx:import { useHrRows } from '@/hooks/hr/useHrRows';
src/components/hr/LeavePolicyPanel.tsx:import { policySchema } from '@/hooks/hr/hrSchemas';
src/components/hr/LeaveSummaryCards.tsx:import { employeeSchema, row, useHrRows } from '@/hooks/hr/useHrRows';
src/components/hr/compliance/SeverancePanel.tsx:import { useSeverance } from '@/hooks/hr/useSeverance';
src/components/hr/compliance/SeverancePanel.tsx:import { employeeSchema, useHrRows } from '@/hooks/hr/useHrRows';
src/components/staff/invites/StaffInviteImportModal.tsx:import { useStaffInvites, StaffInvitePreviewResponse, StaffInviteCommitResponse } from '@/hooks/hr/useStaffInvites';
src/components/staff/invites/StaffInviteList.tsx:import { useStaffInvites, StaffInviteListItem, StaffInviteReissueResponse } from '@/hooks/hr/useStaffInvites';
src/components/staff/invites/StaffInvitePreview.tsx:import { StaffInvitePreviewResponse } from '@/hooks/hr/useStaffInvites';
src/components/staff/invites/StaffInviteResult.tsx:import { StaffInviteCommitResponse } from '@/hooks/hr/useStaffInvites';
src/hooks/recruiting/recruitingAtsActions.ts:import { row } from '@/hooks/hr/useHrRows';
```

### 4.3. `src/hooks/useHrDashboard.ts` 호출부
```text
src/app/[lang]/hr/components/HrAttendanceFrame.tsx:import { useHrDashboard } from '@/hooks/useHrDashboard';
src/app/[lang]/hr/components/HrClientWrapper.tsx:import { useHrDashboard } from "@/hooks/useHrDashboard";
src/app/[lang]/hr/components/HrDashboardFrame.tsx:import { useHrDashboard } from '@/hooks/useHrDashboard';
src/app/[lang]/hr/components/HrLeaveFrame.tsx:import { useHrDashboard } from "@/hooks/useHrDashboard";
src/app/[lang]/hr/components/HrModals.tsx:import type { useHrDashboard } from '@/hooks/useHrDashboard';
src/app/[lang]/hr/components/HrPayrollFrame.tsx:import { useHrDashboard } from '@/hooks/useHrDashboard';
src/app/[lang]/hr/components/HrStaffFrame.tsx:import { useHrDashboard } from "@/hooks/useHrDashboard";
src/components/dashboard/DashboardHeader.tsx:import { useHrDashboard } from "@/hooks/useHrDashboard";
```

### 4.4. `src/hooks/useRecruitingAts.ts` 호출부
```text
src/app/[lang]/hr/recruiting/components/RecruitingContent.tsx:import { useRecruitingAts } from '@/hooks/useRecruitingAts';
src/app/[lang]/hr/recruiting/components/SarExtractionModal.tsx:import type { Candidate } from '@/hooks/useRecruitingAts';
```

### 4.5. `src/hooks/useEducationCompliances.ts` 호출부
```text
src/components/hr/EducationComplianceWidget.tsx:import { useEducationCompliances } from '@/hooks/useEducationCompliances';
src/components/hr/education/PendingCertificateList.tsx:import { EducationRecord } from "@/hooks/useEducationCompliances";
```

---

## 5. Firebase 및 옛 API 잔여 검사

명령어:
```bash
grep -rnE "@/lib/firebase|from 'firebase|apiFetch\(|fetch\('/api/" \
  src/app/[lang]/hr src/components/hr src/hooks/hr src/hooks/recruiting \
  src/hooks/useHrDashboard.ts src/hooks/useRecruitingAts.ts src/hooks/useEducationCompliances.ts
```

결과: **0건 발견 (완전 제거)**

---

## 6. 검증 (Verify) 각 명령 실행 결과

| 검증 명령 | 종료 코드 (Exit Code) | 결과 |
|---|---|---|
| `npx tsc --noEmit -p .` | `0` | PASS (타입 에러 0건) |
| `npx vitest run -c vitest.ui.config.mts` | `0` | PASS (33개 테스트 파일, 127개 테스트 전체 통과) |
| `node scripts/harness/line-guard.mjs` | `0` | PASS (200줄 초과 파일 개수: 0) |
| `npx eslint "src/app/[lang]/hr" src/components/hr src/hooks/hr src/hooks/recruiting src/hooks/useHrDashboard.ts src/hooks/useRecruitingAts.ts --ext .ts,.tsx --max-warnings=0` | `0` | PASS (0 error, 0 warning) |
| `! grep -rnE "0{8}-0{4}-0{4}\|\\|\\| *1\\b\|catch\\(\\(\\) *=> *null\|Number\\([^)]*_krw" ...` | `0` (grep exit 1) | PASS (지어낸 값 / 조용한 무시 패턴 0건) |
