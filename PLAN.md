---
intent: PGR10-K5a — 화면 연결 2차 보정(대시보드 달력·알림 벨). 1차에서 훅만 v2 로 바꾸고 owns 밖 호출부를 안 맞춰, 대시보드 달력은 저장이 항상 거부되고 내 일정·지점 탭이 항상 비며, 알림 벨은 v2 알림 id 로 옛 /api 를 호출하고 정렬이 깨졌다. 두 호출부를 v2 에 맞춘다.
risk: medium
owns:
  - src/hooks/useCompanyEvents.ts
  - src/components/DashboardCalendar.tsx
  - "src/components/alarm-center/**"
  - src/components/AlarmCenter.tsx
  - "src/components/collaboration/__tests__/**"
  - "src/app/[lang]/collaboration/__tests__/**"
  - REPORT_PGR10-K5a.md
owns_source: 클로드 확인(11-08 11:45, rebuild/pgr10-k5a f066aa5f) — 검수 서브에이전트 보고 후 직접 읽음. useCompanyEvents.ts:47-50 saveEvent 가 description·color·branchId 중 하나라도 있으면 "준비 중" 토스트 후 false, 40-43행 allEvents 는 description '' 고정·color 'purple' 고정·created_by=organizer_id(uuid)·uid·branch_id 없음. DashboardCalendar.tsx:77-84 가 saveEvent 에 color(newEventColor 기본 blue)를 항상 넣고, 107-110행 "지점" 탭은 e.branch_id, "내 일정" 탭은 e.uid===appUser.uid 또는 e.created_by===user_name 으로 거른다. useCompanyEvents 를 쓰는 다른 곳: collaboration/CompanyCalendar·company-calendar/CalendarEventModal·CalendarGrid·useCollabKpis(owns 안 아님, 이번에 건드리지 않는다 — 반환 모양 유지). alarm-center/useAlarmCenter.ts:15 created_at 에 occurred_at(ISO 문자열), 18행 dlqAlarms 를 빈 배열 고정. AlarmCenter.tsx:16 useApiClient, 44·61·75행 apiFetch("/api/inventory/alarms") 로 읽음·전체삭제, 99-101행 created_at?.toMillis?.() 정렬. AlarmCenter 를 쓰는 곳: sidebar/SidebarUserProfile.tsx(건드리지 않는다). 알림 자원은 groupware_service_doc_noti.ts:129-136 notification-inboxes(table notification_inbox, read_at 열) — 읽음 처리 쓰기 경로(수정 또는 action)는 그 자원 정의와 src/app/api/v2 라우트에서 확인.
verify: npx tsc --noEmit -p . && npx vitest run -c vitest.ui.config.mts && node scripts/harness/line-guard.mjs && npx eslint src/hooks/useCompanyEvents.ts src/components/DashboardCalendar.tsx src/components/alarm-center src/components/AlarmCenter.tsx --ext .ts,.tsx --max-warnings=0 && ! grep -nE "/api/inventory/alarms|useApiClient|toMillis|created_at: any" src/components/AlarmCenter.tsx src/components/alarm-center/AlarmItemList.tsx src/components/alarm-center/useAlarmCenter.ts && ! grep -rnE "0{8}-0{4}-0{4}|\|\| *1\b|catch\(\(\) *=> *null" src/hooks/useCompanyEvents.ts src/components/DashboardCalendar.tsx src/components/alarm-center src/components/AlarmCenter.tsx --include=*.ts --include=*.tsx --exclude-dir=__tests__
attempt: 2
prior_failure:
  - 훅의 반환 이름만 유지하고 동작(저장 거부·빈 dlq·문자열 created_at)을 바꿔 owns 밖 대시보드 달력과 알림 벨을 깨뜨렸고, REPORT 에 grep 결과를 owns 가 아닌 src 전체로 돌린 값으로 적었다
open:
  - none
---

**먼저 A:/lanes/_K_RULES.md 를 끝의 "금지 목록"까지 읽어라.** REPORT_PGR10-K5a.md 는 덮어쓰지 말고 끝에 "## 2차 보정" 절을 덧붙여라. 포그라운드로만, 하위 에이전트 금지, 커밋·push 금지, BOM 없이. owns 밖 수정 금지. 이미 커밋된 1차 작업은 아래 항목 외 다시 쓰지 마라.

## 할 일 (실패하는 시험 먼저)
0. 새 시험 src/components/collaboration/__tests__/dashboardCalendarAlarm.ui.test.tsx 를 먼저 쓴다(지금 코드로 실패해야 한다): (a) DashboardCalendar 에서 일정 제목·날짜 입력 후 저장 → calendar-events POST 가 한 번 나가고 본문에 제목·starts_at 이 있다(색상 기본값 때문에 거부되지 않는다). (b) organizer_id 가 현재 사용자 member id 인 일정은 "내 일정" 탭에 보인다. (c) AlarmCenter 에서 알림 하나 클릭 → v2 notification-inboxes 읽음 처리 요청이 나가고 옛 /api 요청은 0건. (d) occurred_at 이 서로 다른 알림 2건이 최신순으로 정렬된다.
1. useCompanyEvents.ts: color 는 저장하지 않는 표시값이다 — 들어오면 무시하고 저장은 진행한다(거부 금지). description·branchId 는 자원에 열이 없으면 지금처럼 거부하되, DashboardCalendar 는 이 둘을 보내지 않으므로 영향 없다(자원에 description 열이 있으면 저장). allEvents 의 created_by 는 organizer_id 그대로 두되 반환에 organizer_id 필드를 추가한다. 반환 키·기존 필드 이름 유지(CompanyCalendar 등 owns 밖 호출부 보호).
2. DashboardCalendar.tsx: "내 일정" 필터를 organizer_id === 현재 사용자 member id(앱의 v2 scope 훅에서 얻는 방식은 1차 K5a 코드에서 이미 쓰는 것을 재사용)로. "지점" 탭은 일정 자원에 지점 열이 없으면 탭 내용에 "준비 중"(빈 목록을 성공처럼 보이지 마라). 저장·삭제 호출 모양은 훅에 맞춘다. 레이아웃·문구 재작성 금지.
3. AlarmCenter.tsx: useApiClient·옛 /api/inventory/alarms 호출을 지우고, 읽음·전체 읽음은 useAlarmCenter(또는 alarm-center 폴더의 기존 v2 훅 useNotificationInbox)가 내보내는 v2 함수로. 자원에 삭제가 없으면 "전체 삭제"는 "전체 읽음"으로 바꾸거나 "준비 중". 정렬은 ISO 문자열 비교(또는 Date.parse)로. DLQ 알림은 자원이 없으면 목록에 "준비 중" 한 줄 표시(조용히 사라지지 않게).
4. AlarmItemList.tsx 의 created_at:any 를 string 으로.
5. REPORT 2차 절: 1차 REPORT 6절 grep 이 src 전체를 돈 값이었음을 정정하고 owns 경로만으로 다시 돌린 원문, 1차의 "Only owns 준수/완료" 과장 정정, 쓰기 중 시험이 없는 목록(calendar-events 수정·취소, meetings 시작·확정, helpdesk-tickets 생성·전이, doc-documents 쓰기, rental 쓰기, board-posts 생성·보관)을 "미시험"으로 명시. 바꾼 파일:줄, 시험 이름, verify 각 명령 exit code·통과 수 원문.
