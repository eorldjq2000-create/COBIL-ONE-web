---
intent: "PGR50-SATT — 본인 출퇴근(POST /api/v2/hr/me/attendance)에 상태 검사가 없어 출근을 두 번 누르면 CLOCK_IN 이 두 줄, 출근 없이 퇴근도 기록된다. 서버에서 409 로 막고, 위젯은 409 뒤 오늘 기록을 다시 읽어 버튼 상태를 맞춘다."
risk: medium
owns:
  - src/server/hr/w4/selfAttendance.ts
  - src/components/mobile/MobileAttendanceWidget.tsx
  - tests/pg/pgr50_self_attendance_state.test.ts
  - src/app/[lang]/mobile/dashboard/__tests__/mobileDashboard_punch409.ui.test.tsx
  - REPORT_PGR50_SATT.md
owns_source: "기존 파일 수정은 selfAttendance.ts 의 recordSelfAttendance 1개 함수와 위젯 handlePunch 의 catch 1곳. 나머지 3개는 이 계약이 만드는 새 파일."
tests_checked: "recordSelfAttendance 를 부르는 곳은 src/app/api/v2/hr/me/attendance/route.ts 하나. 이 라우트를 부르는 시험은 tests/pg/w4_d_u8_mobile_dashboard.test.ts(매 시험 앞에서 attendance_event 를 지우므로 새 409 와 충돌 없음). 위젯을 렌더하는 시험은 src/app/[lang]/mobile/dashboard/__tests__/mobileDashboard.ui.test.tsx. 둘 다 verify 에 있다."
verify: npx tsc --noEmit -p . && npx vitest run -c vitest.pg.config.mts tests/pg/pgr50_self_attendance_state.test.ts tests/pg/w4_d_u8_mobile_dashboard.test.ts && npx vitest run -c vitest.ui.config.mts "src/app/[lang]/mobile/dashboard/__tests__" && node scripts/harness/line-guard.mjs && node scripts/harness/modal-portal-guard.mjs && node scripts/harness/view-inline-guard.mjs && npm run lint
attempt: 1
open:
  - none
---

# PGR50-SATT 본인 출퇴근 상태 검사

## 확정 사실 (조사 끝 — 다시 조사하지 말 것)
- `src/server/hr/w4/selfAttendance.ts:29-47` `recordSelfAttendance(ctx)`: `findSelfEmployeeId`(12-27, 없으면 404 EMPLOYEE_NOT_FOUND) 다음 바로 `INSERT INTO app.attendance_event (... occurred_at = clock_timestamp(), source 'MOBILE', idempotency_key)`. 직전 상태를 보지 않는다.
- 같은 파일 49-63 `listSelfAttendanceToday` 가 KST 하루 창 식을 쓴다: `occurred_at >= (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Seoul')::date AT TIME ZONE 'Asia/Seoul'`.
- 멱등 재요청(같은 Idempotency-Key)은 defineRoute(src/server/http/defineRoute.ts:145-160)가 handler 전에 저장된 응답을 돌려주므로 이번 검사와 무관하다(w4_d_u8 의 멱등 시험은 그대로 통과해야 한다).
- `app.attendance_assert_open`(0015_attendance.sql:50)은 승인 권한을 요구해 직원 본인 경로에 못 쓴다 — 쓰지 마라.
- 같은 저장소의 잠금 관례: `SELECT pg_advisory_xact_lock(hashtextextended($1,0))` (src/server/engines/approval/act.ts:23).
- 오류 형식: `throw new HttpError(409, '<코드>', '<한글 메시지>')` (`@/server/http/errors`, 이 파일이 이미 import).
- 위젯 `src/components/mobile/MobileAttendanceWidget.tsx` handlePunch(80-108): POST(89) 성공 시 `fetchTodayAttendance()`, catch(104-105)는 토스트만 띄우고 상태를 다시 읽지 않는다 → 다른 기기에서 이미 출근했으면 버튼이 계속 '출근'으로 남는다.

## 상태 규칙 (확정 — 바꾸지 말 것)
- 출근(CLOCK_IN): 이 직원의 취소되지 않은 마지막 이벤트가 **오늘(KST) CLOCK_IN** 이면 409 `ALREADY_CLOCKED_IN`, 메시지 `이미 출근 처리되었습니다`. 어제 출근하고 퇴근을 안 찍은 경우는 막지 않는다(오늘 출근 허용).
- 퇴근(CLOCK_OUT): 이 직원의 취소되지 않은 마지막 이벤트가 **최근 24시간 안의 CLOCK_IN** 이 아니면(이벤트 없음·마지막이 CLOCK_OUT·24시간 넘은 CLOCK_IN) 409 `NOT_CLOCKED_IN`, 메시지 `출근 기록이 없어 퇴근할 수 없습니다`. 야간 근무(어제 22시 출근 → 오늘 06시 퇴근)는 허용된다.
- 마지막 이벤트 조회: `SELECT event_type, occurred_at, (occurred_at >= <KST 오늘 0시 식>) AS is_today, (occurred_at >= clock_timestamp() - interval '24 hours') AS within_24h FROM app.attendance_event WHERE company_id = $1 AND employee_id = $2 AND cancelled_at IS NULL ORDER BY occurred_at DESC, id DESC LIMIT 1`.
- 조회 앞에 직원별 잠금: `SELECT pg_advisory_xact_lock(hashtextextended($1,0))`, 인자 `'self_attendance:' + employeeId` (동시에 두 번 눌러도 한 줄만 들어가게).

