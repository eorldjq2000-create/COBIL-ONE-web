---
intent: "PGR37-GU6 — 조사 보고서(ag-inv-gu/REPORT_AG-INV-GU.md)의 해당 묶음 절을 그대로 이행: 화면·서버를 v2 로 실제 연결하고 실패하는 시험부터."
risk: medium
bundle: "W4 화면 연결 — 조사 보고서가 컴포넌트 3~6개 단위로 나눈 묶음 하나."
owns:
  - "src/app/[lang]/collaboration/projects/page.tsx"
  - "src/components/projects/ProjectMain.tsx"
  - "src/components/projects/ProjectList.tsx"
  - "src/components/projects/ProjectDetailView.tsx"
  - "src/components/projects/ProjectCreateModal.tsx"
  - "src/components/projects/ProjectStatusModal.tsx"
  - "src/components/projects/ProjectTaskForm.tsx"
  - "src/components/projects/projectV2Types.ts"
  - "src/components/projects/useProjects.ts"
  - "src/components/projects/__tests__/projects.ui.test.tsx"
  - "src/components/projects/projectUi.test.ts"
  - "src/lib/projects/projectStatus.test.ts"
  - "tests/pg/w4_g_projects.test.ts"
  - "REPORT_PGR37-GU6.md"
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

### [G-U6] 프로젝트 관리·공수·마일스톤 연결 계약 (9개 파일)
- **intent**: 프로젝트 생성, 상태 전이, 프로젝트 하위 업무 등록 및 공수 전표 연동을 v2 자원으로 100% 안착
- **owns**:
  - `src/app/[lang]/collaboration/projects/page.tsx`
  - `src/components/projects/ProjectMain.tsx`
  - `src/components/projects/ProjectList.tsx`
  - `src/components/projects/ProjectDetailView.tsx`
  - `src/components/projects/ProjectCreateModal.tsx`
  - `src/components/projects/ProjectStatusModal.tsx`
  - `src/components/projects/ProjectTaskForm.tsx`
  - `src/components/projects/projectV2Types.ts`
  - `src/components/projects/useProjects.ts`
  - `src/components/projects/__tests__/projects.ui.test.tsx`
  - `src/components/projects/projectUi.test.ts`
  - `src/lib/projects/projectStatus.test.ts`
  - `tests/pg/w4_g_projects.test.ts`
- **실패하는 시험 후보**:
  - 이름: `should create project, transition status to ACTIVE, and create project task via v2`
  - 단언:
    - `expect(projRes.status).toBe(201)` (POST `/api/v2/r/projects`)
    - `expect(actRes.status).toBe(200)` (POST `/api/v2/groupware/projects/${projId}/act` action: ACTIVATE)
    - `expect(actRes.body.status).toBe('ACTIVE')`
    - `expect(taskRes.status).toBe(201)` (POST `/api/v2/r/project-tasks`)
    - `expect(taskRes.body.planned_minutes).toBe(120)`
- **서버가 "없음"이라 막히는 항목**:
  - 프로젝트 마일스톤 토글 엔드포인트 부재 (`handleToggleMilestone` stub).
  - 상태 변경 사유/메모 저장 전용 컬럼/엔드포인트 부재 (`ProjectStatusModal.tsx:34` 안내 문구).
- **이 화면에 있는 쓰기 버튼과 지금 멱등키 처리**:
  - 프로젝트 생성 버튼 (`ProjectCreateModal.tsx:42`): `POST /api/v2/r/projects` (`useProjects.ts:32`).
  - 프로젝트 상태 변경 버튼 (`ProjectStatusModal.tsx:37`): `POST /api/v2/r/projects/[id]/transition` (`useProjects.ts:42`) 또는 `POST /api/v2/groupware/projects/[id]/act`.
  - 프로젝트 업무 등록 버튼 (`ProjectTaskForm.tsx:46`): `POST /api/v2/r/project-tasks` (`ProjectTaskForm.tsx:35`).
