# REPORT_PGR94-PUSH (9차 시도)

## 결과 요약

- **상태**: FAIL (pre-push 하네스 `pg` 게이트 실패로 `git push origin HEAD:main` 거부)
- **실패 게이트**: `pg`
- **실패 시험**: `tests/pg/cx1_migrate_lock.test.ts > CX1-MIGLOCK: 클러스터 마이그레이션 잠금 > 서로 다른 DB 6개의 동시 마이그레이션이 모두 성공하고 잠금을 해제한다` (60000ms 타임아웃)

## verify 결과

- **종료 코드**: `1`
- `git rev-parse HEAD`: `b2e3f656c033c5ee1864cb02d6623e0a45ebc348`
- `git log -1 --format=%H origin/main`: `c7096abfef9624993ba90f2905ebdc28cf743463`

## 하네스 요약표

```
========================================
              하네스 결과 요약           
========================================
게이트                  결과      소요
----------------------------------------
lint                 PASS     39.0s
i18n                 PASS     12.1s
line-guard           PASS     13.0s
test-collection      PASS     10.7s
audit                PASS     15.0s
secret               PASS     11.5s
portal-auth-points   PASS     13.6s
kst-guard            PASS      8.7s
error-leak           PASS      5.3s
view-inline          PASS      7.1s
modal-portal         PASS      6.2s
route-params-guard   PASS      2.5s
firebase-ratchet     PASS      7.9s
direct-fetch-ratchet PASS      8.0s
client-secret        PASS      8.1s
typecheck            PASS     28.2s
typecheck:strict     PASS     17.9s
pg                   FAIL    1191.7s
ui                   PASS    335.6s
coverage             PASS    342.1s
build                PASS     62.3s
api-smoke            PASS      0.7s
----------------------------------------
21/22 통과 (1 실패) — FAIL (총 소요시간: 1983.4s)
========================================
```

## [실패한 게이트 세부 로그]

```
========================================
❌ FAIL: pg
========================================
[stdout]
RUN  v4.1.12 A:/lanes/pgr35-all

 ❯ tests/pg/cx1_migrate_lock.test.ts (7 tests | 1 failed) 69634ms
     × 서로 다른 DB 6개의 동시 마이그레이션이 모두 성공하고 잠금을 해제한다 60018ms

 Test Files  1 failed | 391 passed (392)
      Tests  1 failed | 2152 passed (2153)
   Start at  06:20:31
   Duration  1189.79s (transform 8.60s, setup 0ms, import 148.94s, tests 962.82s, environment 35ms)
[stderr]
(node:68404) DeprecationWarning: Calling client.query() when the client is already executing a query is deprecated and will be removed in pg@9.0. Use async/await or an external async flow control mechanism instead.
(Use `node --trace-deprecation ...` to show where the warning was created)

⎯⎯⎯⎯⎯⎯⎯ Failed Tests 1 ⎯⎯⎯⎯⎯⎯⎯

 FAIL  tests/pg/cx1_migrate_lock.test.ts > CX1-MIGLOCK: 클러스터 마이그레이션 잠금 > 서로 다른 DB 6개의 동시 마이그레이션이 모두 성공하고 잠금을 해제한다
Error: Test timed out in 60000ms.
If this is a long-running test, pass a timeout value as the last argument or configure it globally with "testTimeout".
 ❯ tests/pg/cx1_migrate_lock.test.ts:60:3
     58|
     59| describe('CX1-MIGLOCK: 클러스터 마이그레이션 잠금', () => {
     60|   it('서로 다른 DB 6개의 동시 마이그레이션이 모두 성공하고 잠금을 해제한다', async () => {
       |   ^
     61|     await withDatabases(6, async databases => {
     62|       const migrations = databases.map(database => migrate({ database,…

⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯[1/1]⎯
```

## push 명령 출력 마지막 20줄

```
[stderr]
(node:68404) DeprecationWarning: Calling client.query() when the client is already executing a query is deprecated and will be removed in pg@9.0. Use async/await or an external async flow control mechanism instead.
(Use `node --trace-deprecation ...` to show where the warning was created)

⎯⎯⎯⎯⎯⎯⎯ Failed Tests 1 ⎯⎯⎯⎯⎯⎯⎯

 FAIL  tests/pg/cx1_migrate_lock.test.ts > CX1-MIGLOCK: 클러스터 마이그레이션 잠금 > 서로 다른 DB 6개의 동시 마이그레이션이 모두 성공하고 잠금을 해제한다
Error: Test timed out in 60000ms.
If this is a long-running test, pass a timeout value as the last argument or configure it globally with "testTimeout".
 ❯ tests/pg/cx1_migrate_lock.test.ts:60:3
     58|
     59| describe('CX1-MIGLOCK: 클러스터 마이그레이션 잠금', () => {
     60|   it('서로 다른 DB 6개의 동시 마이그레이션이 모두 성공하고 잠금을 해제한다', async () => {
       |   ^
     61|     await withDatabases(6, async databases => {
     62|       const migrations = databases.map(database => migrate({ database,…

⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯[1/1]⎯
husky - pre-push script failed (code 1)
error: failed to push some refs to 'https://github.com/eorldjq2000-create/COBIL-ONE.git'
```