## §0 실패하는 시험 먼저 (할 일 1번) — `tests/pg/pgr50_self_attendance_state.test.ts` (새 파일, 200줄 이하)
- 준비는 `tests/pg/w4_d_u8_mobile_dashboard.test.ts:1-29` 를 그대로 복사한다(createAttendanceEnv, 본인 직원 INSERT, hrRequest, POST import). 각 시험 처음에 `DELETE FROM app.attendance_event WHERE company_id = $1`.
- 시험 이름과 단언(매 요청은 새 Idempotency-Key):
  1. `출근 뒤 다시 출근하면 409 ALREADY_CLOCKED_IN 이고 이벤트는 1줄`: 첫 POST 201, 둘째 POST 409, 응답 본문 code === 'ALREADY_CLOCKED_IN', 그 직원 CLOCK_IN 행 수 = 1.
  2. `출근 없이 퇴근하면 409 NOT_CLOCKED_IN 이고 이벤트 0줄`.
  3. `출근 → 퇴근 → 다시 출근은 모두 201`: 세 요청 201, 행 수 3.
  4. `퇴근 뒤 다시 퇴근하면 409 NOT_CLOCKED_IN`.
  5. `어제 출근만 있고 퇴근이 없어도 오늘 출근은 201`: 관리자 연결로 `occurred_at = clock_timestamp() - interval '30 hours'` CLOCK_IN 을 넣고 POST CLOCK_IN → 201.
  6. `24시간 안의 출근(어제 밤)이면 퇴근 201`: `clock_timestamp() - interval '8 hours'` CLOCK_IN 을 넣고 POST CLOCK_OUT → 201.
  7. `24시간 넘은 출근뿐이면 퇴근 409 NOT_CLOCKED_IN`: `- interval '30 hours'` CLOCK_IN 만 넣고 POST CLOCK_OUT → 409.
  8. `취소된 출근은 상태로 치지 않는다`: 오늘 CLOCK_IN 을 넣고 관리자 연결로 cancelled_at = now() → POST CLOCK_IN 201.
  9. `동시에 두 번 출근해도 한 줄만 들어간다`: 다른 키 두 요청을 `Promise.all` 로 보내 상태코드 정렬 결과 [201, 409], 행 수 1.
- 이 파일을 먼저 만들어 1·2·4·7·9 가 실패하는 것을 확인한 뒤 §1 을 한다.

## §1 `src/server/hr/w4/selfAttendance.ts` — recordSelfAttendance 만 고친다
- `findSelfEmployeeId` 다음, INSERT 앞에: 잠금 → 마지막 이벤트 조회 → 위 상태 규칙대로 HttpError(409) → 통과하면 기존 INSERT 그대로.
- 판정은 같은 파일 안 내보내지 않는 작은 함수(예: `assertSelfPunchAllowed(client, companyId, employeeId, eventType)`)로 둔다. 파일 200줄 이하 유지.
- `listSelfAttendanceToday`, `findSelfEmployeeId`, 스키마는 바꾸지 않는다.

## §2 `src/components/mobile/MobileAttendanceWidget.tsx` — catch 1곳
- 104-105 catch 안, 토스트 다음에 `void fetchTodayAttendance();` 한 줄 추가(409 뒤 서버 상태로 버튼을 맞춘다). 성공 경로는 바꾸지 않는다.

## §3 화면 시험 — `src/app/[lang]/mobile/dashboard/__tests__/mobileDashboard_punch409.ui.test.tsx` (새 파일)
- `mobileDashboard.ui.test.tsx` 의 vi.mock 설정과 fetch 목(31줄 toast 목, 73·88줄 POST/GET 분기)을 복사한다. POST 가 409 와 본문 `{ code: 'ALREADY_CLOCKED_IN', message: '이미 출근 처리되었습니다' }` 를 돌려주게 하고, GET 은 처음엔 이벤트 없음, POST 뒤에는 오늘 CLOCK_IN 1건을 돌려주게 한다.
- 시험 `출근 409 뒤 오늘 기록을 다시 읽어 버튼이 퇴근으로 바뀐다`: 출근 버튼 클릭 → toast.error 1회 호출 → GET attendance 호출 수가 클릭 전보다 1 늘어남 → 화면에 퇴근 버튼 문구가 보인다(문구는 위젯이 쓰는 실제 문구를 그대로 쓴다).

## §4 완료 보고 — `REPORT_PGR50_SATT.md`
- 바꾼 파일:줄, 시험 처음 실패 → 통과 기록, verify 출력 마지막 20줄.

## §5 금지 (이름으로)
- 상태 규칙을 바꾸거나 409 대신 200 으로 기존 행 돌려주기 금지.
- `attendance_assert_open` 사용 금지. 마이그레이션 추가 금지. route.ts 수정 금지.
- w4_d_u8_mobile_dashboard.test.ts·mobileDashboard.ui.test.tsx 수정 금지. 단언 완화·skip·only 금지.
- 잠금을 빼거나 회사 전체 잠금(`company_id` 만으로 잠금)으로 바꾸기 금지.
- 새 eslint 경고 추가 금지(경고 래칫 220). 커밋·push 금지.
- 손대지 말 줄: src/server/hr/w4/selfAttendance.ts:49 이하 listSelfAttendanceToday 전체, src/components/mobile/MobileAttendanceWidget.tsx:89 POST 호출부.
