# PGR52-RCN 완료 보고서

## 1. 바꾼 파일 및 줄 범위

| 파일 | 구분 | 줄 수 | 변경 내역 / 줄 범위 |
|---|---|---|---|
| `src/server/billing/payments/schemas.ts` | 수정 | 19줄 | L15-L18: `PENDING_FINAL_GRACE_HOURS`, `RECONCILE_MIN_AGE_MINUTES`, `RECONCILE_MAX_AGE_DAYS`, `RECONCILE_BATCH_LIMIT` 상수 4개 추가 |
| `src/server/billing/portone/client.ts` | 수정 | 65줄 | L30: 404 상태코드 검사 후 `HttpError(404, 'PORTONE_PAYMENT_NOT_FOUND', ...)` throw 추가 |
| `src/server/billing/payments/confirm.ts` | 수정 | 118줄 | L13-L22: `lookupOrNull` 함수 추가, L31: `SELECT` 열에 `failure_reason` 추가, L45-L52: `FAILED` + `EXPIRED_UNPAID` 재조회 및 늦은 결제 취소 분기, L71-L79: `lookupOrNull` 호출 및 만료 유예 시간 초과 시 `applyFailed(..., 'EXPIRED_UNPAID')` 처리 |
| `src/server/billing/payments/reconcile.ts` | 신규 | 69줄 | `ReconcileSummary` 타입 정의 및 `reconcilePendingPayments()` 대사 함수 구현 (후보 조회, 순차적 `withRequest` + `confirmPayment`, 결과 집계) |
| `src/app/api/v2/cron/payment-reconcile/route.ts` | 신규 | 25줄 | `POST` 핸들러 구현 (`requireCronSecret`, `reconcilePendingPayments`, 500 내부 에러 마스킹) |
| `tests/pg/w4_bs2_reconcile.test.ts` | 신규 | 197줄 | §5 9개 시나리오 단위/통합 테스트 (인증, 웹훅 누락 대사, READY 유지/만료, 404 미오픈 유예/만료, 사후 결제 자동 취소, 조회 범위 필터링, 장애 격리, verify 연동) |

## 2. §0 처음 실패 출력 (Red Test)

```
 RUN  v4.1.12 A:/lanes/pgr52-rcn

 ❯ tests/pg/w4_bs2_reconcile.test.ts (0 test)

⎯⎯⎯⎯⎯⎯ Failed Suites 1 ⎯⎯⎯⎯⎯⎯⎯

 FAIL  tests/pg/w4_bs2_reconcile.test.ts [ tests/pg/w4_bs2_reconcile.test.ts ]
Error: Cannot find package '@/app/api/v2/cron/payment-reconcile/route' imported from A:/lanes/pgr52-rcn/tests/pg/w4_bs2_reconcile.test.ts
 ❯ tests/pg/w4_bs2_reconcile.test.ts:12:1
     10| import { POST as preparePOST } from '@/app/api/v2/billing/payments/pre…
     11| import { POST as verifyPOST } from '@/app/api/v2/billing/payments/veri…
     12| import { POST as cronPOST } from '@/app/api/v2/cron/payment-reconcile/…
       | ^
     13|
     14| vi.mock('@/server/outbound', async (orig) => ({ ...(await orig<typeof …

⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯[1/1]⎯


 Test Files  1 failed (1)
      Tests  no tests
   Start at  20:16:34
   Duration  573ms (transform 180ms, setup 0ms, import 0ms, tests 0ms, environment 0ms)
```

## 3. verify 명령 실행 출력 (마지막 30줄)

실행 명령:
`npx tsc --noEmit -p . && npx vitest run -c vitest.pg.config.mts tests/pg/w4_bs2_reconcile.test.ts tests/pg/w4_bs1_payment.test.ts tests/pg/w4_bs1_webhook.test.ts tests/pg/pgr2d_cron_auth.test.ts && node scripts/harness/line-guard.mjs && npm run lint`

```
 RUN  v4.1.12 A:/lanes/pgr52-rcn


 Test Files  4 passed (4)
      Tests  34 passed (34)
   Start at  20:22:02
   Duration  8.14s (transform 236ms, setup 0ms, import 888ms, tests 6.60s, environment 0ms)

[Line Guard] 200줄 초과 파일 개수: 0 (기준선: 0)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.

> my-db@1.0.0 lint
> node scripts/harness/lint-flat.mjs

[lint-flat] errors=0 warnings=220 max=220
```

- TypeScript 컴파일 (`tsc --noEmit -p .`): 0 에러
- Vitest 4개 파일 (`w4_bs2_reconcile`, `w4_bs1_payment`, `w4_bs1_webhook`, `pgr2d_cron_auth`): 34개 테스트 전원 통과 (exit 0)
- Line Guard (`scripts/harness/line-guard.mjs`): 200줄 초과 0건 통과
- ESLint (`npm run lint`): errors=0 (exit 0)
