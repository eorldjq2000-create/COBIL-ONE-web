---
intent: "PGR34-HU5 — 조사 보고서(ag-inv-hu/REPORT_AG-INV-HU.md)의 해당 묶음 절을 그대로 이행: 화면·서버를 v2 로 실제 연결하고 실패하는 시험부터."
risk: medium
bundle: "W4 화면 연결 — 조사 보고서가 컴포넌트 3~6개 단위로 나눈 묶음 하나."
owns:
  - "src/hooks/useRecruitingAts.ts"
  - "src/app/[lang]/hr/recruiting/components/RecruitingContent.tsx"
  - "src/hooks/hr/useHrEvaluations.ts"
  - "src/app/[lang]/hr/mbo/components/MboContent.tsx"
  - "src/hooks/useEducationCompliances.ts"
  - "src/components/hr/EducationComplianceWidget.tsx"
  - "src/components/hr/__tests__/hrEvaluations.ui.test.tsx"
  - "src/components/hr/__tests__/hrRecruiting.ui.test.tsx"
  - "src/components/hr/__tests__/hrEducation.ui.test.tsx"
  - "tests/pg/w4_h_recruiting.test.ts"
  - "REPORT_PGR34-HU5.md"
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

### [H-U5] 채용 ATS·평가·MBO·법정교육 화면 연결 계약 (6개 파일)
- **intent**: 채용 ATS 심사, 인사평가 입력, MBO 다단계 제출, 법정교육 신청 뷰를 v2 전용 엔드포인트로 100% 전환
- **owns**:
  - `src/hooks/useRecruitingAts.ts`
  - `src/app/[lang]/hr/recruiting/components/RecruitingContent.tsx`
  - `src/hooks/hr/useHrEvaluations.ts`
  - `src/app/[lang]/hr/mbo/components/MboContent.tsx`
  - `src/hooks/useEducationCompliances.ts`
  - `src/components/hr/EducationComplianceWidget.tsx`
  - `src/components/hr/__tests__/hrEvaluations.ui.test.tsx`
  - `src/components/hr/__tests__/hrRecruiting.ui.test.tsx`
  - `src/components/hr/__tests__/hrEducation.ui.test.tsx`
  - `tests/pg/w4_h_recruiting.test.ts`
- **실패하는 시험 후보**:
  - 이름: `should transition candidate stage to HIRED and create education registration via v2`
  - 단언:
    - `expect(hireRes.status).toBe(200)` (POST `/api/v2/recruiting/applications/${id}/hire`)
    - `expect(mboPatchRes.status).toBe(200)` (PATCH `/api/v2/r/evaluations/${id}`)
    - `expect(eduRegRes.status).toBe(201)` (POST `/api/v2/r/education-registrations`)
- **서버가 "없음"이라 막히는 항목**:
  - **없음** (채용 합격 전환 `/hire`, 서류 다운로드 `/download`, 평가 및 교육 자원이 이미 완벽히 준비됨).


