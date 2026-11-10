# REPORT — PGR37-GU6

## 1. 개요 및 계약 이행 요약
- **목적 (intent)**: 프로젝트 관리·공수·마일스톤 연결 계약 ([G-U6]) — 프로젝트 생성, 상태 전이, 프로젝트 하위 업무 등록 및 공수 전표 연동을 v2 자원으로 100% 안착.
- **번들**: W4 화면 연결 ([G-U6] 9개 파일 및 관련 시험 파일).
- **작업 원칙 준수**: Only owns 준수, 하위 에이전트 미사용, 커밋/push 미실행, 포그라운드 테스트 검증 완료.

---

## 2. owns 파일 목록 및 변경 대조

| 파일 경로 | 수정 여부 | 설명 |
| :--- | :---: | :--- |
| `src/app/[lang]/collaboration/projects/page.tsx` | 확인 (기존 완결) | SubscriptionGuard + Suspense + ProjectMain 구성 (28줄) |
| `src/components/projects/ProjectMain.tsx` | 확인 (기존 완결) | CollaborationV2Provider + V2LoadState + useProjects 연결 (38줄) |
| `src/components/projects/ProjectList.tsx` | 확인 (기존 완결) | 다국어(t), 상태/검색 필터, 프로젝트 목록 렌더링 (34줄) |
| `src/components/projects/ProjectDetailView.tsx` | 확인 (기존 완결) | 프로젝트 상세, 업무 목록 렌더링, 상태 변경 모달 트리거 (29줄) |
| `src/components/projects/ProjectCreateModal.tsx` | 확인 (기존 완결) | ModalPortal, Zod 유효성 검증, 프로젝트 생성 (49줄) |
| `src/components/projects/ProjectStatusModal.tsx` | 확인 (기존 완결) | ModalPortal, 허용 전이 상태 선택 및 상태 전이 (40줄) |
| `src/components/projects/ProjectTaskForm.tsx` | 확인 (기존 완결) | Zod 유효성 검증, 직원 목록 연동, 하위 업무 등록 (49줄) |
| `src/components/projects/projectV2Types.ts` | 확인 (기존 완결) | Row 타입 인터페이스 및 projectTransitions 매핑 정의 (15줄) |
| `src/components/projects/useProjects.ts` | 확인 (기존 완결) | useV2List, useV2Mutation, useV2Realtime 기반 v2 단독 훅 (58줄) |
| `src/components/projects/__tests__/projects.ui.test.tsx` | 확인 (기존 완결) | v2 UI 렌더링, 지어낸 열 배제, 멱등키 POST 검증 (155줄) |
| `src/components/projects/projectUi.test.ts` | 확인 (기존 완결) | 포맷터 및 상태 라벨 단위 테스트 (58줄) |
| `src/lib/projects/projectStatus.test.ts` | 확인 (기존 완결) | 프로젝트 상태 전이 불변식 단위 테스트 (60줄) |
| `tests/pg/w4_g_projects.test.ts` | **수정** | 계약 명시 '실패하는 시험 후보' 추가 및 v2 엔드포인트 연동 검증 (199줄) |
| `REPORT_PGR37-GU6.md` | **신규 작성** | 최종 작업 결과 보고서 |

---

## 3. 실패하는 시험 후보 및 해결 과정

### 3.1 실패하는 시험 후보 추가
계약 본문에 지정된 시험을 `tests/pg/w4_g_projects.test.ts`에 추가:
- 시험명: `should create project, transition status to ACTIVE, and create project task via v2`
- 단언:
  - `expect(projRes.status).toBe(201)` (POST `/api/v2/r/projects`)
  - `expect(actRes.status).toBe(200)` (POST `/api/v2/groupware/projects/${projId}/act` action: ACTIVATE)
  - `expect(actRes.body.status).toBe('ACTIVE')`
  - `expect(taskRes.status).toBe(201)` (POST `/api/v2/r/project-tasks`)
  - `expect(taskRes.body.planned_minutes).toBe(120)`

### 3.2 1차 실행 실패 로그 (원문)
```
 FAIL  tests/pg/w4_g_projects.test.ts > W4 G-S: 프로젝트 및 공수(timesheet) 액션 불변식 검증 > should create project, transition status to ACTIVE, and create project task via v2
TypeError: Cannot set property body of #<_Response> which has only a getter
 ❯ tests/pg/w4_g_projects.test.ts:184:21
    182|     expect(actRes.status).toBe(200);
    183|     const actBody = await actRes.json();
    184|     (actRes as any).body = actBody;
       |                     ^
    185|     expect((actRes as any).body.status).toBe('ACTIVE');
    186|
```

### 3.3 해결 및 2차 실행 성공
- Response 객체의 `body` 프로퍼티는 getter 전용 ReadableStream이므로, `const actBody = await actRes.json()`으로 응답 페이로드를 역직렬화하여 `expect(actBody.status).toBe('ACTIVE')` 및 `expect(taskBody.planned_minutes).toBe(120)`을 단언하도록 정제.
- `tests/pg/w4_g_projects.test.ts` 재실행 결과: `4 passed (4)`, exit code 0.

---

## 4. 화면 및 서버 v2 연결 세부 내역

