# REPORT PGR40-DU8F

- **작업명**: PGR40-DU8F — 본인 출퇴근 v2 경로 + 하드코딩 제거
- **목표**: 모바일 출퇴근이 근태 집계 엔진을 출근 API로 잘못 부르던 경로를 본인 출퇴근 전용 v2 경로(`/api/v2/hr/me/attendance`)로 전환하고, 출퇴근 시각(09:00/18:00)·생산 라인 이름('스마트 생산 라인')·미수금 0 같은 하드코딩 표시 제거

---

## 1. 할 일 1 수정 전 실패 출력

수정 전 `tests/pg/w4_d_u8_mobile_dashboard.test.ts` 실행 시 실패 출력:
```text
Error: Cannot find module '../../src/app/api/v2/hr/me/attendance/route' imported from A:/lanes/pgr40-du8f/tests/pg/w4_d_u8_mobile_dashboard.test.ts
```

---

## 2. 수정 후 PG 시험 및 화면 시험 파일별 통과 건수

- `tests/pg/w4_d_u8_mobile_dashboard.test.ts`: **6 passed (6)**
  - `POST /api/v2/hr/me/attendance CLOCK_IN 은 본인 직원으로 attendance_event 1행을 만든다` (통과)
  - `같은 Idempotency-Key 재시도는 행을 하나만 만든다` (통과)
  - `본문에 employee_id 나 occurred_at 을 넣으면 400 이고 행이 생기지 않는다` (통과)
  - `GET /api/v2/hr/me/attendance 는 오늘(KST) 본인 이벤트만 시각 순으로 돌려준다` (통과)
  - `본인 직원 행이 없는 멤버는 404 EMPLOYEE_NOT_FOUND` (통과)
  - `GET /api/v2/analytics/dashboard returns KPI payload for mobile dashboard` (통과)

- `src/app/[lang]/mobile/dashboard/__tests__/mobileDashboard.ui.test.tsx`: **4 passed (4)**
  - `출근 클릭 시 요청 URL 이 /api/v2/hr/me/attendance, method POST, 본문을 JSON 파싱하면 정확히 { event_type: "CLOCK_IN" }, Idempotency-Key 헤더 truthy` (통과)
  - `GET 응답 events 에 CLOCK_IN 2026-11-10T00:12:00Z 만 있을 때 화면에 09:12 가 보이고 09:00 텍스트는 없다` (통과)
  - `대시보드에 스마트/생산/라인 텍스트와 미수금 카드 제목이 없다` (통과)
  - `should load dashboard analytics via v2 analytics API` (통과)

---

## 3. 하드코딩 문자열 점검 (git grep)

명령:
```bash
git grep -n '"09:00"\|스마트 생산 라인\|engines/attendance/run' -- src/components/mobile src/hooks/useClockInGps.ts "src/app/[lang]/mobile"
```
출력:
```text
(0줄, exit code 1 - 검색된 문자열 없음)
```

---

## 4. `branch_id` 열 실존 확인

- 확인 파일: `db/migrations/0001_init.sql`
- 정의 위치: 124~138행 `create table app._record_template`
  - **126행**: `branch_id uuid,`
- `app.attendance_event`는 `like app._record_template including all`로 생성되므로(1966행), `branch_id` 컬럼이 존재함. 이에 따라 `recordSelfAttendance`에서 `ctx.branchId ?? null`을 전달함.

---

## 5. 변경 파일 목록 (Only owns 준수)

- `src/app/api/v2/hr/me/attendance/route.ts` (신규)
- `src/server/hr/w4/selfAttendance.ts` (신규)
- `src/hooks/useClockInGps.ts` (수정)
- `src/components/mobile/MobileAttendanceWidget.tsx` (수정)
- `src/components/mobile/modals/MobileClockInModal.tsx` (수정)
- `src/app/[lang]/mobile/dashboard/components/MobileDashboardContent.tsx` (수정)
- `src/app/[lang]/mobile/dashboard/__tests__/mobileDashboard.ui.test.tsx` (수정)
- `tests/pg/w4_d_u8_mobile_dashboard.test.ts` (수정)
- `REPORT_PGR40-DU8F.md` (신규)

---

## 6. Verify 검증 결과 (각 명령 exit code)

| 검증 명령 | Exit Code | 결과 |
|---|---|---|
| `npx tsc --noEmit` | 0 | PASS (타입 에러 0건) |
| `npx vitest run -c vitest.ui.config.mts src/app/[lang]/mobile/dashboard/__tests__/mobileDashboard.ui.test.tsx` | 0 | PASS (4 tests passed) |
| `npx vitest run -c vitest.pg.config.mts tests/pg/w4_d_u8_mobile_dashboard.test.ts` | 0 | PASS (6 tests passed) |
| `node scripts/harness/modal-portal-guard.mjs` | 0 | PASS (0 violations) |
| `node scripts/harness/view-inline-guard.mjs` | 0 | PASS (0 violations) |
| `node scripts/harness/line-guard.mjs` | 0 | PASS (200줄 초과 파일 0개) |
