---
intent: "PGR37-GU5 — 조사 보고서(ag-inv-gu/REPORT_AG-INV-GU.md)의 해당 묶음 절을 그대로 이행: 화면·서버를 v2 로 실제 연결하고 실패하는 시험부터."
risk: medium
bundle: "W4 화면 연결 — 조사 보고서가 컴포넌트 3~6개 단위로 나눈 묶음 하나."
owns:
  - "src/app/[lang]/meetings/page.tsx"
  - "src/app/[lang]/meetings/[meeting_id]/page.tsx"
  - "src/app/[lang]/meetings/[meeting_id]/MeetingRoomContent.tsx"
  - "src/hooks/useMeetingRoom.ts"
  - "src/components/collaboration/MeetingsPanel.tsx"
  - "src/app/[lang]/mobile/notifications/page.tsx"
  - "src/app/[lang]/mobile/notifications/components/MobileNotificationsContent.tsx"
  - "src/components/alarm-center/useNotificationInbox.ts"
  - "src/app/[lang]/meetings/__tests__/meetings.ui.test.tsx"
  - "src/app/[lang]/mobile/notifications/__tests__/notifications.ui.test.tsx"
  - "src/components/alarm-center/__tests__/alarmCenter.ui.test.tsx"
  - "src/components/alarm-center/__tests__/alarmReadAll.ui.test.tsx"
  - "src/components/alarm-center/useAlarmCenter.scope.test.ts"
  - "REPORT_PGR37-GU5.md"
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

### [G-U5] 회의실 관리 & 모바일 알림 센터 연결 계약 (8개 파일)
- **intent**: 회의실 등록·회의록 작성·회의 시작/확정 및 모바일 알림 센터 단건/일괄 읽음 처리를 v2 엔드포인트로 100% 안착
- **owns**:
  - `src/app/[lang]/meetings/page.tsx`
  - `src/app/[lang]/meetings/[meeting_id]/page.tsx`
  - `src/app/[lang]/meetings/[meeting_id]/MeetingRoomContent.tsx`
  - `src/hooks/useMeetingRoom.ts`
  - `src/components/collaboration/MeetingsPanel.tsx`
  - `src/app/[lang]/mobile/notifications/page.tsx`
  - `src/app/[lang]/mobile/notifications/components/MobileNotificationsContent.tsx`
  - `src/components/alarm-center/useNotificationInbox.ts`
  - `src/app/[lang]/meetings/__tests__/meetings.ui.test.tsx`
  - `src/app/[lang]/mobile/notifications/__tests__/notifications.ui.test.tsx`
  - `src/components/alarm-center/__tests__/alarmCenter.ui.test.tsx`
  - `src/components/alarm-center/__tests__/alarmReadAll.ui.test.tsx`
  - `src/components/alarm-center/useAlarmCenter.scope.test.ts`
- **실패하는 시험 후보**:
  - 이름: `should transition meeting status to IN_PROGRESS and mark notification read via v2`
  - 단언:
    - `expect(meetingRes.status).toBe(200)` (POST `/api/v2/groupware/meetings/${meetingId}/act` action: START)
    - `expect(meetingRes.body.status).toBe('IN_PROGRESS')`
    - `expect(notiRes.status).toBe(200)` (POST `/api/v2/groupware/notifications/${notiId}/read`)
    - `expect(notiRes.body.is_read).toBe(true)`
- **서버가 "없음"이라 막히는 항목**:
  - 회의실 실시간 음성/화상 스트리밍 및 AI 회의 요약 API 부재 (`MeetingRoomContent.tsx:54, 55` UnavailableFeature 유지).
- **이 화면에 있는 쓰기 버튼과 지금 멱등키 처리**:
  - 회의 등록 버튼 (`MeetingsPanel.tsx:46`): `POST /api/v2/r/meetings` (`MeetingsPanel.tsx:36`).
  - 회의록 저장 버튼 (`MeetingRoomContent.tsx:27`): `PATCH /api/v2/r/meetings/[id]` (`row_version` 낙관적 락, `useMeetingRoom.ts:43`).
  - 회의 시작 버튼 (`MeetingRoomContent.tsx:50`): `POST /api/v2/r/meetings/[id]/transition` (`SCHEDULED` -> `IN_PROGRESS`).
  - 회의 확정 버튼 (`MeetingRoomContent.tsx:51`): `POST /api/v2/r/meetings/[id]/transition` (`IN_PROGRESS` -> `FINALIZED`).
  - 알림 단건 읽음 (`MobileNotificationsContent.tsx:26`): `PATCH /api/v2/r/notification-inboxes/[id]` (`useNotificationInbox.ts:26`) 또는 `POST /api/v2/groupware/notifications/[id]/read`.
  - 알림 모두 읽음 (`MobileNotificationsContent.tsx:20`): `inbox.readAll()` -> `Promise.allSettled(PATCH)` (`useNotificationInbox.ts:41`).
