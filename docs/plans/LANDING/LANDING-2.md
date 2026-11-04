---
intent: LANDING-2 — 신뢰 띠·모듈 벤토(미니 목업 8개·스포트라이트)
risk: medium
owns:
  - "src/components/landing-v2/sections/TrustStrip.tsx"
  - "src/components/landing-v2/sections/ModuleBento.tsx"
  - "src/components/landing-v2/mockups/Mini*.tsx"
  - "src/components/landing-v2/primitives/SpotlightCard.tsx"
  - "src/components/landing-v2/primitives/Marquee.tsx"
  - "src/components/landing-v2/LandingV2.tsx"
  - "src/components/landing-v2/landing.css"
  - "src/components/landing-v2/**/*.test.ts*"
  - "src/data/landing/claims.ts"
  - "tests/e2e/landing/**"
  - src/locales/ko.json
  - scripts/harness/baseline.json
  - REPORT_LANDING-2.md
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

# LANDING-2 — 신뢰 띠·모듈 벤토(미니 목업 8개·스포트라이트)

## 할 일 (SPEC §3-2·§3-3)
1. `Marquee`(22s, 트랙 2벌, 호버 정지, reduced-motion 정지) + `TrustStrip`(claims.ts 수치만 — 모듈 수는 메뉴 데이터에서 계산).
2. `SpotlightCard`(pointermove → --spot-x/y, ::before 1px 링 mask-composite exclude, 터치는 고정 링).
3. `ModuleBento` 8칸(기존 `landing.core.m*` 키 재사용) + 미니 목업 8개(순수 CSS, 이미지 0, 각 ≤80줄) + "자세히 보기" → 기존 `LandingDetailModals` 재사용(`ModalPortal`, Esc 닫기, 포커스 복귀).
4. e2e: 벤토 상세 열고 닫기, 768 2열·375 1열, 스크린샷.

## 공통
- `design: docs/design/landing-v2/` 5문서를 먼저 읽는다. 문서와 다르면 문서 기준, 고치지 말고 open 보고.
- 포그라운드만, 하위 에이전트 금지, push·배포 금지, owns 밖 수정 금지. ₩ 금지(원).
- **M 배치 완료 조건:** verify exit 0 + FLOW §1 핵심 경로 중 이 배치 범위 단계를 Playwright 로 주행한 스크린샷(375·1280) 을 REPORT 에 첨부.
- 커밋 `git -c core.hooksPath=/dev/null commit -m "<제목>"`, REPORT_<ID>.md.

커밋 제목: `feat(landing): LANDING-2 신뢰 띠 마퀴·모듈 벤토(CSS 미니 목업 8개·스포트라이트 테두리·상세 모달 재사용)`
