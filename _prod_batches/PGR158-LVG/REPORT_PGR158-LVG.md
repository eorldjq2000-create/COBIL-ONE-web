# PGR158-LVG 보고서

## ① §1 실패하는 시험 사전 실행 결과
- 명령: `npx vitest run -c vitest.pg.config.mts tests/pg/pg_leave_request_rules.test.ts`
- 결과: **6 failed (6)** (`Test Files  1 failed (1)`, `Tests  6 failed (6)`)

## ② verify 실행 결과 (exit code 0)
- `npx vitest run ...` (단위 6파일): `Test Files  6 passed (6)`, `Tests  65 passed (65)`
- `npx vitest run -c vitest.pg.config.mts ...` (PG 37파일): `Test Files  37 passed (37)`, `Tests  183 passed (183)`
- `npx tsc --noEmit -p tsconfig.json`: exit 0
- `npm run check-i18n`: `✅ [i18n-checker] All i18n checks passed cleanly!`
- `node scripts/harness/line-guard.mjs`: `[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.`
- `node scripts/harness/route-params-guard.mjs`: `[Route Params Guard] PASSED: Found 58 violations across 290 dynamic routes (within baseline 58).`
- `node scripts/harness/error-leak-guard.mjs`: `[Error Leak Guard] PASS: 에러 원문 노출 래칫 기준선 검사를 통과했습니다.`
- `node scripts/harness/kst-guard.mjs`: `[kst-guard] PASS (개선 감지): 기준선을 다음으로 낮출 수 있습니다 -> A: 70 (기준선 82), B: 1 (기준선 2)`
- `npm run lint`: `[lint-flat] errors=0 warnings=217 max=220`

## ③ owns 소스 다섯 파일 줄 수 (`wc -l`, 전부 200줄 이하)
- `src/server/resources/types.ts`: 32
- `src/app/api/v2/r/[resource]/[id]/transition/route.ts`: 109
- `src/app/api/v2/r/[resource]/[id]/cancel/route.ts`: 101
- `src/server/resources/domains/hr_approval_hr2.ts`: 192
- `src/server/hr/leave/requestRules.ts`: 114

## ④ 남은 막음
- 법정 흐름은 PGR156 의 켜기 막음(409 ATTENDANCE_RULE_REQUIRED, src/lib/hr/leaveAttendanceRate.ts:7 시행일 9999-12-31) 뒤에 있다.
