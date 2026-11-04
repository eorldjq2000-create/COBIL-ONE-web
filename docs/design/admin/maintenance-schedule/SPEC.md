# F9 공지·점검 예약 — SPEC
## 1. 데이터
`system_config/maintenance` 기존 필드 유지 + `schedules:[{id, starts_at, ends_at, message, notice_hours_before(기본 24), status:'SCHEDULED'|'ACTIVE'|'DONE'|'CANCELLED'}]`.
## 2. 동작
관리자 크론(매분 — 관리자 앱 `vercel.json`, 플랜 한도가 매분 불가면 고객앱 `minutely-dispatcher` 에 하위 작업으로): 시작 시각 도달 → 기존 점검 켜기와 같은 쓰기, 종료 → 끄기. 고객앱: 기존 점검 확인 로직 그대로 + `notice_hours_before` 안이면 상단 배너("○월 ○일 ○시~○시 점검").
## 3. 화면
관리자 대시보드 점검 카드에 "예약" 탭: 목록·추가·취소, "고객 화면 미리보기"(배너·점검 화면 iframe 미리보기 경로 `/ko/maintenance-preview?msg=` — 관리자만).
## 4. 시험
시각 경계(KST), 겹치는 예약 거부, 취소, 크론 멱등(두 번 돌아도 같은 상태).

## 공통
- 경로는 MERGE-ADMIN 이후 `apps/admin/src/...`. 인증 `verifyAdmin` + MFA 세션. 쓰기 API 는 zod·`AdminLogs` 감사(비밀 마지막 4자리)·레이트리밋·공통 오류 응답.
- 관리자 앱 i18n 없음. 고객앱에 화면이 생기면 `t()` + ko.json 만(D3). 파일 ≤199줄.
