---
intent: ADM-H1 — 관리자 하네스에 lint·secret·error-leak 게이트 추가
risk: medium
owns:
  - "scripts/harness.mjs"
  - "scripts/harness/**"
  - "package.json"
  - ".eslintrc*"
  - "eslint.config.*"
  - REPORT_ADM-H1.md
verify: NODE_OPTIONS=--max-old-space-size=8192 npm run harness
attempt: 1
prior_failure:
  - "18개 병렬 하네스·next build 는 기본 힙에서 OOM — NODE_OPTIONS=--max-old-space-size=8192"
  - "line-guard 는 끝 줄바꿈까지 센다 — wc -l 199 이하"
  - "firestore.rules·firestore.indexes.json·usagePricingLimits.ts 는 MY-DB 사본과 같아야 한다(parity 게이트). 한쪽만 고치지 마라"
open:
  - none
---

# ADM-H1 — 관리자 하네스에 lint·secret·error-leak 게이트 추가

## 근거
관리자 하네스 게이트 9개: typecheck·line-guard·audit·test·coverage·build·rules-parity·indexes-parity·kst-guard. 고객앱(18개)에 있는 **lint, secret-guard, error-leak-guard** 가 없다. 금고 기록: 하드코딩 키가 커밋된 원인이 시크릿 스캔 부재.

## 할 일
1. MY-DB 의 `scripts/harness/secret-guard.mjs`, `scripts/harness/error-leak-guard.mjs`(+baseline json) 를 복사해 관리자 경로에 맞게 조정. 현재 값으로 기준선을 잡는다(소급 수정 없음).
2. lint: 관리자에 ESLint 설정이 없으면 MY-DB `.eslintrc.json` 의 규칙만 가져와 `npm run lint`(경고 0) — 현재 위반이 많으면 **그 수를 래칫 기준선으로** 두고 늘어나는 것만 차단하는 방식으로(가드 스크립트가 위반 수를 세게).
3. `scripts/harness.mjs` 에 3개 게이트 추가, verify exit 0.

## 공통
- **실행 위치: COBIL-admin 저장소.** 이 파일을 COBIL-admin 의 `PLAN.md` 로 복사해 실행.
- 포그라운드만. 하위 에이전트 금지. push·배포 금지(사장님 확인 후). owns 밖 수정 금지.
- 래칫(`scripts/harness/baseline.json`)은 낮추기만.
- 커밋 `git -c core.hooksPath=/dev/null commit -m "<제목>"`, REPORT_<ID>.md 에 수정 파일·verify 끝 10줄·못 한 것·발견했으나 안 고친 것.

커밋 제목: `chore(harness): ADM-H1 관리자 하네스에 lint·secret·error-leak 래칫 게이트 추가`
