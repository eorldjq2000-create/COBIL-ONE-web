---
intent: PGR10-K5a — 화면 연결 2차(협업·공지·회의·알림). 데이터 처리가 있는 공용 컴포넌트·훅을 owns 로 잡아 화면 collaboration/**, meetings/[meeting_id], board/notice, mobile/notifications 와 벨 알림의 Firestore·옛 /api 호출을 v2 로 옮긴다. 자원 보강 R3(게시판 고정·헬프데스크 댓글·임대·회의 쓰기·시스템 공지)이 통합에 들어가 막힘이 풀렸다.
risk: high
owns:
  - "src/app/[lang]/collaboration/**"
  - "src/app/[lang]/meetings/**"
  - "src/app/[lang]/board/notice/**"
  - "src/app/[lang]/mobile/notifications/**"
  - "src/components/collaboration/**"
  - "src/components/helpdesk/**"
  - "src/components/projects/**"
  - "src/components/docs/**"
  - "src/components/rental/**"
  - "src/components/alarm-center/**"
  - "src/hooks/meetingRoom/**"
  - src/hooks/useMeetingRoom.ts
  - src/hooks/useCollaborationTasks.ts
  - src/hooks/useCollaborationActivity.ts
  - src/hooks/useCompanyEvents.ts
  - src/hooks/useCompanyMeetings.ts
  - src/hooks/useRealtimePresence.ts
  - vitest.ui.config.mts (include 두 줄만, 이미 있으면 그대로)
  - REPORT_PGR10-K5a.md
owns_source: 클로드 확인(11-08 07:35, rebuild/pgr2-int e998f87c) — 서브에이전트 조사로 데이터 호출 위치 확인. HelpdeskMain.tsx:49, projects/useProjects.ts:28, docs/useDocLibrary.ts:24·DocEditModal:34·DocLinkModal:38·DocNewFolderModal:45·DocUploadModal:56, collaboration/rental/RentalClientPage.tsx:26, collaboration/assets 카드들(collaboration 프록시 경로), useCollaborationTasks.ts:8, useCollaborationActivity.ts:4, useCompanyEvents.ts:4, useCompanyMeetings.ts:4, useRealtimePresence.ts:4, useMeetingRoom.ts:4, meetingRoom/useMeetingMessages.ts:2·useMeetingAiSummary.ts:2, board/notice useNotices.ts:2·NoticeModal.tsx:4, alarm-center/useAlarmCenter.ts:2-3·71(onSnapshot). 대응 자원: groupware_service_board.ts(boards:79, board-posts:89, calendar-events:112, meetings:147, message-threads, messages, collaboration-tasks:189), groupware_service_helpdesk.ts(helpdesk-tickets·comments·assignments·faqs), groupware_service_rental.ts(rental-contracts:62 외), groupware_service_doc_noti.ts(doc-folders, doc-documents, notification-inboxes, system-notices), master2_project.ts(projects, project-tasks). 실시간 구독 키는 자원 이름이 아니라 resource_type(snake) — 알림은 notification_inbox(groupware_service_doc_noti.ts:129-131). 1차 pgr6-ui5 의 mobile/notifications 가 notification-inboxes 로 잘못 구독했던 사고가 있다.
verify: npx tsc --noEmit -p . && npx vitest run -c vitest.ui.config.mts && node scripts/harness/line-guard.mjs && npx eslint "src/app/[lang]/collaboration" "src/app/[lang]/meetings" "src/app/[lang]/board/notice" "src/app/[lang]/mobile/notifications" src/components/collaboration src/components/helpdesk src/components/projects src/components/docs src/components/rental src/components/alarm-center src/hooks/meetingRoom --ext .ts,.tsx --max-warnings=0 && ! grep -rnE "0{8}-0{4}-0{4}|\|\| *1\b|catch\(\(\) *=> *null|Number\([^)]*_krw|useV2Realtime\([^)]*'[a-z]+-[a-z-]+'" "src/app/[lang]/collaboration" "src/app/[lang]/meetings" "src/app/[lang]/board/notice" "src/app/[lang]/mobile/notifications" src/components/collaboration src/components/helpdesk src/components/projects src/components/docs src/components/rental src/components/alarm-center src/hooks/meetingRoom --include=*.ts --include=*.tsx --exclude-dir=__tests__
attempt: 1
open:
  - none
---

**먼저 A:/lanes/_K_RULES.md 를 끝의 "금지 목록"까지 읽고 그 규칙·할 일 0~3·REPORT 형식을 그대로 따른다.** REPORT 파일 이름은 REPORT_PGR10-K5a.md. 포그라운드로만, 하위 에이전트 금지, 커밋·push 금지, BOM 없이.

대상 화면: collaboration(첫 화면·assets·documents·helpdesk·projects·rental), meetings/[meeting_id], board/notice, mobile/notifications, 벨 알림(alarm-center).
- 실시간 구독(useV2Realtime) 키는 resource_type(snake, 예 notification_inbox·board_post) — kebab 자원 이름을 넣으면 verify grep 이 막는다. 알림 실시간 키 시험 1개(구독 함수가 notification_inbox 로 불림).
- 회의 채팅 스트리밍·AI 요약·접속자 표시(presence)는 v2 자원에 대응이 없으면 "준비 중" + 자원 보강 필요 표. 회의는 FINALIZED 후 수정 불가(서버가 거부) — 화면에서 버튼 비활성.
- 게시판 PUBLISHED 글은 고정·전체공지만 바꿀 수 있다(서버 규칙) — 제목·본문 수정 버튼은 DRAFT 에서만.
- 헬프데스크 CLOSED 티켓은 댓글 입력 비활성.
- verify 마지막 grep 은 owns 경로 운영 코드 전체를 본다. 기존 줄이 걸려도 owns 안이면 고쳐라. 문자열을 쪼개 피하지 마라.
