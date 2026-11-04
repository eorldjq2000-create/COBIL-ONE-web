# 헬프데스크(사내 티켓) — SPEC
## 데이터·동작
`InternalTickets/{id}` `{category, priority, requester, assignee, sla_due, status, comments[]}`; SLA 계산(KST 근무시간 — 설정), 알림.
## API
`/api/<모듈>/*` CRUD + 상태 전이(허용 전이 표 순수 함수).
## 시험
상태 전이, 기한 계산(KST), 지점 격리, 회계 연동 금액(해당 시).
## 공통
상태 변경 `/api/*` + firebase-admin 트랜잭션·zod·`verifyUser`·모듈 게이트·권한·지점 스코프·감사로그·KST, 화면 `t()`(ko.json 만), 파일 ≤199줄, 금액 `원`.
