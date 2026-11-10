---
intent: "PGR33-HS — 조사 보고서(ag-inv-hu/REPORT_AG-INV-HU.md)의 해당 묶음 절을 그대로 이행: 화면·서버를 v2 로 실제 연결하고 실패하는 시험부터."
risk: medium
bundle: "W4 화면 연결 — 조사 보고서가 컴포넌트 3~6개 단위로 나눈 묶음 하나."
owns:
  - "src/server/resources/domains/hr_approval_hr1.ts"
  - "src/server/resources/index.ts"
  - "src/app/api/v2/recruiting/public/resolve/route.ts"
  - "src/app/api/v2/hr/staff-invites/import/route.ts"
  - "tests/pg/w4_h_server_departments.test.ts"
  - "REPORT_PGR33-HS.md"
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

### [H-S] 서버 선행 계약: 부서(Departments) 자원 신설 및 공개 채용 URL 해석기·초대 보강
- **intent**: 부서 마스터 자원(`departments`), 공개 채용 URL 토큰 해석기, 대량 초대 엑셀 검증 라우트 신설
- **owns**:
  - `src/server/resources/domains/hr_approval_hr1.ts`
  - `src/server/resources/index.ts`
  - `src/app/api/v2/recruiting/public/resolve/route.ts` (신설)
  - `src/app/api/v2/hr/staff-invites/import/route.ts` (신설)
  - `tests/pg/w4_h_server_departments.test.ts` (신설)
- **실패하는 시험 후보**:
  - 이름: `should register departments resource and manage department CRUD via /api/v2/r/departments`
  - 단언:
    - `expect(res.status).toBe(201)` (POST `/api/v2/r/departments`)
    - `expect(res.body.dept_name).toBe('개발팀')`
    - `expect(listRes.body.rows.length).toBeGreaterThan(0)`
    - `expect(resolveRes.body.token).toBeDefined()` (GET `/api/v2/recruiting/public/resolve?company_code=...&job_id=...`)
- **서버가 "없음"이라 막히는 항목**:
  - 본 계약 자체가 서버 결손을 해소하는 선행 계약임.


