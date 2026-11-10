---
intent: "PGR37-GU4 — 조사 보고서(ag-inv-gu/REPORT_AG-INV-GU.md)의 해당 묶음 절을 그대로 이행: 화면·서버를 v2 로 실제 연결하고 실패하는 시험부터."
risk: medium
bundle: "W4 화면 연결 — 조사 보고서가 컴포넌트 3~6개 단위로 나눈 묶음 하나."
owns:
  - "src/app/[lang]/collaboration/page.tsx"
  - "src/app/[lang]/collaboration/components/CollaborationContent.tsx"
  - "src/components/collaboration/CollabDashboardSection.tsx"
  - "src/components/collaboration/CollabTasksSection.tsx"
  - "src/components/collaboration/CollabBranchesSection.tsx"
  - "src/components/collaboration/CollabCalendarSection.tsx"
  - "src/components/collaboration/CompanyCalendar.tsx"
  - "src/components/collaboration/TaskModal.tsx"
  - "src/hooks/useCollaborationTasks.ts"
  - "src/hooks/useCompanyEvents.ts"
  - "src/components/collaboration/useCollabKpis.ts"
  - "src/app/[lang]/collaboration/__tests__/collaboration.ui.test.tsx"
  - "src/components/collaboration/__tests__/dashboardCalendarAlarm.ui.test.tsx"
  - "tests/pg/w4_g_collaboration.test.ts"
  - "REPORT_PGR37-GU4.md"
owns_source: "클로드 확인(11-10) — 위 보고서의 묶음 절 owns 목록을 그대로 옮김(백틱 경로 추출). 통합 브랜치 da9e9ef3 기준."
verify: "npx tsc --noEmit && npx vitest run && node scripts/harness/modal-portal-guard.mjs && node scripts/harness/view-inline-guard.mjs && node scripts/harness/line-guard.mjs"
attempt: 2
prior_failure:
  - "1회차가 새로 쓴 PG 시험 tests/pg/w4_g_collaboration.test.ts:195 가 응답 본문을 `(actRes as any).body?.status` 로 읽어 undefined 가 됐다 — Response 본문은 `await actRes.json()` 으로 읽어야 한다(클로드 확인)"
open:
  - none
---

## 2회차 할 일(이것만 한다 — 화면 변경은 1회차 작업 트리에 이미 있다, 지우지 마라)
1. tests/pg/w4_g_collaboration.test.ts:195 를 `const actBody = await actRes.json(); expect(actBody.status).toBe('DONE');` 로 바꾼다. 같은 파일에서 `(xxx as any).body` 로 본문을 읽는 다른 줄이 있으면 같은 방식으로 고친다(단언 값은 바꾸지 않는다).
2. 그 파일을 다시 돌린다(`npx vitest run -c vitest.pg.config.mts tests/pg/w4_g_collaboration.test.ts`). 그래도 status 가 'DONE' 이 아니면 고치지 말고 실제 응답 본문과 서버 src/app/api/v2/groupware/tasks/[id]/act/route.ts 의 반환 줄을 REPORT 에 적고 멈춘다.
3. 통과하면 verify 전체를 포그라운드로 돌려 요약 줄을 REPORT 에 덧붙인다.

포그라운드로만. 하위 에이전트 금지. 커밋하지 마라. BOM 없이. 비밀값 출력 금지. 설계 문서는 읽지 마라.
**기능을 지우거나 항상 503 으로 바꾸거나 단언을 지우거나 느슨하게 하거나 시험 제한 시간을 늘려 통과시키는 것 금지(사장님 규칙). 가짜 fetch 가 요청 내용과 상관없이 성공을 주는 시험 금지 — 목은 경로·메서드·x-company-id 헤더가 맞을 때만 성공을 돌려준다. 못 고치면 파일:줄과 이유를 REPORT 에 적고 멈춘다.**

