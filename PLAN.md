---
intent: PGR10-K5b — 화면 연결 2차(인사). 데이터 처리가 있는 공용 컴포넌트·훅을 owns 로 잡아 화면 hr/** 10개의 Firestore·옛 /api 호출을 v2 로 옮긴다. 자원 보강 R2(평가 점수·MBO·과제 계획 분·지원서 상태 전이·다운로드 감사)가 통합에 들어가 막힘이 풀렸다.
risk: high
owns:
  - "src/app/[lang]/hr/**"
  - "src/components/hr/**"
  - "src/hooks/hr/**"
  - "src/hooks/recruiting/**"
  - src/hooks/useHrDashboard.ts
  - src/hooks/useRecruitingAts.ts
  - src/hooks/useEducationCompliances.ts
  - vitest.ui.config.mts (include 두 줄만, 이미 있으면 그대로)
  - REPORT_PGR10-K5b.md
owns_source: 클로드 확인(11-08 07:35, rebuild/pgr2-int e998f87c) — 서브에이전트 조사로 데이터 호출 위치 확인. hooks/hr 의 useHrEvaluations.ts:36·useWbsTimesheet.ts:37·useEmploymentContracts.ts:39·useFilingBatches.ts:53·useYearEnd.ts:41, useHrDashboard.ts:5, useRecruitingAts.ts:2, recruiting/recruitingAtsActions.ts:58, components/hr 의 HrPayrollFormModal.tsx:6·LeavePolicyPanel.tsx:11·HrLeaveFormModal.tsx:23, hr/mbo MboContent.tsx:17, hr/recruiting/logs RecruitingLogsContent.tsx:6. 대응 자원: hr_approval_hr1.ts(employees, employment-contracts, attendance-events, attendance-days), hr_approval_hr2.ts(leave-requests, evaluations, evaluation-cycles, job-postings, candidates readOnly, applications), hr_approval_hr3.ts(download-logs, severance-pays, education-*), master2_project.ts(project-tasks 의 planned_minutes, timesheets). 건드리지 않는 공용: components/staff/**, hooks/staff*, hooks/staff-management/**(설정·직원 화면과 공유), components/PayrollSettingsModal.tsx, hooks/paystub, hooks/usePayStub.ts(급여 정책 보류 중), hooks/useModuleGuard.ts.
verify: npx tsc --noEmit -p . && npx vitest run -c vitest.ui.config.mts && node scripts/harness/line-guard.mjs && npx eslint "src/app/[lang]/hr" src/components/hr src/hooks/hr src/hooks/recruiting src/hooks/useHrDashboard.ts src/hooks/useRecruitingAts.ts --ext .ts,.tsx --max-warnings=0 && ! grep -rnE "0{8}-0{4}-0{4}|\|\| *1\b|catch\(\(\) *=> *null|Number\([^)]*_krw" "src/app/[lang]/hr" src/components/hr src/hooks/hr src/hooks/recruiting src/hooks/useHrDashboard.ts src/hooks/useRecruitingAts.ts --include=*.ts --include=*.tsx --exclude-dir=__tests__
attempt: 1
open:
  - none
---

**먼저 A:/lanes/_K_RULES.md 를 끝의 "금지 목록"까지 읽고 그 규칙·할 일 0~3·REPORT 형식을 그대로 따른다.** REPORT 파일 이름은 REPORT_PGR10-K5b.md. 포그라운드로만, 하위 에이전트 금지, 커밋·push 금지, BOM 없이.

대상 화면: hr(첫 화면), hr/contracts, hr/evaluation, hr/insurances, hr/mbo, hr/recruiting, hr/recruiting/logs, hr/wbs-timesheet, hr/withholding, hr/year-end.
- 급여·원천징수·연말정산·4대보험 계산은 사장님 정책 결정이 보류 중이다 — 계산·신고 동작은 옮기지 말고 목록 조회만 v2 로(자원이 있을 때), 나머지는 "준비 중" + 자원 보강 필요 표.
- 지원자 성명은 암호화 — 화면에 원문을 만들어 내지 마라(candidates 는 readOnly, 단계 변경은 applications 상태 전이로).
- WBS 근태표: 계획은 과제(project-tasks)의 planned_minutes, 실적은 timesheets 분 단위 — 시간 표시는 분을 시간으로 나눠 보여 주되 저장은 분.
- hr 첫 화면이 components/staff 쪽 훅을 쓰면 그 부분은 그대로 두고 REPORT 에 적는다.
- verify 마지막 grep 은 owns 경로 운영 코드 전체를 본다. 기존 줄이 걸려도 owns 안이면 고쳐라. 문자열을 쪼개 피하지 마라.