## 금지
- 기능·분기·라우트 삭제, 항상 503, 단언 삭제·완화, 시험 제한 시간 늘리기, 요청과 무관하게 성공을 주는 가짜 fetch.
- owns 밖 파일 수정, 커밋, 공용 클라이언트 src/lib/v2/client.ts 수정.
- 새 파일 200줄 초과(line-guard) — 시험은 새 파일로 나눈다.
- 화면 시험을 수집 경로 밖(tests/ui, tests/finance 등)에 두는 것. vitest.ui.config.mts:10-16 이 모으는 곳은 src/components/**/__tests__/*.ui.test.tsx·src/app/**/__tests__/*.ui.test.tsx 다. 전체 UI 실행 원문에 새 시험 파일 이름이 찍혀야 한다.
- tests/e2e 의 page.route 가 메서드·x-company-id 를 보지 않고 성공을 주는 것, route 처리기 안 expect.
- 아래 옛 데이터 출처 줄(조사 보고서 대조표)을 그대로 남긴 채 통과시키는 것. 각 줄은 v2 엔드포인트 호출로 바뀌어야 한다:
  | `[lang]/apply/[companyCode]/[jobId]` | `src/app/[lang]/apply/[companyCode]/[jobId]/ApplyForm.tsx` | Props 전달 (`questions`, `company_code`, `jobId`) | 대응 v2: **없음** (공개 토큰 기반 엔드포인트로 전환 필요) | 지원서 제출: 옛 `POST /api/apply` (`:46`) → 대응 v2: `POST /api/v2/recruiting/public/[token]/submit` (`src/app/api/v2/recruiting/public/[token]/submit/route.ts:5`) | 레거시의존 |
  | `[lang]/apply/link/[token]` | `src/app/[lang]/apply/link/[token]/page.tsx` | **Firestore 직접** · `PublicJobs/{token}` get (`src/app/[lang]/apply/link/[token]/page.tsx:14`)<br>**Firestore 직접** · `Companies/{company_code}/JobPostings/{jobId}` get (`:37`) | 공개 채용 정보: `GET /api/v2/recruiting/public/[token]` (`src/app/api/v2/recruiting/public/[token]/route.ts:4`) | 쓰기 없음 (서버 렌더링) | 레거시의존 |
  | `[lang]/apply/link/[token]` | `src/app/[lang]/apply/link/[token]/useApplySubmission.ts` | 옛 API · `POST /api/apply/upload-url` (`src/app/[lang]/apply/link/[token]/useApplySubmission.ts:69`)<br>옛 API · `POST /api/apply` (`:115`) | 업로드 인텐트: `POST /api/v2/recruiting/public/[token]/upload-intent` (`src/app/api/v2/recruiting/public/[token]/upload-intent/route.ts:5`)<br>지원서 제출: `POST /api/v2/recruiting/public/[token]/submit` (`src/app/api/v2/recruiting/public/[token]/submit/route.ts:5`) | ① 이력서 업로드 URL 발급: 옛 `POST /api/apply/upload-url` → `POST /api/v2/recruiting/public/[token]/upload-intent`<br>② 지원서 최종 제출: 옛 `POST /api/apply` → `POST /api/v2/recruiting/public/[token]/submit` | 레거시의존 |
  | `[lang]/hr/contracts` | `src/app/[lang]/hr/contracts/components/ContractsContent.tsx` | 훅 호출 · `src/hooks/hr/useEmploymentContracts.ts:14`<br>컴포넌트 · `src/components/hr/HrPending.tsx:9` (`"임금 조건·전자서명"`) | 범용 계약: `/api/v2/r/employment-contracts` (`src/app/api/v2/r/[resource]/route.ts:11`)<br>범용 직원: `/api/v2/r/employees` (`:11`) | 계약 기본정보 등록: `hr.createContract` → `POST /api/v2/r/employment-contracts` | 부분 (v2 단독 + 일부 준비중) |
  | `[lang]/hr/contracts` | `src/hooks/hr/useEmploymentContracts.ts` | v2 훅 · `useHrRows('employment-contracts')` (`src/hooks/hr/useEmploymentContracts.ts:15`)<br>v2 훅 · `useHrRows('employees')` (`:16`) | 범용 목록: `/api/v2/r/employment-contracts`<br>범용 직원: `/api/v2/r/employees`<br>전용 라우트: `POST /api/v2/hr/contracts` (`src/app/api/v2/hr/contracts/route.ts:5`) | 계약 생성: `mutation.mutate` (`:20`) → `POST /api/v2/r/employment-contracts` (또는 `/api/v2/hr/contracts`) | **완료 (v2 단독)** |
  | `[lang]/hr/evaluation` | `src/app/[lang]/hr/evaluation/components/EvaluationContent.tsx` | 훅 호출 · `src/hooks/hr/useHrEvaluations.ts:20` | 범용 평가: `/api/v2/r/evaluations` (`src/app/api/v2/r/[resource]/route.ts:11`)<br>범용 직원: `/api/v2/r/employees`<br>범용 주기: `/api/v2/r/evaluation-cycles` | 평가 입력: `saveEvaluation` → `PATCH /api/v2/r/evaluations/[id]` | **완료 (v2 단독)** |
  | `[lang]/hr/evaluation` | `src/hooks/hr/useHrEvaluations.ts` | v2 훅 · `useHrRows('evaluations')` (`src/hooks/hr/useHrEvaluations.ts:21`)<br>v2 훅 · `useHrRows('employees')` (`:22`)<br>v2 훅 · `useHrRows('evaluation-cycles')` (`:23`) | 범용 평가: `/api/v2/r/evaluations`<br>범용 직원: `/api/v2/r/employees`<br>범용 주기: `/api/v2/r/evaluation-cycles`<br>전용 라우트: `POST /api/v2/hr/evaluation` (`src/app/api/v2/hr/evaluation/route.ts:5`) | 평가 점수 저장: `mutation.mutate` (`:30`) → `PATCH /api/v2/r/evaluations/[id]` (`src/app/api/v2/r/[resource]/[id]/route.ts:54`) | **완료 (v2 단독)** |
  | `[lang]/hr/insurances` | `src/app/[lang]/hr/insurances/components/HrInsurancesContent.tsx` | 훅 호출 · `src/hooks/hr/useInsuranceFiling.ts:12`<br>훅 호출 · `useHrRows('employees')`<br>컴포넌트 · `HrPending` (`"4대보험 계산·신고"`) | 범용 프로필: `/api/v2/r/insurance-profiles`<br>범용 사건: `/api/v2/r/insurance-events`<br>범용 원장: `/api/v2/r/insurance-ledgers` (**readOnly**) | 쓰기 없음 (조회 전용 뷰)<br>(전용 액션: `POST /api/v2/hr/insurance` (`src/app/api/v2/hr/insurance/route.ts:5`)) | 부분 (v2 단독 + 일부 준비중) |
  | `apply/route.ts` | `useApplySubmission.ts:115` 호출; Firebase Firestore `Candidates`, `Applications` 문서 생성 | `POST /api/v2/recruiting/public/[token]/submit` (`src/app/api/v2/recruiting/public/[token]/submit/route.ts:5`) | **v2 엔드포인트 구현 완료** (토큰 기반 익명 제출 수용). 클라이언트 훅 호출 전환 필요. |
  | `apply/upload-url/route.ts` | `useApplySubmission.ts:69` 호출; Firebase Storage 업로드 서명 URL 발급 | `POST /api/v2/recruiting/public/[token]/upload-intent` (`src/app/api/v2/recruiting/public/[token]/upload-intent/route.ts:5`) | **v2 엔드포인트 구현 완료** (R2 기반 업로드 인텐트 발급). 클라이언트 훅 호출 전환 필요. |
  | `hr/attendance/route.ts` | `useClockInGps.ts:26`, `MobileAttendanceWidget.tsx:71` 호출; Firebase 근태 기록 | `POST /api/v2/r/attendance-events` (`src/app/api/v2/r/[resource]/route.ts:101`)<br>`POST /api/v2/engines/attendance/run` | v2 자원 라우트로 100% 대체 가능. |
  | `hr/contracts/route.ts` | 근로계약서 목록 및 전자서명 트랜잭션 | `GET/POST /api/v2/r/employment-contracts`<br>`POST /api/v2/hr/contracts` (`src/app/api/v2/hr/contracts/route.ts:5`) | 기본정보 저장은 범용 자원, MFA 기반 확정은 전용 route로 매핑. |
  | `hr/departments/route.ts` | `useDepartmentActions.ts:25` 호출; 부서 생성/수정/삭제 | 대응 v2: **없음** (부서 마스터 `departments` v2 자원 부재) | **서버 결손**. 신규 v2 자원 `departments` 등록 필수. |
  | `hr/evaluations/route.ts` | 인사평가 점수 및 등급 산출 | `PATCH /api/v2/r/evaluations/[id]`<br>`POST /api/v2/hr/evaluation` (`src/app/api/v2/hr/evaluation/route.ts:5`) | 범용 수정 및 MFA 전용 라우트로 매핑 완료. |
  | `hr/leave/balance/route.ts` | `JoinDateField.tsx:58` 호출; 직원 연차 잔여일수 조회 | `GET /api/v2/engines/attendance/leave-balances` (`src/app/api/v2/engines/attendance/leave-balances/route.ts:5`) | **v2 엔드포인트 구현 완료**. 클라이언트 훅 전환 필요. |
  | `hr/mbo/route.ts` | `MboPeriodManagementSection.tsx:39, 64, 102` 호출; MBO 평가기간 생성/마감 | `GET/POST /api/v2/r/evaluation-cycles`<br>`POST /api/v2/r/evaluation-cycles/[id]/transition` | 범용 자원 및 전이 라우트로 매핑 완료. |
  | `hr/payroll-settings/route.ts` | `PayrollSettingsModal.tsx:58` 호출; 급여 기본 정책 설정 | `GET/POST /api/v2/r/pay-components` | 범용 자원 라우트로 매핑 완료. |
  | `hr/payroll/route.ts` | `usePayStubSaveAction.ts:39, 87` 호출; 급여 대장 산출 및 확정 | `POST /api/v2/engines/payroll/run` (`src/app/api/v2/engines/payroll/run/route.ts:5`)<br>`POST /api/v2/hr/payroll-actions` | **v2 전용 엔드포인트 구현 완료**. 클라이언트 전환 필요. |
  | `hr/recruiting/download-sar/route.ts` | 채용 서류 다운로드 및 감사 기록 | `GET /api/v2/recruiting/applications/[id]/download` (`src/app/api/v2/recruiting/applications/[id]/download/route.ts:7`) | **v2 전용 엔드포인트 구현 완료** (다운로드 시 자동 감사 기록). |
  | `hr/staff/effective-permissions/route.ts` | `EffectivePermissionModal.tsx:48` 호출; 유효 권한 조회 | `/api/v2/me` claims 및 `/api/v2/r/employees/[id]` | 세션 및 직원 마스터 조회로 통합. |
  | `hr/staff/route.ts` | `useStaffManagement.ts:127`, `staffActions.ts:31` 호출; 직원 권한/직급/사번 수정 | `PATCH /api/v2/r/employees/[id]` (`src/app/api/v2/r/[resource]/[id]/route.ts:54`)<br>`POST /api/v2/hr/employees` | 범용 자원 수정 라우트로 100% 매핑 가능. |
  | `hr/staff-invites/route.ts` | 직원 초대 목록 조회 및 단건 발송 | `GET/POST /api/v2/invites` (`src/app/api/v2/invites/route.ts:7`) | **v2 엔드포인트 구현 완료** (단건 초대 및 목록). |
  | `hr/year-end/run/route.ts` | 연말정산 세액 계산 실행 | `POST /api/v2/engines/withholding/year-end/run` (`src/app/api/v2/engines/withholding/year-end/run/route.ts:19`) | **v2 전용 엔드포인트 구현 완료**. |