## 금지
- 기능·분기·라우트 삭제, 항상 503, 단언 삭제·완화, 시험 제한 시간 늘리기, 요청과 무관하게 성공을 주는 가짜 fetch.
- owns 밖 파일 수정, 커밋, 공용 클라이언트 src/lib/v2/client.ts 수정.
- 새 파일 200줄 초과(line-guard) — 시험은 새 파일로 나눈다.
- 화면 시험을 수집 경로 밖(tests/ui, tests/finance 등)에 두는 것. vitest.ui.config.mts:10-16 이 모으는 곳은 src/components/**/__tests__/*.ui.test.tsx·src/app/**/__tests__/*.ui.test.tsx 다. 전체 UI 실행 원문에 새 시험 파일 이름이 찍혀야 한다.
- tests/e2e 의 page.route 가 메서드·x-company-id 를 보지 않고 성공을 주는 것, route 처리기 안 expect.
- 아래 옛 데이터 출처 줄(조사 보고서 대조표)을 그대로 남긴 채 통과시키는 것. 각 줄은 v2 엔드포인트 호출로 바뀌어야 한다:
  | `[lang]/hr/evaluation` | `src/app/[lang]/hr/evaluation/components/EvaluationContent.tsx` | 훅 호출 · `src/hooks/hr/useHrEvaluations.ts:20` | 범용 평가: `/api/v2/r/evaluations` (`src/app/api/v2/r/[resource]/route.ts:11`)<br>범용 직원: `/api/v2/r/employees`<br>범용 주기: `/api/v2/r/evaluation-cycles` | 평가 입력: `saveEvaluation` → `PATCH /api/v2/r/evaluations/[id]` | **완료 (v2 단독)** |
  | `[lang]/hr/evaluation` | `src/hooks/hr/useHrEvaluations.ts` | v2 훅 · `useHrRows('evaluations')` (`src/hooks/hr/useHrEvaluations.ts:21`)<br>v2 훅 · `useHrRows('employees')` (`:22`)<br>v2 훅 · `useHrRows('evaluation-cycles')` (`:23`) | 범용 평가: `/api/v2/r/evaluations`<br>범용 직원: `/api/v2/r/employees`<br>범용 주기: `/api/v2/r/evaluation-cycles`<br>전용 라우트: `POST /api/v2/hr/evaluation` (`src/app/api/v2/hr/evaluation/route.ts:5`) | 평가 점수 저장: `mutation.mutate` (`:30`) → `PATCH /api/v2/r/evaluations/[id]` (`src/app/api/v2/r/[resource]/[id]/route.ts:54`) | **완료 (v2 단독)** |
  | `[lang]/hr/mbo` | `src/app/[lang]/hr/mbo/components/MboContent.tsx` | v2 훅 · `useHrRows('evaluations')` (`src/app/[lang]/hr/mbo/components/MboContent.tsx:25`)<br>v2 훅 · `useHrRows('employees')` (`:26`)<br>v2 훅 · `useHrRows('evaluation-cycles')` (`:27`)<br>컴포넌트 · `HrPending` (`"평가 코멘트·자동 등급 산출"`) | 범용 평가: `/api/v2/r/evaluations`<br>범용 직원: `/api/v2/r/employees`<br>범용 주기: `/api/v2/r/evaluation-cycles` | MBO 3단계(자가/부서장/임원) 점수 제출: `mutation.mutate` (`:39`) → `PATCH /api/v2/r/evaluations/[id]` | 부분 (v2 단독 + 일부 준비중) |
  | `[lang]/hr` | `src/components/hr/EducationComplianceWidget.tsx` | 훅 호출 · `src/hooks/useEducationCompliances.ts:21`<br>컴포넌트 · `HrPending` (`"수료증 업로드·OCR·배치일 경보"`) | 법정교육: `/api/v2/r/statutory-educations`<br>교육신청: `/api/v2/r/education-registrations`<br>이수기록: `/api/v2/r/education-records` | ① 신규 교육 신청: `registerNewHire` → `POST /api/v2/r/education-registrations`<br>② 수료 승인/반려: `reviewCertificate` → `POST /api/v2/r/education-registrations/[id]/transition` | 부분 (v2 단독 + 일부 준비중) |
  | `[lang]/hr` | `src/hooks/useEducationCompliances.ts` | v2 훅 · `useHrRows('employees')` (`src/hooks/useEducationCompliances.ts:22`)<br>v2 훅 · `useHrRows('statutory-educations')` (`:23`)<br>v2 훅 · `useHrRows('education-registrations')` (`:24`)<br>v2 훅 · `useHrRows('education-records')` (`:25`) | `/api/v2/r/statutory-educations`<br>`/api/v2/r/education-registrations`<br>`/api/v2/r/education-records` | 교육 신청 및 상태 전이 모두 v2 라우트로 수행 | **완료 (v2 단독)** |
  | `[lang]/hr/recruiting` | `src/app/[lang]/hr/recruiting/components/RecruitingContent.tsx` | 훅 호출 · `src/hooks/useRecruitingAts.ts:11`<br>컴포넌트 · `HrPending` (`"지원자 성명·지원자 등록·이력서·AI 평가·자동 파기"`) | 공고: `/api/v2/r/job-postings`<br>지원자: `/api/v2/r/candidates` (**readOnly**)<br>지원서: `/api/v2/r/applications` | 공고 등록: `createPosting` → `POST /api/v2/r/job-postings`<br>전형 변경: `updateCandidateStage` → `POST /api/v2/r/applications/[id]/transition` | 부분 (v2 단독 + 일부 준비중) |
  | `[lang]/hr/recruiting` | `src/hooks/useRecruitingAts.ts` | v2 훅 · `useHrRows('job-postings')` (`src/hooks/useRecruitingAts.ts:14`)<br>v2 훅 · `useHrRows('candidates')` (`:15`)<br>v2 훅 · `useHrRows('applications')` (`:16`) | 범용 공고: `/api/v2/r/job-postings`<br>범용 지원자: `/api/v2/r/candidates` (**readOnly**)<br>범용 지원서: `/api/v2/r/applications`<br>채용전환: `POST /api/v2/recruiting/applications/[id]/hire`<br>서류다운: `GET /api/v2/recruiting/applications/[id]/download` | 공고 생성: `mutation.mutate` (`:20`) → `POST /api/v2/r/job-postings`<br>전형 전이: `updateRecruitingCandidateStage` (`:26`) → `POST /api/v2/r/applications/[id]/transition` | **완료 (v2 단독)** |
