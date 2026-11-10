---
intent: "PGR40-DU8F — PGR37-DU8 보정(GPS 제외). 모바일 출퇴근이 근태 집계 엔진을 출근 API 로 잘못 부르는 것을 본인 출퇴근 전용 v2 경로로 바꾸고, 출퇴근 시각·생산 라인 이름·미수금 0 같은 하드코딩 표시를 없앤다."
risk: medium
bundle: "PGR37-DU8 불합격 보정 단독 계약 — 새 서버 경로 2개와 화면 4파일이라 묶을 대상 없음."
owns:
  - "src/app/api/v2/hr/me/attendance/route*"
  - "src/server/hr/w4/selfAttendance.ts"
  - "src/hooks/useClockInGps.ts"
  - "src/components/mobile/MobileAttendanceWidget.tsx"
  - "src/components/mobile/modals/MobileClockInModal.tsx"
  - "src/app/[lang]/mobile/dashboard/components/MobileDashboardContent.tsx"
  - "src/app/[lang]/mobile/dashboard/__tests__/mobileDashboard.ui.test.tsx"
  - "tests/pg/w4_d_u8_mobile_dashboard.test.ts"
  - "REPORT_PGR40-DU8F.md"
owns_source: "클로드 확인(11-10 23:10). 레인은 rebuild/pgr37-du8 의 56b8d6fd 에서 시작. 잘못된 호출은 src/hooks/useClockInGps.ts:61 과 src/components/mobile/MobileAttendanceWidget.tsx:78 의 POST /api/v2/engines/attendance/run. 하드코딩은 MobileAttendanceWidget.tsx:50-51 의 09:00 과 18:00, MobileDashboardContent.tsx:62 의 미수금 0 과 :66 의 스마트 생산 라인. 선례: 경로 src/app/api/v2/hr/shifts/route.ts:1-7(hrRoute 와 defineRoute, action 과 resourceType 없음 = 활성 멤버면 통과), 서버 처리 src/server/hr/w4/shifts.ts:6-8(ctx 의 client 와 companyId 와 memberId), 본인 직원 조회 쿼리 src/server/auth/readCompanyProfile.ts:29-31. 표 app.attendance_event 는 0001_init.sql:1965-1975(event_type 5종, idempotency_key not null, unique company_id 와 idempotency_key). 멱등은 defineRoute 자동(Idempotency-Key 필수). 이 화면 시험은 git grep 결과 mobileDashboard.ui.test.tsx 하나뿐."
verify: "npx tsc --noEmit && npx vitest run && npx vitest run -c vitest.ui.config.mts && npx vitest run -c vitest.pg.config.mts tests/pg/w4_d_u8_mobile_dashboard.test.ts && node scripts/harness/modal-portal-guard.mjs && node scripts/harness/view-inline-guard.mjs && node scripts/harness/line-guard.mjs"
attempt: 2
prior_failure:
  - "출근 버튼이 근태 집계 엔진 run 경로를 불렀고 그 strict 스키마에 없는 override_reason 을 보내 실서버에서 400 이 났다. 시험 목이 스키마를 검증하지 않아 통과했다."
  - "출퇴근 시각을 09:00 과 18:00 으로, 생산 라인 이름을 고정 문자열로, 미수금을 0 으로 박아 실제 데이터처럼 보이게 했다."
open:
  - "GPS 반경 검사 방식은 사장님 보류(법 검토 후 결정). 이 계약은 GPS 관련 코드(지점 목록 조회, 거리 계산, 위치 권한 요청)를 손대지 않는다."
---

# PGR40-DU8F — 본인 출퇴근 v2 경로 + 하드코딩 제거

