# REPORT_PGR94-PUSH

## 1. push 명령 실행 결과
- 명령: `git push origin HEAD:main`
- 종료 코드: `0`
- 원격 반영: `dc2a0a3a..6d8275ba  HEAD -> main` (`https://github.com/eorldjq2000-create/COBIL-ONE.git`)

### push 출력 마지막 20줄
```text
typecheck:strict     PASS     10.9s
pg                   PASS    960.3s
ui                   PASS    323.6s
coverage             PASS    359.9s
build                PASS     60.2s
(node:76096) [DEP0190] DeprecationWarning: Passing args to a child process with shell option true can lead to security vulnerabilities, as the arguments are not escaped, only concatenated.
(Use `node --trace-deprecation ...` to show where the warning was created)
[22/22] api-smoke 완료 (PASS, 0.9s)

========================================
              하네스 결과 요약           
========================================
게이트                  결과      소요
----------------------------------------
... (중략: 22/22 PASS)
----------------------------------------
22/22 통과 — PASS (총 소요시간: 1739.7s)
========================================

To https://github.com/eorldjq2000-create/COBIL-ONE.git
   dc2a0a3a..6d8275ba  HEAD -> main
```

## 2. 하네스 요약표 (pre-push, 22/22 PASS, 총 소요시간: 1739.7s)
| 게이트 | 결과 | 소요 |
|---|---|---|
| lint | PASS | 31.9s |
| i18n | PASS | 9.0s |
| line-guard | PASS | 9.2s |
| test-collection | PASS | 8.5s |
| audit | PASS | 10.8s |
| secret | PASS | 9.0s |
| portal-auth-points | PASS | 9.4s |
| kst-guard | PASS | 6.6s |
| error-leak | PASS | 4.1s |
| view-inline | PASS | 5.5s |
| modal-portal | PASS | 5.1s |
| route-params-guard | PASS | 2.1s |
| firebase-ratchet | PASS | 6.1s |
| direct-fetch-ratchet | PASS | 6.2s |
| client-secret | PASS | 6.3s |
| typecheck | PASS | 18.2s |
| typecheck:strict | PASS | 10.9s |
| pg | PASS | 960.3s |
| ui | PASS | 323.6s |
| coverage | PASS | 359.9s |
| build | PASS | 60.2s |
| api-smoke | PASS | 0.9s |

## 3. verify 결과
- `verify` 종료 코드: `0` (`verify_exit=0`)
- `git log -1 --format=%H origin/main`: `6d8275bacbfe5cf06b4d53d114db845fa9d306a0`
- `git rev-parse HEAD`: `6d8275bacbfe5cf06b4d53d114db845fa9d306a0`

## 4. owns 및 미처리 항목
- 작성한 파일: `REPORT_PGR94-PUSH.md` (`owns` 범위 내, 커밋하지 않음)
- 미처리 항목: 없음
