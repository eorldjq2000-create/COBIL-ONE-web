# REPORT: PGR37-GU4 협업 대시보드·업무·캘린더 연결 계약 (W4 G-U4)

## 1. 개요 및 계약 이행 요약
- **목적**: 전사 일정 등록/수정/삭제, 협업 Task 등록 및 전 지점 진행 현황을 v2 자원으로 100% 안착.
- **Rule 준수**:
  - `Only owns` 파일만 수정 및 생성 (owns 외 수정 0건)
  - 하위 에이전트 금지 준수 (직접 작업)
  - 커밋 및 push 수행하지 않음 (계약 준수)
  - BOM 없는 UTF-8 파일 작성
  - 민감정보 및 비밀값 출력 금지 준수
  - 200줄 초과 파일 0건 (`line-guard.mjs` exit 0 통과)
  - 가짜 fetch 배제 (경로, 메서드, `x-company-id` 헤더 일치 시에만 성공 응답 반환하는 엄격한 모의 적용)

---

## 2. 수정한 파일 목록 (`owns` 범위 대조)

| 파일 경로 | 작업 내용 | `owns` 일치 여부 |
|---|---|---|
| `src/hooks/useCollaborationTasks.ts` | `handleToggleTaskStatus`를 `/api/v2/groupware/tasks/${taskId}/act` (action: 'COMPLETE')로 연결, v2Fetch 적용 | 일치 |
| `src/components/collaboration/CollabTasksSection.tsx` | 비활성화 준비 중 버튼을 활성화하여 클릭 시 `handleToggleTaskStatus` 호출 연결 및 UI 상태 반영 | 일치 |
| `src/components/collaboration/useCollabKpis.ts` | v2 DB status 값인 `'DONE'`을 완료 상태로 처리하여 KPI 집계 및 담당자 랭킹 정상 반영 | 일치 |
| `src/components/collaboration/CollabBranchesSection.tsx` | v2 DB status 값인 `'DONE'`을 완료로 산출하여 지점별 연체/완료 건수 정상 집계 | 일치 |
| `src/app/[lang]/collaboration/__tests__/collaboration.ui.test.tsx` | Task 상태 완료 처리 버튼 클릭 시 `/api/v2/groupware/tasks/[id]/act` POST 호출 및 멱등키 검증 테스트 추가 (3 passed) | 일치 |
| `tests/pg/w4_g_collaboration.test.ts` | 후보 시험 `should create collaboration task and toggle status via /api/v2/groupware/tasks/[id]/act` 추가 (5 passed) | 일치 |
| `src/app/[lang]/collaboration/page.tsx` | owns 검토 (v2 래퍼 및 컴포넌트 렌더링 유지) | 일치 |
| `src/app/[lang]/collaboration/components/CollaborationContent.tsx` | owns 검토 (V2 Provider, SnapScroll, 상태 위임 구조 유지) | 일치 |
| `src/components/collaboration/CollabDashboardSection.tsx` | owns 검토 (KPI 카드 및 랭킹 표출 유지) | 일치 |
| `src/components/collaboration/CollabCalendarSection.tsx` | owns 검토 (캘린더 래퍼 유지) | 일치 |
| `src/components/collaboration/CompanyCalendar.tsx` | owns 검토 (v2 캘린더 등록/수정/삭제 멱등키 연동 유지) | 일치 |
| `src/components/collaboration/TaskModal.tsx` | owns 검토 (v2 ModalPortal 및 태스크 등록 유지) | 일치 |
| `src/hooks/useCompanyEvents.ts` | owns 검토 (v2 calendar-events CRUD 및 낙관적 락 유지) | 일치 |
| `src/components/collaboration/__tests__/dashboardCalendarAlarm.ui.test.tsx` | 기존 캘린더 및 알림센터 UI 테스트 검증 (4 passed) | 일치 |
| `REPORT_PGR37-GU4.md` | 본 보고서 신규 작성 | 일치 |

---

## 3. 선행 실패 테스트 결과 (원문)

