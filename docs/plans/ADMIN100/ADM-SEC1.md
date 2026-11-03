---
intent: ADM-SEC1 — 관리자 앱 Next.js 원격 코드 실행 취약점 등 보안 업데이트
risk: high
owns:
  - "package.json"
  - "package-lock.json"
  - "scripts/harness/baseline.json"
  - REPORT_ADM-SEC1.md
verify: NODE_OPTIONS=--max-old-space-size=8192 npm run harness
attempt: 1
prior_failure:
  - "18개 병렬 하네스·next build 는 기본 힙에서 OOM — NODE_OPTIONS=--max-old-space-size=8192"
  - "line-guard 는 끝 줄바꿈까지 센다 — wc -l 199 이하"
  - "firestore.rules·firestore.indexes.json·usagePricingLimits.ts 는 MY-DB 사본과 같아야 한다(parity 게이트). 한쪽만 고치지 마라"
open:
  - none
---

# ADM-SEC1 — 관리자 앱 Next.js 원격 코드 실행 취약점 등 보안 업데이트

## 근거
`package-lock.json` 의 next = **16.3.8** — npm audit: "Next.js: Unauthenticated Remote Code Execution in Image Optimization API when SVG files are used (>=16.0.0 <=16.4.0)" 외 critical/high. 고객앱은 f687151 에서 `npm audit fix` 로 16.4.4.

## 할 일
1. `npm audit --json` 결과 요약(전후)을 REPORT 에.
2. `npm audit fix` (**`--force` 금지**). 메이저가 바뀌는 항목이 남으면 고치지 말고 목록만.
3. `next.config.ts` 의 `images` 설정이 SVG 를 허용하는지(`dangerouslyAllowSVG`) 확인해 REPORT 에 적는다.
4. verify exit 0. audit 기준선(critical/high 0)은 그대로.

## 공통
- **실행 위치: COBIL-admin 저장소.** 이 파일을 COBIL-admin 의 `PLAN.md` 로 복사해 실행.
- 포그라운드만. 하위 에이전트 금지. push·배포 금지(사장님 확인 후). owns 밖 수정 금지.
- 래칫(`scripts/harness/baseline.json`)은 낮추기만.
- 커밋 `git -c core.hooksPath=/dev/null commit -m "<제목>"`, REPORT_<ID>.md 에 수정 파일·verify 끝 10줄·못 한 것·발견했으나 안 고친 것.

커밋 제목: `fix(security): ADM-SEC1 관리자 앱 npm audit fix — Next.js 이미지 최적화 RCE 등 critical/high 해소`
