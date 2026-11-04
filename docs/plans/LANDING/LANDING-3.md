---
intent: LANDING-3 — 업무 흐름·보안·요금·최종 CTA·푸터
risk: medium
owns:
  - "src/components/landing-v2/sections/FlowSection.tsx"
  - "src/components/landing-v2/sections/SecuritySection.tsx"
  - "src/components/landing-v2/sections/PricingSection.tsx"
  - "src/components/landing-v2/sections/FinalCtaFooter.tsx"
  - "src/components/landing-v2/LandingV2.tsx"
  - "src/components/landing-v2/landing.css"
  - "src/components/landing-v2/**/*.test.ts*"
  - "tests/e2e/landing/**"
  - src/locales/ko.json
  - scripts/harness/baseline.json
  - REPORT_LANDING-3.md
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

# LANDING-3 — 업무 흐름·보안·요금·최종 CTA·푸터

## 할 일 (SPEC §3-4~§3-7)
1. `FlowSection`: 5단계, `animation-timeline: view()` + IO 폴백(.is-in 1회, React state 금지), `@property --border-angle` 테두리. 세금계산서 단계 문구는 기능 플래그(팝빌 연동 상태를 읽는 기존 훅/공개 API — grep `taxInvoiceEnabled` 로 찾아 재사용, 없으면 꺼짐 문구 고정 + REPORT open).
2. `SecuritySection`: 5칸, 문구는 `src/lib/legal/dpaText.ts` 부속서 3 과 같은 사실만.
3. `PricingSection`(`id="pricing"`): `useLandingPrice` 재사용, 기존 `LandingPricingSection` 플랜 항목 그대로, SpotlightCard.
4. `FinalCtaFooter`: liquid-glass CTA, 점 패턴 드리프트 18s, 워드마크 clamp(58px,11.1vw,214px), `businessInfo.ts` 사업자 정보·약관 링크.
5. e2e: FLOW §1 전체 7단계 주행 스크린샷(375·1280), 요금 값 표시, `/register` 이동.

## 공통
- `design: docs/design/landing-v2/` 5문서를 먼저 읽는다. 문서와 다르면 문서 기준, 고치지 말고 open 보고.
- 포그라운드만, 하위 에이전트 금지, push·배포 금지, owns 밖 수정 금지. ₩ 금지(원).
- **M 배치 완료 조건:** verify exit 0 + FLOW §1 핵심 경로 중 이 배치 범위 단계를 Playwright 로 주행한 스크린샷(375·1280) 을 REPORT 에 첨부.
- 커밋 `git -c core.hooksPath=/dev/null commit -m "<제목>"`, REPORT_<ID>.md.

커밋 제목: `feat(landing): LANDING-3 업무 흐름(스크롤 타임라인)·보안·요금·최종 CTA·워드마크 푸터`
