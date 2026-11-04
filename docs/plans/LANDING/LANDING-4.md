---
intent: LANDING-4 — 재료 슬롯 매니페스트·미니맥스 스크립트·구 랜딩 삭제·성능 검증
risk: medium
owns:
  - "scripts/landing/**"
  - "src/data/landing/**"
  - "src/components/landing-v2/primitives/LandingSlot.tsx"
  - "src/components/landing-v2/sections/HeroBackground.tsx"
  - "package.json"
  - "public/landing/.gitkeep"
  - "src/app/[lang]/components/CinematicLandingContent.tsx"
  - "src/app/[lang]/landing/**"
  - "tests/e2e/landing/**"
  - src/locales/ko.json
  - scripts/harness/baseline.json
  - REPORT_LANDING-4.md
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

# LANDING-4 — 재료 슬롯 매니페스트·미니맥스 스크립트·구 랜딩 삭제·성능 검증

## 할 일 (SPEC §5·§9, PLAN_ABC §5)
1. `scripts/landing/build-slot-manifest.mjs` → `src/data/landing/slotManifest.generated.ts`, `package.json` `prebuild` 연결. `LandingSlot` 이 manifest 기준으로 영상/이미지/fallback 결정. `public/landing/.gitkeep`.
2. `scripts/landing/generate-assets.mjs --slot <id> [--dry-run]`: `.env.local` 의 `MINIMAX_API_KEY` 없으면 안내 후 종료(exit 0), 프롬프트 = 슬롯 생성 의도 + 공통 네거티브, 결과 규격 검사(maxBytes 초과 실패), **키·응답 원문 로그 금지**. `--dry-run` 은 보낼 프롬프트만 출력. 단위시험은 dry-run 과 규격 검사만(네트워크 금지).
3. 히어로 영상 루프: rAF 크로스페이드(SPEC §3-1) — 영상 슬롯 있을 때만 동작.
4. 구 랜딩 삭제: `CinematicLandingContent.tsx`, `src/app/[lang]/landing/*` — 삭제 전 `grep -rn` 사용처 0 확인. `public/images/*.mp4` 등 구 랜딩 전용 재료는 **삭제하지 말고** 목록만 REPORT(사장님 확인 후).
5. Lighthouse(Playwright + lighthouse 또는 `@playwright/test` 의 성능 측정)로 PRD §5 예산 측정 — 결과 수치 REPORT. 예산 초과 시 원인과 수치만 적고 open.

## 공통
- `design: docs/design/landing-v2/` 5문서를 먼저 읽는다. 문서와 다르면 문서 기준, 고치지 말고 open 보고.
- 포그라운드만, 하위 에이전트 금지, push·배포 금지, owns 밖 수정 금지. ₩ 금지(원).
- **M 배치 완료 조건:** verify exit 0 + FLOW §1 핵심 경로 중 이 배치 범위 단계를 Playwright 로 주행한 스크린샷(375·1280) 을 REPORT 에 첨부.
- 커밋 `git -c core.hooksPath=/dev/null commit -m "<제목>"`, REPORT_<ID>.md.

커밋 제목: `feat(landing): LANDING-4 재료 슬롯 매니페스트·미니맥스 로컬 생성 스크립트·영상 크로스페이드·구 랜딩 정리·성능 측정`
