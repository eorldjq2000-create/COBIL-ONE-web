# REPORT_PGR94-PUSH

## 1. 실행 결과 요약
- 명령: `git push origin HEAD:main`
- 결과: **실패 (exit code 1)** — `.husky/pre-push` 훅의 `npm run harness` 에서 `coverage` 게이트가 실패하여 push 가 거부됨 (재시도 없이 중단).
- `git rev-parse HEAD`: `d5b89eac13ee394f3263198b326b0e86b3f29fa4`
- `git log -1 --format=%H origin/main`: `c62440da561ee631d55b4b2626bebad04f8bac94`
- `verify` 종료 코드: `1` (`HEAD` !== `origin/main`)

## 2. 하네스 요약표
```text
========================================
              하네스 결과 요약           
========================================
게이트                  결과      소요
----------------------------------------
lint                 PASS     39.3s
i18n                 PASS     10.4s
line-guard           PASS     11.3s
test-collection      PASS      9.3s
audit                PASS     45.2s
secret               PASS     64.5s
portal-auth-points   PASS     12.2s
kst-guard            PASS      7.2s
error-leak           PASS      4.7s
view-inline          PASS      7.2s
modal-portal         PASS      6.6s
route-params-guard   PASS      2.4s
firebase-ratchet     PASS      8.1s
direct-fetch-ratchet PASS      8.2s
client-secret        PASS      8.4s
typecheck            PASS     60.3s
typecheck:strict     PASS     43.3s
pg                   PASS    1384.8s
ui                   PASS     525.5s
coverage             FAIL    392.7s
build                PASS    262.3s
api-smoke            PASS      0.7s
----------------------------------------
21/22 통과 (1 실패) — FAIL (총 소요시간: 2674.7s)
========================================
```

## 3. 실패한 게이트 및 세부 로그
- 실패한 게이트: `coverage`

