# REPORT_PGR94-PUSH

## 1. 결과 요약
- **상태**: FAIL (pre-push 하네스 `coverage` 게이트 실패로 push 거부됨)
- **실패한 게이트**: `coverage` (21/22 통과, 1 실패, 총 소요시간: 3260.9s)
- **수정한 파일**: `REPORT_PGR94-PUSH.md` (`owns` 범위 내, 커밋하지 않음)

## 2. verify 및 커밋 해시 확인
- `git log -1 --format=%H origin/main`: `78b04063bc0637fda478e847939e520708d81b0a`
- `git rev-parse HEAD`: `5366e37636de952419785f8e1b95f8cf7f1ec22a`
- `verify` (`git fetch origin && node -e "..."`): **exit code 1** (`HEAD !== origin/main`)

## 3. push 명령 출력 마지막 20줄
```
⎯⎯⎯⎯⎯⎯⎯ Failed Tests 1 ⎯⎯⎯⎯⎯⎯⎯

 FAIL  src/server/analytics/abc.test.ts > ABC 금액 정밀도 경계 > Number.MAX_SAFE_INTEGER 금액을 반올림 없이 문자열로 응답
AssertionError: expected [ { product_id: 'product-0', …(5) } ] to deeply equal [ { product_id: 'product-0', …(5) } ]

- Expected
+ Received

@@ -1,8 +1,8 @@
  [
    {
-     "abc_class": "C",
+     "abc_class": "A",
      "cumulative_sales_ratio": 100,
      "margin_rate": 100,
      "product_id": "product-0",
      "product_name": "품목 0",
      "sales_amount": "9007199254740991",

 ❯ src/server/analytics/abc.test.ts:21:26
     19|   it('Number.MAX_SAFE_INTEGER 금액을 반올림 없이 문자열로 응답', async () => {
     20|     const result = await getAbcAnalytics(productClient(['9007199254740…
     21|     expect(result.items).toEqual([{
       |                          ^
     22|       product_id: 'product-0',
     23|       product_name: '품목 0',

⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯[1/1]⎯
husky - pre-push script failed (code 1)
error: failed to push some refs to 'https://github.com/eorldjq2000-create/COBIL-ONE.git'
```

## 4. 하네스 결과 요약
```
========================================
              하네스 결과 요약           
========================================
게이트                  결과      소요
----------------------------------------
lint                 PASS    100.9s
i18n                 PASS     20.6s
line-guard           PASS     21.4s
test-collection      PASS     27.8s
audit                PASS     34.1s
secret               PASS     44.6s
portal-auth-points   PASS     23.5s
kst-guard            PASS     10.8s
error-leak           PASS      6.8s
view-inline          PASS      9.7s
modal-portal         PASS     23.4s
route-params-guard   PASS      4.0s
firebase-ratchet     PASS      9.8s
direct-fetch-ratchet PASS     10.5s
client-secret        PASS     11.6s
typecheck            PASS     73.6s
typecheck:strict     PASS    127.1s
pg                   PASS   1523.3s
ui                   PASS    487.0s
coverage             FAIL    490.1s
build                PASS    552.1s
api-smoke            PASS      0.8s
----------------------------------------
21/22 통과 (1 실패) — FAIL (총 소요시간: 3260.9s)
========================================
```

## 5. [실패한 게이트 세부 로그]
```
========================================
❌ FAIL: coverage
========================================
[stdout]
RUN  v4.1.12 A:/lanes/pgr35-all
      Coverage enabled with v8

 ❯ src/server/analytics/abc.test.ts (3 tests | 1 failed) 20ms
     × Number.MAX_SAFE_INTEGER 금액을 반올림 없이 문자열로 응답 15ms

 Test Files  1 failed | 2059 passed | 1 skipped (2061)
      Tests  1 failed | 12786 passed | 1 skipped (12788)
   Start at  17:38:26
   Duration  482.67s (transform 99.22s, setup 0ms, import 3921.53s, tests 149.70s, environment 105.24s)
[stderr]
Loaded  vitest@4.1.12  and  @vitest/coverage-v8@4.1.10 .
Running mixed versions is not supported and may lead into bugs
Update your dependencies and make sure the versions match.
...

⎯⎯⎯⎯⎯⎯⎯ Failed Tests 1 ⎯⎯⎯⎯⎯⎯⎯

 FAIL  src/server/analytics/abc.test.ts > ABC 금액 정밀도 경계 > Number.MAX_SAFE_INTEGER 금액을 반올림 없이 문자열로 응답
AssertionError: expected [ { product_id: 'product-0', …(5) } ] to deeply equal [ { product_id: 'product-0', …(5) } ]

- Expected
+ Received

@@ -1,8 +1,8 @@
  [
    {
-     "abc_class": "C",
+     "abc_class": "A",
      "cumulative_sales_ratio": 100,
      "margin_rate": 100,
      "product_id": "product-0",
      "product_name": "품목 0",
      "sales_amount": "9007199254740991",

 ❯ src/server/analytics/abc.test.ts:21:26
     19|   it('Number.MAX_SAFE_INTEGER 금액을 반올림 없이 문자열로 응답', async () => {
     20|     const result = await getAbcAnalytics(productClient(['9007199254740…
     21|     expect(result.items).toEqual([{
       |                          ^
     22|       product_id: 'product-0',
     23|       product_name: '품목 0',

⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯[1/1]⎯
```
