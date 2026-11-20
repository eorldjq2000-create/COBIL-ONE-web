# REPORT PGR152-LVB

## 1. §1 시험을 §2 전에 돌렸을 때의 실패 수
- `npx vitest run src/server/resources/domains/hr_approval_shift.accrualRule.test.ts`: **2 failed** (`2 tests | 2 failed`)

## 2. verify 실행 결과 (exit code 0)
- `npx vitest run src/server/resources/domains/hr_approval_shift.accrualRule.test.ts`: `Tests  2 passed (2)`
- `npx vitest run -c vitest.pg.config.mts tests/pg/pgr3_7_registry.test.ts tests/pg/pgr3_7_hr_flow.test.ts tests/pg/w4_h_attendance_leave.test.ts`: `Tests  14 passed (14)`
- `npx tsc --noEmit -p tsconfig.json`: exit code 0 (에러 없음)
- `node scripts/harness/line-guard.mjs`: `[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.`
- `npm run lint`: `[lint-flat] errors=0 warnings=217 max=220`

## 3. `git diff --stat`
```
 src/server/resources/domains/hr_approval_shift.ts | 2 +-
 1 file changed, 1 insertion(+), 1 deletion(-)
```

## 4. 남은 막음
| 파일:줄 | 기다리는 기능 |
| --- | --- |
| 없음 | 없음 |