```text
--- [실패한 게이트 세부 로그] ---

========================================
❌ FAIL: coverage
========================================
[stdout]
RUN  v4.1.12 A:/lanes/pgr35-all
      Coverage enabled with v8

 ❯ src/app/api/companies/onboarding/route.test.ts (9 tests | 1 failed) 33ms
       × returns 200 for master and asserts 0 writes 10ms
 ❯ src/app/api/billing/price-notices/[target]/route.test.ts (5 tests | 2 failed) 29ms
     × AGREE 정상 처리 시 notice status CONSENTED 업데이트 10ms
     × DECLINE 처리 시 notice DECLINED 및 company auto_pay false, ENDED 업데이트 2ms

 Test Files  2 failed | 2045 passed | 1 skipped (2048)
      Tests  3 failed | 12680 passed | 1 skipped (12684)
   Start at  00:50:19
   Duration  387.27s (transform 63.63s, setup 0ms, import 2748.11s, tests 112.77s, environment 83.55s)
[stderr]
Loaded  vitest@4.1.12  and  @vitest/coverage-v8@4.1.10 .
Running mixed versions is not supported and may lead into bugs
Update your dependencies and make sure the versions match.
(node:53096) ExperimentalWarning: localStorage is not available because --localstorage-file was not provided.
(Use `node --trace-warnings ...` to show where the warning was created)
(node:10128) ExperimentalWarning: localStorage is not available because --localstorage-file was not provided.
(Use `node --trace-warnings ...` to show where the warning was created)
(node:52660) ExperimentalWarning: localStorage is not available because --localstorage-file was not provided.
(Use `node --trace-warnings ...` to show where the warning was created)
(node:26184) ExperimentalWarning: localStorage is not available because --localstorage-file was not provided.
(Use `node --trace-warnings ...` to show where the warning was created)
(node:47524) ExperimentalWarning: localStorage is not available because --localstorage-file was not provided.
(Use `node --trace-warnings ...` to show where the warning was created)
(node:12444) ExperimentalWarning: localStorage is not available because --localstorage-file was not provided.
(Use `node --trace-warnings ...` to show where the warning was created)
(node:58792) ExperimentalWarning: localStorage is not available because --localstorage-file was not provided.
(Use `node --trace-warnings ...` to show where the warning was created)
(node:46164) ExperimentalWarning: localStorage is not available because --localstorage-file was not provided.
(Use `node --trace-warnings ...` to show where the warning was created)
(node:10132) ExperimentalWarning: localStorage is not available because --localstorage-file was not provided.
(Use `node --trace-warnings ...` to show where the warning was created)
(node:60196) ExperimentalWarning: localStorage is not available because --localstorage-file was not provided.
(Use `node --trace-warnings ...` to show where the warning was created)
(node:65396) ExperimentalWarning: localStorage is not available because --localstorage-file was not provided.
(Use `node --trace-warnings ...` to show where the warning was created)
(node:51008) ExperimentalWarning: localStorage is not available because --localstorage-file was not provided.
(Use `node --trace-warnings ...` to show where the warning was created)
(node:49536) ExperimentalWarning: localStorage is not available because --localstorage-file was not provided.
(Use `node --trace-warnings ...` to show where the warning was created)
(node:57200) ExperimentalWarning: localStorage is not available because --localstorage-file was not provided.
(Use `node --trace-warnings ...` to show where the warning was created)
(node:59096) ExperimentalWarning: localStorage is not available because --localstorage-file was not provided.
(Use `node --trace-warnings ...` to show where the warning was created)
(node:42060) ExperimentalWarning: localStorage is not available because --localstorage-file was not provided.
(Use `node --trace-warnings ...` to show where the warning was created)

⎯⎯⎯⎯⎯⎯⎯ Failed Tests 3 ⎯⎯⎯⎯⎯⎯⎯

 FAIL  src/app/api/companies/onboarding/route.test.ts > /api/companies/onboarding > GET > returns 200 for master and asserts 0 writes
AssertionError: expected false to be true // Object.is equality

- Expected
+ Received

- true
+ false

 ❯ src/app/api/companies/onboarding/route.test.ts:70:28
     68|       const json = await res.json();
     69|       expect(json.success).toBe(true);
     70|       expect(json.visible).toBe(true);
       |                            ^
     71|       expect(mocks.update).toHaveBeenCalledTimes(0);
     72|       expect(mocks.set).toHaveBeenCalledTimes(0);

⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯[1/3]⎯

 FAIL  src/app/api/billing/price-notices/[target]/route.test.ts > POST /api/billing/price-notices/[target] > AGREE 정상 처리 시 notice status CONSENTED 업데이트
AssertionError: expected 409 to be 200 // Object.is equality

- Expected
+ Received

- 200
+ 409

 ❯ src/app/api/billing/price-notices/[target]/route.test.ts:108:24
    106|     });
    107|     const res = await POST(req, targetParams);
    108|     expect(res.status).toBe(200);
       |                        ^
    109|     expect(mockNoticeUpdate).toHaveBeenCalledWith(
    110|       expect.objectContaining({

⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯[2/3]⎯

 FAIL  src/app/api/billing/price-notices/[target]/route.test.ts > POST /api/billing/price-notices/[target] > DECLINE 처리 시 notice DECLINED 및 company auto_pay false, ENDED 업데이트
AssertionError: expected 409 to be 200 // Object.is equality

- Expected
+ Received

- 200
+ 409

 ❯ src/app/api/billing/price-notices/[target]/route.test.ts:135:24
    133|     const res = await POST(req, targetParams);
    134|     const json = await res.json();
    135|     expect(res.status).toBe(200);
       |                        ^
    136|     expect(mockNoticeUpdate).toHaveBeenCalledWith(expect.objectContain…
    137|     expect(mockCompanyUpdate).toHaveBeenCalledWith(

⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯[3/3]⎯
```

## 4. push 명령 출력 마지막 20줄
```text
 ❯ src/app/api/billing/price-notices/[target]/route.test.ts:135:24
    133|     const res = await POST(req, targetParams);
    134|     const json = await res.json();
    135|     expect(res.status).toBe(200);
       |                        ^
    136|     expect(mockNoticeUpdate).toHaveBeenCalledWith(expect.objectContain…
    137|     expect(mockCompanyUpdate).toHaveBeenCalledWith(

⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯[3/3]⎯
husky - pre-push script failed (code 1)
error: failed to push some refs to 'https://github.com/eorldjq2000-create/COBIL-ONE.git'
```
