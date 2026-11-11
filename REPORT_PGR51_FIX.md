# PGR51-FIX 완료 보고서

## 1. 수정한 파일 및 라인 (owns 준수)

- `db/migrations/0050_payment_webhook_route_idx.sql:1` (신규 생성)
  ```sql
  create index if not exists payment_webhook_route_target_company_id_idx on app.payment_webhook_route (target_company_id);
  ```
- `src/server/resources/domains/subscription_ai_portal_pay.ts:12`
  - `payments` 리소스 정의 내 `readOnly: true,` 바로 다음 줄에 `hiddenColumns: ['quote_snapshot'],` 추가.

---

## 2. §0 처음 실패 출력 (`tests/pg/fk_index.test.ts`, `tests/pg/pgr3_9_registry.test.ts`)

```
 RUN  v4.1.12 A:/lanes/pgr51-fix

 ❯ tests/pg/pgr3_9_registry.test.ts (9 tests | 1 failed) 2108ms
     × ⓗ hiddenColumns 패턴에 일치하는 열이 hiddenColumns에 빠짐없이 지정되어 있다 14ms
 ❯ tests/pg/fk_index.test.ts (1 test | 1 failed) 1238ms
     × 전체 마이그레이션 적용 새 DB에서 app 스키마 외래키 중 선두 열이 인덱스로 덮이지 않은 것이 0개여야 함 11ms

⎯⎯⎯⎯⎯⎯⎯ Failed Tests 2 ⎯⎯⎯⎯⎯⎯⎯

 FAIL  tests/pg/fk_index.test.ts > PGR12-PERF1: 외래키(FK) 인덱스 검증 (tests/pg/fk_index.test.ts) > 전체 마이그레이션 적용 새 DB에서 app 스키마 외래키 중 선두 열이 인덱스로 덮이지 않은 것이 0개여야 함
AssertionError: expected [ { …(3) } ] to have a length of +0 but got 1

- Expected
+ Received

- 0
+ 1

 ❯ tests/pg/fk_index.test.ts:65:25
     63|     // 0032_perf_indexes.sql 마이그레이션 적용 전에는 정확히 32개의 외래키 인덱스가 누락되어 실패했음.
     64|     // 마이그레이션 적용 후에는 누락 건수가 0개여야 한다.
     65|     expect(result.rows).toHaveLength(0);
       |                         ^
     66|   });
     67| });

⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯[1/2]⎯

 FAIL  tests/pg/pgr3_9_registry.test.ts > PGR3-9: 등록 전수 검사 (Registration Audit) > ⓗ hiddenColumns 패턴에 일치하는 열이 hiddenColumns에 빠짐없이 지정되어 있다
AssertionError: expected 1 to be +0 // Object.is equality

- Expected
+ Received

- 0
+ 1

 ❯ tests/pg/pgr3_9_registry.test.ts:332:30
    330|     }
    331|
    332|     expect(unprotectedCount).toBe(0);
       |                              ^
    333|   });
    334| });

⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯[2/2]⎯


 Test Files  2 failed (2)
      Tests  2 failed | 8 passed (10)
   Start at  16:34:29
   Duration  4.43s (transform 406ms, setup 0ms, import 748ms, tests 3.35s, environment 0ms)
```

---

## 3. verify 명령 출력 마지막 20줄

명령:
`npx tsc --noEmit -p . && npx vitest run -c vitest.pg.config.mts tests/pg/fk_index.test.ts tests/pg/pgr3_9_registry.test.ts tests/pg/pgr3_9_sec29_readonly.test.ts tests/pg/w4_bs1_payment.test.ts tests/pg/w4_bs1_webhook.test.ts && node scripts/harness/line-guard.mjs && npm run lint`

결과: exit code 0

```
 RUN  v4.1.12 A:/lanes/pgr51-fix


 Test Files  5 passed (5)
      Tests  31 passed (31)
   Start at  16:38:05
   Duration  10.50s (transform 541ms, setup 0ms, import 1.59s, tests 8.09s, environment 0ms)

[Line Guard] 200줄 초과 파일 개수: 0 (기준선: 0)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.

> my-db@1.0.0 lint
> node scripts/harness/lint-flat.mjs

[lint-flat] errors=0 warnings=220 max=220
```
