---
intent: LANDING-1 — 골격·토큰·모션 안전장치·히어로(대시보드 목업)
risk: medium
owns:
  - "src/app/[lang]/page.tsx"
  - "src/components/landing-v2/LandingV2.tsx"
  - "src/components/landing-v2/landing.css"
  - "src/components/landing-v2/sections/HeroSection.tsx"
  - "src/components/landing-v2/sections/HeroBackground.tsx"
  - "src/components/landing-v2/mockups/DashboardMockup.tsx"
  - "src/components/landing-v2/primitives/**"
  - "src/components/landing-v2/**/*.test.ts*"
  - "src/data/landing/**"
  - "tests/e2e/landing/**"
  - src/locales/ko.json
  - scripts/harness/baseline.json
  - REPORT_LANDING-1.md
verify: NODE_OPTIONS=--max-old-space-size=8192 npx tsc --noEmit -p . && npx eslint --ext .ts,.tsx --max-warnings 0 src/components/landing-v2 src/data/landing "src/app/[lang]/page.tsx" && node scripts/check_i18n.js && node scripts/harness/line-guard.mjs && node scripts/harness/modal-portal-guard.mjs && npx vitest run src/components/landing-v2 src/data/landing && npx playwright test tests/e2e/landing
attempt: 1
prior_failure:
  - "과거 랜딩: 스크롤 진행도 조건부 렌더 → hydration 오류, useState 스크롤 추적 → 버벅임 — 섹션은 전부 처음부터 렌더, 연출은 CSS/IO 클래스만"
  - "line-guard 는 끝 줄바꿈까지 센다 — wc -l 199 이하 / 새 문구 키는 ko.json 에만(D3)"
  - "i18n 검사기는 .tsx 의 >\\s*[^<{]*[가-힣] 를 하드코딩으로 센다 — 문구는 t('landing2.…')"
open:
  - none
design:
  - docs/design/landing-v2/
---

# LANDING-1 — 골격·토큰·모션 안전장치·히어로(대시보드 목업)

## 할 일 (SPEC §1·§2·§3-1·§4·§6·§7)
1. `LandingV2.tsx` 에 섹션 자리 7개를 **처음부터 렌더**(이번 배치는 히어로만 실물, 나머지는 빈 `<section id>` 와 제목만 — 다음 배치가 채움). 기존 `CinematicLandingContent` 는 아직 지우지 말고 `page.tsx` 만 새 컴포넌트로 바꾼다.
2. `landing.css`: SPEC §2 토큰, §4 `.appear` 키프레임·fill-mode both, `data-landing-motion` 페일세이프(인라인 스크립트는 `page.tsx` 에서 `<script>` 로 — CSP nonce 가 있으면 그 방식 따름, 없으면 `next/script` beforeInteractive), reduced-motion·max-height:640 규칙.
3. `primitives/{Appear,ScaledFrame,LandingSlot}.tsx`, `src/data/landing/{assetSlots,claims}.ts`(SPEC §5-1·§6 표 그대로), `claims.test.ts`(근거 경로 존재), `ScaledFrame` 배율 단위시험.
4. `HeroSection` + `HeroBackground`(슬롯 없으면 그라디언트+노이즈) + `DashboardMockup`(ui.md 카드 구성, `예시 화면` 배지).
5. `generateMetadata`·JSON-LD(SPEC §7).
6. `tests/e2e/landing/hero.spec.ts`: 375·1280 가로스크롤 0, reduced-motion 에서 히어로 텍스트 보임, 스크린샷.

## 공통
- `design: docs/design/landing-v2/` 5문서를 먼저 읽는다. 문서와 다르면 문서 기준, 고치지 말고 open 보고.
- 포그라운드만, 하위 에이전트 금지, push·배포 금지, owns 밖 수정 금지. ₩ 금지(원).
- **M 배치 완료 조건:** verify exit 0 + FLOW §1 핵심 경로 중 이 배치 범위 단계를 Playwright 로 주행한 스크린샷(375·1280) 을 REPORT 에 첨부.
- 커밋 `git -c core.hooksPath=/dev/null commit -m "<제목>"`, REPORT_<ID>.md.

커밋 제목: `feat(landing): LANDING-1 랜딩 v2 골격·토큰·모션 안전장치·히어로 대시보드 목업(일반 스크롤)`