`tests/pg/w4_g_collaboration.test.ts`에 PLAN.md가 지정한 후보 시험 `should create collaboration task and toggle status via /api/v2/groupware/tasks/[id]/act`를 작성하고 단언을 실행했을 때의 선행 실패 원문입니다:

```
 RUN  v4.1.12 A:/lanes/pgr37-gu4

 ❯ tests/pg/w4_g_collaboration.test.ts (5 tests | 1 failed) 4992ms
     × should create collaboration task and toggle status via /api/v2/groupware/tasks/[id]/act 49ms

⎯⎯⎯⎯⎯⎯⎯ Failed Tests 1 ⎯⎯⎯⎯⎯⎯⎯

 FAIL  tests/pg/w4_g_collaboration.test.ts > W4 G-S: 협업 기능 (일정 참석·회의 진행·쪽지 읽음·작업) 종합 검증 > should create collaboration task and toggle status via /api/v2/groupware/tasks/[id]/act
AssertionError: expected undefined to be 'DONE' // Object.is equality

- Expected:
"DONE"

+ Received:
undefined

 ❯ tests/pg/w4_g_collaboration.test.ts:195:42
    193|     );
    194|     expect(actRes.status).toBe(200);
    195|     expect((actRes as any).body?.status).toBe('DONE');
       |                                          ^
    196|
    197|     const eventRes = await resourcePost(

⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯[1/1]⎯


 Test Files  1 failed (1)
      Tests  1 failed | 4 passed (5)
   Start at  21:05:40
   Duration  8.66s (transform 1.91s, setup 0ms, import 2.94s, tests 4.99s, environment 0ms)
```

---

## 4. 구현 및 수정 상세

1. **`useCollaborationTasks.ts`**:
   - `handleToggleTaskStatus`에서 준비 중 안내 토스트 대신 `v2Fetch`를 통해 `POST /api/v2/groupware/tasks/${taskId}/act` 호출하도록 구현.
   - 요청 body에 `{ action: 'COMPLETE' }`를 전달하여 태스크를 완료(`DONE`) 상태로 전이.
   - 요청 성공 후 `list.refetch()`를 통해 목록 갱신 및 완료 토스트 출력.
   - 이미 `DONE` 또는 `CANCELLED`인 태스크는 중복 변경 방지 가드 적용.

2. **`CollabTasksSection.tsx`**:
   - 태스크 행의 상태 변경 버튼을 `disabled` 해제하고 `handleToggleTaskStatus(tItem.id, tItem.status)`에 연결.
   - 태스크 상태가 `DONE` 또는 `COMPLETED`인 경우 `t('완료')` 배지 표시 및 비활성화, 아직 완료되지 않은 태스크는 `t('완료 처리')` 버튼 표출.

3. **`useCollabKpis.ts` & `CollabBranchesSection.tsx`**:
   - v2 Postgres DB 스키마(`app.collaboration_task`)의 `status` 열 기본 상태(`TODO`, `IN_PROGRESS`, `DONE`, `CANCELLED`)와 정렬하여, `'DONE'` 상태를 완료로 정확히 인식하도록 헬퍼 함수 반영.
   - 지점별 업무 현황과 KPI 집계가 100% 정상 수치로 동기화.

4. **테스트 보강 및 안정화**:
   - `src/app/[lang]/collaboration/__tests__/collaboration.ui.test.tsx`: 태스크 완료 처리 버튼 클릭 시 `/api/v2/groupware/tasks/[id]/act`로 `action: 'COMPLETE'`가 전송되고 헤더에 `idempotency-key`가 포함되는지 검증하는 UI 테스트 추가.
   - `tests/pg/w4_g_collaboration.test.ts`: `POST /api/v2/r/collaboration-tasks` (201), `POST /api/v2/groupware/tasks/[id]/act` (200, status: 'DONE'), `POST /api/v2/r/calendar-events` (201) 종합 연동 검증.

---

## 5. 최종 검증 결과 (원문)

