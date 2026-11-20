# REPORT — PGR160-LA3 (연차 출근율 판정 연결)

## ① §1 시험 선행 실행 결과 (§2~§5 구현 전)
- `npx vitest run src/lib/hr/leaveAttendanceGrants.judge.test.ts src/server/hr/leave/attendanceInput.test.ts`:
  - `src/server/hr/leave/attendanceInput.test.ts`: Failed suite (Cannot find module `./attendanceInput`, 0 tests)
  - `src/lib/hr/leaveAttendanceGrants.judge.test.ts`: 11 failed (11 tests) (`judgeLeaveGrants is not a function` / `isJudgedGrant is not a function`)
  - 요약: `Test Files 2 failed (2) | Tests 11 failed (11)` (exit code 1)
- `npx vitest run -c vitest.pg.config.mts tests/pg/pg_leave_attendance_input.test.ts`:
  - `tests/pg/pg_leave_attendance_input.test.ts`: Failed suite (Cannot find module `../../src/server/hr/leave/attendanceInput`, 0 tests)
  - 요약: `Test Files 1 failed (1) | Tests no tests` (exit code 1)

## ② verify 실행 결과 (exit code 0)
- `npx vitest run ...` (단위 11개 파일): `Test Files 11 passed (11) | Tests 123 passed (123)`
- `npx vitest run -c vitest.pg.config.mts ...` (PG 9개 파일): `Test Files 9 passed (9) | Tests 57 passed (57)`
- `npx tsc --noEmit -p tsconfig.json`: exit 0
- `npx tsc --noEmit -p tsconfig.strict.json`: exit 0
- `npm run check-i18n`: `✅ [i18n-checker] All i18n checks passed cleanly!`
- `node scripts/harness/line-guard.mjs`: `[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.`
- `node scripts/harness/error-leak-guard.mjs`: `[Error Leak Guard] PASS: 에러 원문 노출 래칫 기준선 검사를 통과했습니다.`
- `node scripts/harness/kst-guard.mjs`: `[kst-guard] PASS (개선 감지): 기준선을 다음으로 낮출 수 있습니다 -> A: 70 (기준선 82), B: 1 (기준선 2)`
- `npm run lint`: `[lint-flat] errors=0 warnings=217 max=220`

## ③ `wc -l` 줄 수 확인 (모두 199줄 이하)
- `src/lib/hr/leaveAttendanceGrants.ts`: 163
- `src/lib/hr/leaveAttendanceGrants.judge.test.ts`: 98
- `src/server/hr/leave/attendanceInput.ts`: 148
- `src/server/hr/leave/attendanceInput.test.ts`: 103
- `src/server/hr/leave/grants.ts`: 31
- `src/server/hr/leave/balance.ts`: 183
- `tests/pg/pg_leave_attendance_input.test.ts`: 127

## ④ 남은 막음

| 파일:줄 | 막음 | 기다리는 기능 |
|---|---|---|
| src/lib/hr/leaveAttendanceRate.ts:7 | 시행일 '9999-12-31' — 판정도 근태 읽기도 하지 않는다 | 시행일 상수 계약(사장님 날짜, ④ 병합 뒤) |
| src/server/hr/leave/accrual.ts:51 | SKIPPED_ATTENDANCE_OFF — 발생 크론이 쓰지 않는다 | PGR161-LA4(④ 판정 스냅샷)와 시행일 상수 |
| src/server/hr/leave/saveSettings.ts:34-35 | 409 ATTENDANCE_RULE_REQUIRED — 방식 켜기 막음 | 시행일 상수 |
| src/server/hr/leave/requestRules.ts:44 | 막음 아님 — 상수를 바꾸면 승인 트랜잭션 안에서 근태·공휴일을 읽는다(설계 SPEC.md:125·:256-259 는 스냅샷 ID 읽기만) | 시행일 상수 계약에서 스냅샷 읽기로 바꾼다(G1 파일이라 이 계약 밖) |
