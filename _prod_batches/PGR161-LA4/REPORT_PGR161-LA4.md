# REPORT PGR161-LA4 — 연차 판정 스냅샷

## ① §1 시험 사전 실패 수 (§2~§6 구현 전)

- `npx vitest run src/server/hr/leave/snapshot.test.ts`: Test Files 1 failed (1), Tests no tests (`Cannot find module './snapshot'`)
- `npx vitest run -c vitest.pg.config.mts tests/pg/pg_leave_judgement_snapshot.test.ts`: Test Files 1 failed (1), Tests 7 failed (7)

## ② verify 실행 결과 요약 (exit 0)

- `npx vitest run ...` (단위 시험 12파일): `Test Files  12 passed (12) / Tests  129 passed (129)`
- `npx vitest run -c vitest.pg.config.mts ...` (PG 시험 13파일): `Test Files  13 passed (13) / Tests  85 passed (85)`
- `npx tsc --noEmit -p tsconfig.json`: exit 0
- `npx tsc --noEmit -p tsconfig.strict.json`: exit 0
- `npm run check-i18n`: `✅ [i18n-checker] All i18n checks passed cleanly!`
- `node scripts/harness/line-guard.mjs`: `[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.`
- `node scripts/harness/error-leak-guard.mjs`: `[Error Leak Guard] PASS: 에러 원문 노출 래칫 기준선 검사를 통과했습니다.`
- `node scripts/harness/kst-guard.mjs`: `[kst-guard] PASS (개선 감지): 기준선을 다음으로 낮출 수 있습니다 -> A: 70 (기준선 82), B: 1 (기준선 2)`
- `npm run lint`: `[lint-flat] errors=0 warnings=217 max=220`

## ③ src owns 파일 줄 수 및 SKIPPED_ATTENDANCE_OFF 위치

- `src/server/hr/leave/snapshot.ts`: 51줄
- `src/server/hr/leave/snapshot.test.ts`: 70줄
- `src/server/hr/leave/accrual.ts`: 159줄
- `src/server/hr/leave/grants.ts`: 37줄
- `src/server/hr/leave/balance.ts`: 186줄
- `SKIPPED_ATTENDANCE_OFF` (`src/server/hr/leave/accrual.ts`):
  - `19`: `kind: 'DONE' | 'SKIPPED' | 'SKIPPED_ATTENDANCE_OFF';`
  - `30`: `skipped_attendance_off: number;`
  - `80`: `if (effectiveFrom === ATTENDANCE_RULE_OFF) return empty('SKIPPED_ATTENDANCE_OFF');`
  - `143`: `companies: rows.length, written: 0, mismatched: 0, skipped: 0, skipped_attendance_off: 0, expired_active: 0, errors: 0,`
  - `153`: `if (r.kind === 'SKIPPED_ATTENDANCE_OFF') summary.skipped_attendance_off += 1;`

## ④ 남은 막음

| 파일:줄 | 막음 | 기다리는 기능 |
|---|---|---|
| src/lib/hr/leaveAttendanceRate.ts:7 | 시행일 '9999-12-31' — 판정도 스냅샷도 쓰지 않는다 | 시행일 상수 계약(사장님 날짜) |
| src/server/hr/leave/accrual.ts:80 | SKIPPED_ATTENDANCE_OFF — 발생 크론이 쓰지 않는다 | 시행일 상수 |
| src/server/hr/leave/saveSettings.ts:34-35 | 409 ATTENDANCE_RULE_REQUIRED — 방식 켜기 막음 | 시행일 상수 |
| src/server/hr/leave/requestRules.ts:44 | 막음 아님 — 상수를 바꾸면 승인 트랜잭션 안에서 근태·공휴일을 읽는다(설계 SPEC.md:125·:256-259 는 스냅샷 ID 읽기만) | 시행일 상수 계약에서 스냅샷 읽기로 바꾼다(G1 파일이라 이 계약 밖) |
| src/server/hr/leave/accrual.ts:119 | PROVISIONAL 행은 보류 사유가 풀릴 때까지 그대로 남는다(이 분기만 FINAL 로 올린다) — 재산정·30일 경고 없음 | ⑤ 재산정(설계 SPEC.md:254-255) |
