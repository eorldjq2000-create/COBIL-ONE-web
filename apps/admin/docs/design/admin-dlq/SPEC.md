# SPEC — 관리자 실패 대기열(DLQ)

## 0. 근거 (09-30 코드 조사)
- 인증: `src/lib/auth/verifyAdmin.ts` — verifyAdmin(req)(Bearer 필수, Admins 문서·MFA), createErrorResponse(msg, status), logAuditEvent(action, session, details).
- 관리자 API 표준 모양: `src/app/api/admin/feature-flags/route.ts`(엄격 본문 검증, catch 에서 AUTH_FORBIDDEN→403·AUTH→401·그 외 500).
- 목록 화면·훅 참조: `src/app/support/page.tsx`, `src/hooks/useSupportInbox.ts`(auth.currentUser.getIdToken → Bearer).
- 메뉴: `src/components/Sidebar.tsx` 149행 `/support` NavItem 옆, 아이콘 import 7행.
- 규칙: 최상위 System_DLQ read 는 관리자 허용·write false(API 는 admin SDK). 인덱스 `(resolved ASC, created_at DESC)` 이미 있음 → 새 인덱스·규칙 변경 없음.
- 문서 필드(MY-DB 쓰는 곳 3): 공통 `error_reason`·`resolved`·`company_code`(null 가능)·`created_at`(Timestamp). 일부 `original_collection`·`user_uid`·`payload_data`, 릴레이는 `original_action.event_type`.
- 관리자 앱은 i18n 없음(한국어 하드코딩) — 워크스페이스 공통 "i18n 자동 적용" 규칙과 다르지만 이 앱 관례를 따른다.

## 1. API
### GET `/api/admin/dlq`
- verifyAdmin. `System_DLQ` where resolved==false orderBy created_at desc limit 100.
- 응답 `{ items: [{ id, company_code, source, error_reason, created_at(ms 숫자) }], truncated: size===100 }`. payload_data 는 보내지 않는다(개인정보·용량).
- source = original_collection ?? original_action?.event_type ?? '-'.

### POST `/api/admin/dlq/resolve`
- verifyAdmin. 본문 정확히 `{ dlqItemId }`, `/^[A-Za-z0-9_-]{1,128}$/`. 그 외 400(쓰기 0).
- 트랜잭션: 문서 없으면 404, 이미 resolved 면 200 `{ok:true, duplicate:true}`(쓰기 0), 아니면 update `{resolved:true, resolved_at: serverTimestamp, resolved_by: session.uid}` 만.
- 성공 시 `logAuditEvent('RESOLVE_DLQ', session, { targetId: 'System_DLQ/'+id, company_code })`.

## 2. 화면 `/dlq`
- `src/app/dlq/page.tsx` + `src/hooks/useAdminDlq.ts`(Bearer 토큰, useSupportInbox 방식). 표 1개, 행마다 "해결 표시" 버튼(처리 중 disabled, 성공 시 목록에서 제거 + toast). truncated 면 "100건만 표시" 안내. 시각은 KST.
- 사이드바 `/support` 다음 줄에 `/dlq` "실패 대기열".

## 3. 테스트
- GET: 무인증 401·조회 0 / 정상 → items 모양·payload_data 미포함·truncated.
- POST: 무인증 401·쓰기 0 / 잘못된 본문(추가 키·"a/b"·129자) 400·쓰기 0 / 없는 문서 404 / 이미 해결 duplicate·쓰기 0 / 정상 update 1회(키 3개만)·감사로그 1회.
