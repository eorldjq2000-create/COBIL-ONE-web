# REPORT_PGR94-PUSH

## 1. 작업 요약
- 대상 브랜치: `rebuild/pgr35-all` (`HEAD`) → `origin/main`
- 실행 명령: `git push origin HEAD:main`
- 결과: **PASS** (exit code `0`, `c62440da..a5dd5fba  HEAD -> main`)
- `REPORT_PGR94-PUSH.md`는 커밋하지 않음 (`HEAD`와 `origin/main` 일치 유지).

## 2. `git push origin HEAD:main` 출력 마지막 20줄
```
typecheck            PASS     72.0s
typecheck:strict     PASS     13.1s
pg                   PASS    1167.2s
ui                   PASS    309.1s
coverage             PASS    311.6s
build                PASS     57.9s
api-smoke            PASS      0.7s
----------------------------------------
22/22 통과 — PASS (총 소요시간: 1936.6s)
========================================

To https://github.com/eorldjq2000-create/COBIL-ONE.git
   c62440da..a5dd5fba  HEAD -> main
```

## 3. pre-push 하네스 요약표 (`npm run harness`)
| 게이트 | 결과 | 소요 |
|---|---|---|
| lint | PASS | 41.4s |
| i18n | PASS | 10.7s |
| line-guard | PASS | 11.7s |
| test-collection | PASS | 9.8s |
| audit | PASS | 22.5s |
| secret | PASS | 11.0s |
| portal-auth-points | PASS | 11.4s |
| kst-guard | PASS | 8.0s |
| error-leak | PASS | 4.8s |
| view-inline | PASS | 6.6s |
| modal-portal | PASS | 5.8s |
| route-params-guard | PASS | 2.5s |
| firebase-ratchet | PASS | 7.4s |
| direct-fetch-ratchet | PASS | 7.3s |
| client-secret | PASS | 7.5s |
| typecheck | PASS | 72.0s |
| typecheck:strict | PASS | 13.1s |
| pg | PASS | 1167.2s |
| ui | PASS | 309.1s |
| coverage | PASS | 311.6s |
| build | PASS | 57.9s |
| api-smoke | PASS | 0.7s |

- **총계**: 22/22 통과 — **PASS** (총 소요시간: `1936.6s`)

## 4. verify 결과
- 명령: `git fetch origin; if ($?) { node -e "const c=require('child_process');const h=c.execSync('git rev-parse HEAD').toString().trim();const m=c.execSync('git rev-parse origin/main').toString().trim();console.log('HEAD:', h);console.log('origin/main:', m);process.exit(h===m?0:1)" }`
- 종료 코드: `0`
- `git rev-parse HEAD`: `a5dd5fba04aba52fee45f088a3de6134721707a0`
- `git log -1 --format=%H origin/main`: `a5dd5fba04aba52fee45f088a3de6134721707a0`