## 할 일 1 — 실패하는 PG 시험 먼저
`tests/pg/w4_d_u8_mobile_dashboard.test.ts` 의 :25 it 블록(engines/attendance/run 호출)을 아래 새 it 블록 4개로 **교체**한다(옛 경로를 시험하는 블록은 옛 동작이 틀린 것이므로 교체가 맞다. :51 analytics 블록은 그대로 둔다). 시드는 tests/pg/fixtures/w4_h_env.ts 와 pgr5_attendance_fixture.ts 를 쓰고, 직원 행에 member_id 를 요청 멤버로 넣는다.
1. `'POST /api/v2/hr/me/attendance CLOCK_IN 은 본인 직원으로 attendance_event 1행을 만든다'` — 응답 201 또는 200, `SELECT employee_id, event_type, source FROM app.attendance_event` 재조회 1행, employee_id 는 시드 직원 id, event_type 'CLOCK_IN', source 'MOBILE'.
2. `'같은 Idempotency-Key 재시도는 행을 하나만 만든다'` — 같은 키로 두 번 POST, 재조회 건수 1.
3. `'본문에 employee_id 나 occurred_at 을 넣으면 400 이고 행이 생기지 않는다'` — 응답 400, 재조회 건수 0.
4. `'GET /api/v2/hr/me/attendance 는 오늘(KST) 본인 이벤트만 시각 순으로 돌려준다'` — 다른 직원 이벤트 1건과 어제 이벤트 1건을 시드, 응답 `events` 길이는 본인 오늘 건수와 같고 각 원소에 event_type 과 occurred_at 이 있다.
5. `'본인 직원 행이 없는 멤버는 404 EMPLOYEE_NOT_FOUND'` — 응답 404, 행 0.
지금 코드에서 이 블록들이 실패하는 출력 한 줄을 REPORT 에 붙인다.

## 할 일 2 — 서버
`src/server/hr/w4/selfAttendance.ts` 새 파일:
- `selfAttendanceSchema = z.object({ event_type: z.enum(['CLOCK_IN','CLOCK_OUT']) }).strict()`
- `findSelfEmployeeId(client, companyId, memberId)` — readCompanyProfile.ts:29-31 과 같은 쿼리(company_id, member_id, cancelled_at IS NULL, hired_on DESC, id LIMIT 1). 없으면 `HttpError(404, 'EMPLOYEE_NOT_FOUND', ...)`.
- `recordSelfAttendance(ctx)` — employee_id 는 위 함수 결과만 쓴다. `INSERT INTO app.attendance_event (company_id, employee_id, event_type, occurred_at, source, idempotency_key) VALUES ($1,$2,$3, clock_timestamp(), 'MOBILE', $4) RETURNING id, event_type, occurred_at`. idempotency_key 는 요청 헤더 Idempotency-Key 값. branch_id 열이 _record_template 에 있으면 ctx.branchId 를 넣는다(열 실존은 0001_init.sql 의 _record_template 정의로 확인하고 REPORT 에 줄 번호를 적는다).
- `listSelfAttendanceToday(ctx)` — 같은 직원, `occurred_at` 이 KST 오늘 0시 이상 내일 0시 미만, cancelled_at IS NULL, occurred_at 오름차순. 반환 `{ events: [{ id, event_type, occurred_at }] }`.
`src/app/api/v2/hr/me/attendance/route.ts` 새 파일: shifts/route.ts:1-7 과 같은 모양으로 `POST = hrRoute(defineRoute({ method: 'POST', schema: selfAttendanceSchema, handler: recordSelfAttendance, successStatus: 201 }))`, `GET = hrRoute(defineRoute({ method: 'GET', handler: listSelfAttendanceToday, successStatus: 200 }))`. action 과 resourceType 은 넣지 않는다(본인 것만 다루므로 활성 멤버십이면 통과, 대상 직원은 서버가 memberId 로 정한다).