## 할 일 — 아래 절이 계약 본문이다(보고서에서 그대로 옮김)
1. 아래 "실패하는 시험 후보"를 먼저 쓰고 실패를 확인(원문을 REPORT 에).
2. 아래 목적대로 owns 안의 화면·훅·서버를 고쳐 시험을 통과시킨다. owns 밖 파일을 고쳐야 통과하는 경우 그 파일은 고치지 말고 REPORT 에 파일:줄과 이유.
3. 검증(포그라운드, Postgres 127.0.0.1:5432 확인 후): npx tsc --noEmit, npx vitest run, npx vitest run -c vitest.ui.config.mts, 서버 파일을 바꿨으면 npx vitest run -c vitest.pg.config.mts. 요약 줄 원문을 REPORT 최종 검증 절에.

### [G-U4] 협업 대시보드·업무·캘린더 연결 계약 (11개 파일)
- **intent**: 전사 일정 등록/수정/삭제, 협업 Task 등록 및 전 지점 진행 현황을 v2 자원으로 100% 안착
- **owns**:
  - `src/app/[lang]/collaboration/page.tsx`
  - `src/app/[lang]/collaboration/components/CollaborationContent.tsx`
  - `src/components/collaboration/CollabDashboardSection.tsx`
  - `src/components/collaboration/CollabTasksSection.tsx`
  - `src/components/collaboration/CollabBranchesSection.tsx`
  - `src/components/collaboration/CollabCalendarSection.tsx`
  - `src/components/collaboration/CompanyCalendar.tsx`
  - `src/components/collaboration/TaskModal.tsx`
  - `src/hooks/useCollaborationTasks.ts`
  - `src/hooks/useCompanyEvents.ts`
  - `src/components/collaboration/useCollabKpis.ts`
  - `src/app/[lang]/collaboration/__tests__/collaboration.ui.test.tsx`
  - `src/components/collaboration/__tests__/dashboardCalendarAlarm.ui.test.tsx`
  - `tests/pg/w4_g_collaboration.test.ts`
- **실패하는 시험 후보**:
  - 이름: `should create collaboration task and toggle status via /api/v2/groupware/tasks/[id]/act`
  - 단언:
    - `expect(taskRes.status).toBe(201)` (POST `/api/v2/r/collaboration-tasks`)
    - `expect(actRes.status).toBe(200)` (POST `/api/v2/groupware/tasks/${taskId}/act` action: COMPLETE)
    - `expect(actRes.body.status).toBe('DONE')`
    - `expect(eventRes.status).toBe(201)` (POST `/api/v2/r/calendar-events`)
- **서버가 "없음"이라 막히는 항목**:
  - 전사 활동 신호 집계 v2 부재 (`useCollaborationActivity` -> `available: false`).
  - 실시간 동시 접속자 락 v2 부재 (`useRealtimePresence` -> `available: false`).
- **이 화면에 있는 쓰기 버튼과 지금 멱등키 처리**:
  - 신규 Task 등록 버튼 (`TaskModal.tsx:65`): `POST /api/v2/r/collaboration-tasks` (`client.ts:29` randomUUID).
  - Task 상태 토글 (`CollabTasksSection.tsx:94`): 현재 토스트 안내로 차단 (`useCollaborationTasks.ts:64`). `POST /api/v2/groupware/tasks/[id]/act`로 연결 필요.
  - 일정 저장 버튼 (`CompanyCalendar.tsx:112`): `POST /api/v2/r/calendar-events` (신규) 또는 `PATCH /api/v2/r/calendar-events/[id]` (`row_version` 낙관적 락, `useCompanyEvents.ts:70`).
  - 일정 삭제 버튼 (`CompanyCalendar.tsx:120`): `POST /api/v2/r/calendar-events/[id]/cancel` (`useCompanyEvents.ts:81`).
- **이 화면이 쓰는 기존 시험 파일 목록**:
  - `src/app/[lang]/collaboration/__tests__/collaboration.ui.test.tsx`
  - `src/components/collaboration/__tests__/dashboardCalendarAlarm.ui.test.tsx`
  - `tests/pg/w4_g_collaboration.test.ts`