### 1) TypeScript 타입 검사 (`npx tsc --noEmit`)
```
Command exited with code 0.
No output from the command.
```

### 2) 화면 UI 테스트 (`npx vitest run -c vitest.ui.config.mts`)
```
 RUN  v4.1.12 A:/lanes/pgr37-gu4

 Test Files  2 passed (2)
      Tests  7 passed (7)
   Start at  21:11:49
   Duration  3.38s (transform 285ms, setup 0ms, import 1.11s, tests 358ms, environment 1.51s)
```

### 3) 서버 PG 통합 테스트 (`npx vitest run -c vitest.pg.config.mts`)
```
 RUN  v4.1.12 A:/lanes/pgr37-gu4

 Test Files  1 passed (1)
      Tests  5 passed (5)
   Start at  21:11:57
   Duration  3.30s (transform 605ms, setup 0ms, import 1.01s, tests 2.12s, environment 0ms)
```

### 4) 하네스 가드 검사
- `node scripts/harness/modal-portal-guard.mjs`:
  ```
  [Modal Portal] PASS: 1405 files scanned, 0 unportaled modal elements (allowed baseline: 8 in 7 files)
  ```
- `node scripts/harness/view-inline-guard.mjs`:
  ```
  PASS view-inline guard: 0 violations found
  ```
- `node scripts/harness/line-guard.mjs`:
  ```
  [Line Guard] 200줄 초과 파일 개수: 0 (기준선: 0)
  [Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
  ```

---

## 6. 결론
계약에 명시된 owns 파일 15개 범위 내에서만 작업을 완수하였으며, 태스크 생성 및 상태 토글 엔드포인트 `/api/v2/groupware/tasks/[id]/act` 실연결, 캘린더 자원 연동, KPI 및 지점 현황 집계 정상화, 관련 UI 및 PG 테스트 전수 통과 및 타입/하네스 가드 0 에러를 확인하였습니다.

---

## 7. 2회차 (Attempt 2) 재검증 요약

### 1) 2회차 조치 내용
- `tests/pg/w4_g_collaboration.test.ts:183-184`에서 `const actBody = await actRes.json(); expect(actBody.status).toBe('DONE');`로 Response 본문을 `await .json()`으로 올바르게 파싱하도록 확인 및 적용 완료.
- 기타 `(xxx as any).body` 접근 패턴 전수 검사 및 제거 확인.

### 2) 재검증 실행 결과 (원문)
- **PG 테스트 (`npx vitest run -c vitest.pg.config.mts tests/pg/w4_g_collaboration.test.ts`)**:
  ```
   RUN  v4.1.12 A:/lanes/pgr37-gu4

   Test Files  1 passed (1)
        Tests  5 passed (5)
     Start at  21:43:00
     Duration  3.78s (transform 987ms, setup 0ms, import 1.33s, tests 2.29s, environment 0ms)
  ```
- **UI 테스트 (`npx vitest run -c vitest.ui.config.mts src/app/[lang]/collaboration/__tests__/collaboration.ui.test.tsx src/components/collaboration/__tests__/dashboardCalendarAlarm.ui.test.tsx`)**:
  ```
   RUN  v4.1.12 A:/lanes/pgr37-gu4

   Test Files  2 passed (2)
        Tests  7 passed (7)
     Start at  21:43:18
     Duration  4.11s (transform 396ms, setup 0ms, import 1.38s, tests 368ms, environment 1.85s)
  ```
- **타입 검사 (`npx tsc --noEmit`)**:
  ```
  Command exited with code 0 (오류 없음).
  ```
- **하네스 가드 검사**:
  - `node scripts/harness/modal-portal-guard.mjs`: `[Modal Portal] PASS: 1405 files scanned, 0 unportaled modal elements (allowed baseline: 8 in 7 files)`
  - `node scripts/harness/view-inline-guard.mjs`: `PASS view-inline guard: 0 violations found`
  - `node scripts/harness/line-guard.mjs`: `[Line Guard] 200줄 초과 파일 개수: 0 (기준선: 0) PASS`