- **이 화면이 쓰는 기존 시험 파일 목록**:
  - `src/app/[lang]/meetings/__tests__/meetings.ui.test.tsx`
  - `src/app/[lang]/mobile/notifications/__tests__/notifications.ui.test.tsx`
  - `src/components/alarm-center/__tests__/alarmCenter.ui.test.tsx`
  - `src/components/alarm-center/__tests__/alarmReadAll.ui.test.tsx`
  - `src/components/alarm-center/useAlarmCenter.scope.test.ts`


## 금지
- 기능·분기·라우트 삭제, 항상 503, 단언 삭제·완화, 시험 제한 시간 늘리기, 요청과 무관하게 성공을 주는 가짜 fetch.
- owns 밖 파일 수정, 커밋, 공용 클라이언트 src/lib/v2/client.ts 수정.
- 새 파일 200줄 초과(line-guard) — 시험은 새 파일로 나눈다.
- 화면 시험을 수집 경로 밖(tests/ui, tests/finance 등)에 두는 것. vitest.ui.config.mts:10-16 이 모으는 곳은 src/components/**/__tests__/*.ui.test.tsx·src/app/**/__tests__/*.ui.test.tsx 다. 전체 UI 실행 원문에 새 시험 파일 이름이 찍혀야 한다.
- tests/e2e 의 page.route 가 메서드·x-company-id 를 보지 않고 성공을 주는 것, route 처리기 안 expect.
- 시험 안에서 ALTER TABLE·CREATE·DROP 로 표 구조를 바꿔 통과시키는 것, 등록부·전수 시험에서 검사 대상을 필터로 빼는 것, v2 요청이 실패하면 옛 경로(/api/... v1·Firestore)로 조용히 넘어가는 대체 동작.
- v2 로 바꾼 쓰기 요청의 멱등키를 클릭마다 새로 만드는 것(같은 작업의 재시도는 같은 Idempotency-Key — v2Fetch 에 headers 로 넘긴다). useEffect·useCallback 의존성에 번역 함수 t 나 appUser 객체를 통째로 넣는 것(값으로 좁힌다).
- 아래 옛 데이터 출처 줄(조사 보고서 대조표)을 그대로 남긴 채 통과시키는 것. 각 줄은 v2 엔드포인트 호출로 바뀌어야 한다:
  | `[lang]/collaboration` | `src/components/collaboration/MeetingsPanel.tsx` | v2 훅 호출 · `useV2List('meetings')` (`src/components/collaboration/MeetingsPanel.tsx:25`), `useV2Mutation` (`:26`), `useV2Realtime` (`:27`) | 회의: `/api/v2/r/meetings` | 회의 등록: `POST /api/v2/r/meetings` (`:36`) | **완료 (v2 단독)** |
  | `[lang]/meetings/[meeting_id]` | `src/app/[lang]/meetings/[meeting_id]/MeetingRoomContent.tsx` | 훅 호출 · `useMeetingRoom(meetingId)` (`src/app/[lang]/meetings/[meeting_id]/MeetingRoomContent.tsx:41`) | 회의: `/api/v2/r/meetings/[id]`<br>전용: `POST /api/v2/groupware/meetings/[id]/act` | ① 회의록 저장: `saveMinutes` (`:49`)<br>② 회의 시작: `startMeeting` (`:50`)<br>③ 회의 확정: `endMeeting` (`:51`) | **완료 (v2 단독)** |
  | `[lang]/meetings/[meeting_id]` | `src/hooks/useMeetingRoom.ts` | v2 훅 호출 · `useV2Item('meetings')` (`src/hooks/useMeetingRoom.ts:22`), `useV2Mutation` (`:23`), `useV2Realtime` (`:24`), `useMeetingMessages` (`:28`), `useMeetingAiSummary` (`:29`) | 회의: `/api/v2/r/meetings/[id]`<br>전용: `POST /api/v2/groupware/meetings/[id]/act` | ① 회의록 수정: `PATCH /api/v2/r/meetings/[id]` (`:43`)<br>② 상태 전이: `POST /api/v2/r/meetings/[id]/transition` (`:33`) | **완료 (v2 단독)** |
  | `[lang]/mobile/notifications` | `src/app/[lang]/mobile/notifications/components/MobileNotificationsContent.tsx` | 훅 호출 · `useNotificationInbox` (`src/app/[lang]/mobile/notifications/components/MobileNotificationsContent.tsx:14`) | 범용: `/api/v2/r/notification-inboxes` | 단건 읽음 처리, 일괄 모두 읽음 | 완료(v2 연결) |
  | `[lang]/mobile/notifications` | `src/components/alarm-center/useNotificationInbox.ts` | v2 훅 호출 · `useV2List('notification-inboxes')` (`src/components/alarm-center/useNotificationInbox.ts:15`), `useV2Mutation` (`:17`), `useV2Realtime` (`:18`) | 알림: `/api/v2/r/notification-inboxes`<br>전용 읽음: `POST /api/v2/groupware/notifications/[id]/read` | ① 단건 읽음: `PATCH /api/v2/r/notification-inboxes/[id]` (`:26`)<br>② 일괄 읽음: `Promise.allSettled(PATCH)` (`:41`)<br>③ 알림 취소: `POST /api/v2/r/notification-inboxes/[id]/cancel` (`:54`) | **완료 (v2 단독)** |
