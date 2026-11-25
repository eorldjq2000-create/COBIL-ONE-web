# REPORT_PGR94-PUSH (15차)

## 1. 실행 결과 요약
- **상태**: FAIL (pre-push 하네스 `ui` 게이트 실패로 push 거부됨, 재시도하지 않고 중단)
- **실패한 게이트**: `ui` (`21/22` 통과, `1` 실패, 총 소요시간 `3144.4s`)
- **실패한 시험 파일**: `src/app/[lang]/mobile/approval/__tests__/mobileApprovalV2.ui.test.tsx` (4 tests | 4 failed)
  - `should load mobile approval list via v2 inbox and act via v2 act` (1041ms)
  - `도장 승인도 업로드 후 act 본문에 signature_file_id 가 전달되어야 함` (1017ms)
  - `반려 시 signature_file_id 없고 comment 가 포함되어야 함` (1007ms)
  - `승인 재시도 시 두 act 요청의 Idempotency-Key 는 동일해야 함` (1021ms)

## 2. verify 결과
- **종료 코드**: `1` (`HEAD !== origin/main`)
- **`git rev-parse HEAD`**: `428dd53472be709b2800415df6f666541b12ef48`
- **`git log -1 --format=%H origin/main`**: `c7706f73edc91a87cc8f0b8f1eb86af4d61670e4`

## 3. 하네스 결과 요약표
```text
========================================
              하네스 결과 요약           
========================================
게이트                  결과      소요
----------------------------------------
lint                 PASS     58.0s
i18n                 PASS     17.1s
line-guard           PASS     17.5s
test-collection      PASS     20.5s
audit                PASS     19.5s
secret               PASS     18.2s
portal-auth-points   PASS     18.4s
kst-guard            PASS     11.9s
error-leak           PASS      7.2s
view-inline          PASS     10.4s
modal-portal         PASS      9.7s
route-params-guard   PASS      3.2s
firebase-ratchet     PASS     11.3s
direct-fetch-ratchet PASS     11.5s
client-secret        PASS     11.4s
typecheck            PASS     33.5s
typecheck:strict     PASS     23.0s
pg                   PASS    1558.6s
ui                   FAIL    484.1s
coverage             PASS    496.7s
build                PASS    539.4s
api-smoke            PASS      0.9s
----------------------------------------
21/22 통과 (1 실패) — FAIL (총 소요시간: 3144.4s)
========================================
```

## 4. [실패한 게이트 세부 로그]
```text
========================================
❌ FAIL: ui
========================================
[stdout]
RUN  v4.1.12 A:/lanes/pgr35-all

 ❯ src/app/[lang]/mobile/approval/__tests__/mobileApprovalV2.ui.test.tsx (4 tests | 4 failed) 4088ms
     × should load mobile approval list via v2 inbox and act via v2 act 1041ms
     × 도장 승인도 업로드 후 act 본문에 signature_file_id 가 전달되어야 함 1017ms
     × 반려 시 signature_file_id 없고 comment 가 포함되어야 함 1007ms
     × 승인 재시도 시 두 act 요청의 Idempotency-Key 는 동일해야 함 1021ms

 Test Files  1 failed | 195 passed (196)
      Tests  4 failed | 672 passed (676)
   Start at  13:10:13
   Duration  481.47s (transform 9.73s, setup 0ms, import 121.75s, tests 34.21s, environment 279.24s)
```

## 5. push 명령 출력 마지막 20줄
```text
              class="h-3 bg-neutral-800 rounded w-1/3"
            />
          </div>
        </div>
      </div>
    </div>
  </div>
</body>
 ❯ waitForWrapper node_modules/@testing-library/dom/dist/wait-for.js:163:27
 ❯ node_modules/@testing-library/dom/dist/query-helpers.js:86:33
 ❯ src/app/[lang]/mobile/approval/__tests__/mobileApprovalV2.ui.test.tsx:156:31
    154|
    155|     render(<MobileApprovalContent />);
    156|     const card = await screen.findByText('재시도 테스트');
       |                               ^
    157|     fireEvent.click(card);
    158|

⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯[4/4]⎯
husky - pre-push script failed (code 1)
error: failed to push some refs to 'https://github.com/eorldjq2000-create/COBIL-ONE.git'
```