## 할 일 3 — 화면
- `src/hooks/useClockInGps.ts` executeClockIn(:61 근처): 경로를 `/api/v2/hr/me/attendance` 로, 본문을 `JSON.stringify({ event_type: 'CLOCK_IN' })` 로 바꾼다. override_reason·starts_on·ends_on 을 본문에서 뺀다. Idempotency-Key 를 쓰는 기존 ref 방식은 유지하되 성공했을 때만 새 키로 바꾼다. 지점 목록 조회(:28 /api/companies/branches)와 GPS 관련 코드는 손대지 않는다.
- `src/components/mobile/MobileAttendanceWidget.tsx`:
  - 조회(:40)를 `GET /api/v2/hr/me/attendance` 로 바꾸고, checkInTime 은 첫 CLOCK_IN 의 occurred_at 을 KST HH:mm 으로, checkOutTime 은 마지막 CLOCK_OUT 의 occurred_at(CLOCK_IN 보다 뒤일 때만), status 는 CLOCK_OUT 이 있으면 '퇴근완료' 아니면 '근무중'. 이벤트가 0건이면 attendance null. 조회 실패는 `.catch(() => null)` 로 삼키지 말고 오류 문구 상태를 화면에 표시한다.
  - 버튼(:78)은 현재 상태가 근무중이면 `{ event_type: 'CLOCK_OUT' }`, 아니면 `{ event_type: 'CLOCK_IN' }` 을 같은 경로로 POST.
  - "09:00"·"18:00" 리터럴을 파일에서 모두 없앤다.
- `src/components/mobile/modals/MobileClockInModal.tsx`: executeClockIn 호출 인자 중 overrideReason 전달이 있으면 제거하고 나머지는 그대로.
- `src/app/[lang]/mobile/dashboard/components/MobileDashboardContent.tsx`: "스마트 생산 라인" 고정 항목(:66 근처)을 없애고, 서버 analytics 응답에 생산 라인 데이터가 없으면 그 카드를 렌더하지 않는다. expectedReceivables 상태와 그 카드(:36, :62, :122)는 v2 에 미수금 합계가 없으므로 카드째 렌더하지 않는다(0 표시 금지).

## 할 일 4 — 화면 시험
`mobileDashboard.ui.test.tsx` :104 블록을 교체: 출근 클릭 시 요청 URL 이 `/api/v2/hr/me/attendance`, method POST, 본문을 JSON 파싱하면 정확히 `{ event_type: 'CLOCK_IN' }`(toEqual), Idempotency-Key 헤더 truthy. 새 블록 추가: GET 응답 events 에 CLOCK_IN `2026-11-10T00:12:00Z` 만 있을 때 화면에 `09:12` 가 보이고 `09:00` 텍스트는 없다(queryByText null). 새 블록 추가: 대시보드에 '스마트 생산 라인' 텍스트와 미수금 카드 제목이 없다. :127 블록은 그대로 둔다.

## 보고
`REPORT_PGR40-DU8F.md` 에 할 일 1의 수정 전 실패 출력 한 줄, 수정 후 PG 시험과 화면 시험 파일별 통과 건수 줄, `git grep -n '"09:00"\|스마트 생산 라인\|engines/attendance/run' -- src/components/mobile src/hooks/useClockInGps.ts "src/app/[lang]/mobile"` 출력(0줄이어야 함), verify 각 명령 exit code.

## 금지
- 출퇴근 쓰기에 /api/v2/engines/attendance/run 이나 범용 /api/v2/r/attendance-events 를 쓰는 것 금지.
- employee_id·occurred_at 을 클라이언트 값으로 받는 것 금지(스키마 strict 로 거부).
- defineRoute 에 action 이나 resourceType 을 넣어 일반 직원을 막는 것 금지, 반대로 hrRoute 를 빼는 것도 금지.
- v2 실패 시 옛 /api 출퇴근 경로로 넘어가는 대체 경로 금지.
- 시각·이름·금액을 고정 문자열이나 0 으로 표시하는 것 금지.
- GPS·지점 목록 코드 수정 금지(사장님 보류).
- 기존 :51·:127 시험 블록 삭제나 단언 완화 금지, 시험 안에서 ALTER·CREATE 금지.
- 지점 목록 조회 src/hooks/useClockInGps.ts:28 수정 금지(GPS 보류).
- owns 밖 수정 금지. 커밋하지 않는다.