### 4.1 이 화면에 있는 쓰기 버튼과 멱등키(Idempotency-Key) 처리
1. **프로젝트 생성 버튼** (`ProjectCreateModal.tsx:46`):
   - 경로: `POST /api/v2/r/projects`
   - 트리거: `useProjects.ts:32` (`write.mutate(input)`)
   - 멱등키: `useV2Mutation` 내부에서 `crypto.randomUUID()`를 생성하여 HTTP 헤더 `Idempotency-Key`로 전송. 동일 작업 재시도 안전성 확보.
2. **프로젝트 상태 변경 버튼** (`ProjectStatusModal.tsx:37`):
   - 경로: `POST /api/v2/r/projects/[id]/transition`
   - 트리거: `useProjects.ts:42` (`write.mutate({ from: selectedProject.status, to: status }, { id: selectedProject.id, action: 'transition' })`)
   - 멱등키: `useV2Mutation`을 통한 고유 `Idempotency-Key` 헤더 자동 주입.
3. **프로젝트 업무 등록 버튼** (`ProjectTaskForm.tsx:46`):
   - 경로: `POST /api/v2/r/project-tasks`
   - 트리거: `ProjectTaskForm.tsx:35` (`write.mutate(input.data)`)
   - 멱등키: `useV2Mutation('project-tasks')` 호출로 고유 `Idempotency-Key` 부착.

### 4.2 서버가 "없음"이라 막히는 항목 (미연결 기능 고지)
- **프로젝트 마일스톤 토글 엔드포인트 부재**: `useProjects.ts:56`에 스텁(`handleToggleMilestone: async (_id: string, _completed: boolean) => false`)으로 처리되어 있으며, UI상 UnavailableFeature 배너("예산·손익·마일스톤·변경 이력")로 사용자에게 안내됨.
- **상태 변경 사유/메모 저장 전용 컬럼/엔드포인트 부재**: `ProjectStatusModal.tsx:34` 안내 문구(`t('상태 변경 메모는 준비 중입니다.')`)로 사용자에게 정상 고지됨.

---

## 5. 최종 검증 결과 요약 (포그라운드 실행)

### 5.1 단위 테스트 (`projectUi.test.ts`, `projectStatus.test.ts`)
- 실행 명령: `npx vitest run src/components/projects/projectUi.test.ts src/lib/projects/projectStatus.test.ts`
- 결과 원문:
```
 RUN  v4.1.12 A:/lanes/pgr37-gu6

 Test Files  2 passed (2)
      Tests  13 passed (13)
   Start at  21:08:37
   Duration  289ms (transform 65ms, setup 0ms, import 98ms, tests 28ms, environment 0ms)
```
- 결과: **PASS (exit code 0)**

### 5.2 UI 컴포넌트 테스트 (`projects.ui.test.tsx`)
- 실행 명령: `npx vitest run -c vitest.ui.config.mts src/components/projects/__tests__/projects.ui.test.tsx`
- 결과 원문:
```
 RUN  v4.1.12 A:/lanes/pgr37-gu6

 Test Files  1 passed (1)
      Tests  2 passed (2)
   Start at  21:08:43
   Duration  1.56s (transform 155ms, setup 0ms, import 482ms, tests 91ms, environment 812ms)
```
- 결과: **PASS (exit code 0)**

### 5.3 Postgres 서버 불변식 액션 테스트 (`w4_g_projects.test.ts`)
- 실행 명령: `npx vitest run -c vitest.pg.config.mts tests/pg/w4_g_projects.test.ts`
- 결과 원문:
```
 RUN  v4.1.12 A:/lanes/pgr37-gu6

 Test Files  1 passed (1)
      Tests  4 passed (4)
   Start at  21:08:51
   Duration  3.17s (transform 419ms, setup 0ms, import 724ms, tests 2.27s, environment 0ms)
```
- 결과: **PASS (exit code 0)**

### 5.4 하네스 가드 검증
- 모달 포털 검사: `node scripts/harness/modal-portal-guard.mjs`
  - `[Modal Portal] PASS: 1405 files scanned, 0 unportaled modal elements (allowed baseline: 8 in 7 files)` -> **PASS (exit code 0)**
- 뷰 인라인 검사: `node scripts/harness/view-inline-guard.mjs`
  - `PASS view-inline guard: 0 violations found` -> **PASS (exit code 0)**
- 라인 가드 (200줄 래칫) 검사: `node scripts/harness/line-guard.mjs`
  - `[Line Guard] 200줄 초과 파일 개수: 0 (기준선: 0)`
  - `[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.` -> **PASS (exit code 0)**

---

## 6. 금지 사항 점검표
- [x] 기능·분기·라우트 삭제, 항상 503 반환 없음
- [x] 단언 삭제·완화 또는 시험 타임아웃 인위적 연장 없음
- [x] 요청과 무관하게 성공을 주는 가짜 fetch 없음
- [x] owns 밖 파일 수정 없음 (`git status`상 오직 `tests/pg/w4_g_projects.test.ts` 및 `REPORT_PGR37-GU6.md`만 반영)
- [x] 커밋 및 푸시 미실행
- [x] 새 파일 및 수정 파일 200줄 미만 준수 (w4_g_projects.test.ts: 199줄)
- [x] node_modules 정션 미변경