## 금지
- 기능·분기·라우트 삭제, 항상 503, 단언 삭제·완화, 시험 제한 시간 늘리기, 요청과 무관하게 성공을 주는 가짜 fetch.
- owns 밖 파일 수정, 커밋, 공용 클라이언트 src/lib/v2/client.ts 수정.
- 새 파일 200줄 초과(line-guard) — 시험은 새 파일로 나눈다.
- 화면 시험을 수집 경로 밖(tests/ui, tests/finance 등)에 두는 것. vitest.ui.config.mts:10-16 이 모으는 곳은 src/components/**/__tests__/*.ui.test.tsx·src/app/**/__tests__/*.ui.test.tsx 다. 전체 UI 실행 원문에 새 시험 파일 이름이 찍혀야 한다.
- tests/e2e 의 page.route 가 메서드·x-company-id 를 보지 않고 성공을 주는 것, route 처리기 안 expect.
- 시험 안에서 ALTER TABLE·CREATE·DROP 로 표 구조를 바꿔 통과시키는 것, 등록부·전수 시험에서 검사 대상을 필터로 빼는 것, v2 요청이 실패하면 옛 경로(/api/... v1·Firestore)로 조용히 넘어가는 대체 동작.
- v2 로 바꾼 쓰기 요청의 멱등키를 클릭마다 새로 만드는 것(같은 작업의 재시도는 같은 Idempotency-Key — v2Fetch 에 headers 로 넘긴다). useEffect·useCallback 의존성에 번역 함수 t 나 appUser 객체를 통째로 넣는 것(값으로 좁힌다).
- 아래 옛 데이터 출처 줄(조사 보고서 대조표)을 그대로 남긴 채 통과시키는 것. 각 줄은 v2 엔드포인트 호출로 바뀌어야 한다:
  | `[lang]/collaboration` | `src/app/[lang]/collaboration/components/CollaborationContent.tsx` | 훅 호출 · `useCollaborationTasks` (`src/app/[lang]/collaboration/components/CollaborationContent.tsx:37`), `useCompanyEvents` (`:58`), `useCollaborationActivity` (`:59`), `useRealtimePresence` (`:35`) | 범용: `/api/v2/r/collaboration-tasks`, `/api/v2/r/calendar-events` | 탭 전환 및 자식 섹션 상태 위임 | 완료(v2 연결) |
  | `[lang]/collaboration` | `src/hooks/useCollaborationTasks.ts` | v2 훅 호출 · `useV2List('collaboration-tasks')` (`src/hooks/useCollaborationTasks.ts:29`), `useV2List('employees')` (`:30`), `useV2Mutation` (`:31`), `useV2Realtime` (`:32`) | 업무: `/api/v2/r/collaboration-tasks`<br>직원: `/api/v2/r/employees`<br>액션: `POST /api/v2/groupware/tasks/[id]/act` | ① Task 등록: `POST /api/v2/r/collaboration-tasks` (`:56`)<br>② 상태 변경: `toast.error('준비 중')` (`:64`) | **부분 (생성 완료, 상태 토글 미연결)** |
  | `[lang]/collaboration` | `src/hooks/useCompanyEvents.ts` | v2 훅 호출 · `useV2List('calendar-events')` (`src/hooks/useCompanyEvents.ts:34`), `useV2Mutation` (`:35`), `useV2Realtime` (`:36`) | 일정: `/api/v2/r/calendar-events`<br>참석자: `POST /api/v2/groupware/calendar/[id]/participants` | ① 등록: `POST /api/v2/r/calendar-events` (`:72`)<br>② 수정: `PATCH /api/v2/r/calendar-events/[id]` (`:70`)<br>③ 삭제: `POST /api/v2/r/calendar-events/[id]/cancel` (`:81`) | **완료 (v2 단독)** |