- **이 화면이 쓰는 기존 시험 파일 목록**:
  - `src/components/projects/__tests__/projects.ui.test.tsx`
  - `src/components/projects/projectUi.test.ts`
  - `src/lib/projects/projectStatus.test.ts`
  - `tests/pg/w4_g_projects.test.ts`


## 금지
- 기능·분기·라우트 삭제, 항상 503, 단언 삭제·완화, 시험 제한 시간 늘리기, 요청과 무관하게 성공을 주는 가짜 fetch.
- owns 밖 파일 수정, 커밋, 공용 클라이언트 src/lib/v2/client.ts 수정.
- 새 파일 200줄 초과(line-guard) — 시험은 새 파일로 나눈다.
- 화면 시험을 수집 경로 밖(tests/ui, tests/finance 등)에 두는 것. vitest.ui.config.mts:10-16 이 모으는 곳은 src/components/**/__tests__/*.ui.test.tsx·src/app/**/__tests__/*.ui.test.tsx 다. 전체 UI 실행 원문에 새 시험 파일 이름이 찍혀야 한다.
- tests/e2e 의 page.route 가 메서드·x-company-id 를 보지 않고 성공을 주는 것, route 처리기 안 expect.
- 시험 안에서 ALTER TABLE·CREATE·DROP 로 표 구조를 바꿔 통과시키는 것, 등록부·전수 시험에서 검사 대상을 필터로 빼는 것, v2 요청이 실패하면 옛 경로(/api/... v1·Firestore)로 조용히 넘어가는 대체 동작.
- v2 로 바꾼 쓰기 요청의 멱등키를 클릭마다 새로 만드는 것(같은 작업의 재시도는 같은 Idempotency-Key — v2Fetch 에 headers 로 넘긴다). useEffect·useCallback 의존성에 번역 함수 t 나 appUser 객체를 통째로 넣는 것(값으로 좁힌다).
- 아래 옛 데이터 출처 줄(조사 보고서 대조표)을 그대로 남긴 채 통과시키는 것. 각 줄은 v2 엔드포인트 호출로 바뀌어야 한다:
  | `[lang]/collaboration/projects` | `src/components/projects/ProjectMain.tsx` | 훅 호출 · `useProjects` (`src/components/projects/ProjectMain.tsx:18`) | 범용: `/api/v2/r/projects`, `/api/v2/r/parties`, `/api/v2/r/project-tasks` | 프로젝트 생성/상태 변경 모달 트리거 | 완료(v2 연결) |
  | `[lang]/collaboration/projects` | `src/components/projects/useProjects.ts` | v2 훅 호출 · `useV2List('projects')` (`src/components/projects/useProjects.ts:19`), `useV2List('parties')` (`:20`), `useV2List('project-tasks')` (`:21`), `useV2Realtime` (`:25`), `useV2Mutation` (`:23`) | 프로젝트: `/api/v2/r/projects`<br>거래처: `/api/v2/r/parties`<br>업무: `/api/v2/r/project-tasks`<br>전용: `POST /api/v2/groupware/projects/[id]/act` | ① 프로젝트 생성: `POST /api/v2/r/projects` (`:32`)<br>② 상태 전이: `POST /api/v2/r/projects/[id]/transition` (`:42`)<br>③ 마일스톤 토글: 스텁 (`:56`) | **완료 (v2 단독)** |
  | `[lang]/collaboration/projects` | `src/components/projects/ProjectTaskForm.tsx` | v2 훅 호출 · `useV2List('employees')` (`src/components/projects/ProjectTaskForm.tsx:20`), `useV2Mutation('project-tasks')` (`:21`) | 업무: `/api/v2/r/project-tasks`<br>직원: `/api/v2/r/employees` | 프로젝트 업무 등록: `POST /api/v2/r/project-tasks` (`:35`) | **완료 (v2 단독)** |
