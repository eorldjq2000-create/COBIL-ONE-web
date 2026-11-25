# REPORT_LV1-EGR1

## 1. 수정한 파일 (`owns` 범위)
- `src/server/outbound/localEgressGuard.ts`
- `src/server/outbound/localEgressGuard.test.ts`
- `REPORT_LV1-EGR1.md`

## 2. 구현 전 실패 시험 출력
`npx vitest run src/server/outbound/localEgressGuard.test.ts`
- `Test Files  1 failed (1)` / `Tests  4 failed | 6 passed (10)`

## 3. `verify` 실행 결과 (exit code: 0)
```
 RUN  v4.1.12 A:/lanes/lv1-egr1

 Test Files  3 passed (3)
      Tests  25 passed (25)
   Start at  07:13:13
   Duration  342ms (transform 139ms, setup 0ms, import 211ms, tests 80ms, environment 0ms)
```
`npx tsc --noEmit` 및 `npx eslint --max-warnings 0 src/instrumentation.ts src/server/outbound/localEgressGuard.ts src/server/outbound/localEgressGuard.test.ts` 모두 exit 0 통과.
