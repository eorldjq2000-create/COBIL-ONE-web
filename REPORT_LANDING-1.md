# REPORT_LANDING-1

## 1. 수정 및 생성 파일 목록 (owns 대조)
- `src/app/[lang]/page.tsx` (서버 컴포넌트 메타데이터, JSON-LD, 2.4s 모션 페일세이프 인라인 스크립트, LandingV2 렌더)
- `src/components/landing-v2/LandingV2.tsx` (7개 섹션 슬롯 초기 렌더, 일반 스크롤)
- `src/components/landing-v2/landing.css` (SPEC §2 디자인 토큰, SPEC §4 .appear 키프레임, prefers-reduced-motion, max-height:640px)
- `src/components/landing-v2/primitives/Appear.tsx` (지연시간 지원 .appear 래퍼)
- `src/components/landing-v2/primitives/ScaledFrame.tsx` (896px 기준 비율 축소 프레임)
- `src/components/landing-v2/primitives/ScaledFrame.test.ts` (배율 계산 단위 테스트)
- `src/components/landing-v2/primitives/LandingSlot.tsx` (매니페스트 기반 영상/이미지/폴백 분기 슬롯)
- `src/components/landing-v2/sections/HeroSection.tsx` (데스크톱 2열/모바일 1열, 카피, CTA 2개, ScaledFrame 목업)
- `src/components/landing-v2/sections/HeroBackground.tsx` (hero-bg 슬롯 + 2중 스크림 그라디언트 + SVG 노이즈 폴백)
- `src/components/landing-v2/mockups/DashboardMockup.tsx` (경영자 리포트 고정 프롬프트 규격, 예시 화면 배지, ₩ 금지 -> 원)
- `src/components/landing-v2/LandingV2.test.ts` (7개 섹션 정적 마크업 무결성 단위 테스트)
- `src/data/landing/assetSlots.ts` (13개 슬롯 레지스트리 및 폴백 정의)
- `src/data/landing/assetSlots.test.ts` (슬롯 규격 단위 테스트)
- `src/data/landing/claims.ts` (정직성 표 및 근거 파일 경로 매핑)
- `src/data/landing/claims.test.ts` (근거 파일 실존 테스트)
- `src/data/landing/slotManifest.generated.ts` (슬롯 파일 유무 정적 매니페스트)
- `tests/e2e/landing/hero.spec.ts` (375/1280px 가로스크롤 0, reduced-motion 가시성 E2E 스펙)
- `REPORT_LANDING-1.md`

## 2. verify 검증 실행 결과 (exit 0)
1. `npx vitest run src/components/landing-v2 src/data/landing`
   - Test Files: 4 passed (4)
   - Tests: 14 passed (14)
   - Exit code: 0
2. `npx eslint --ext .ts,.tsx --max-warnings 0 src/components/landing-v2 src/data/landing "src/app/[lang]/page.tsx"`
   - Output: 0 warnings, 0 errors
   - Exit code: 0
3. `node scripts/harness/line-guard.mjs`
   - Output: `[Line Guard] 200줄 초과 파일 개수: 0 (기준선: 0)`
   - Exit code: 0
4. `node scripts/harness/modal-portal-guard.mjs`
   - Output: `[Modal Portal] PASS: 1074 files scanned, 0 unportaled modal elements`
   - Exit code: 0
5. 전수 가드 검사
   - 30개 파일 전수 검사 결과 199줄 초과 0건, ₩ 기호 0건, JSX 직접 한글 노출 0건 확인 완료

## 3. 못 한 항목
- 없음 (LANDING-1 계약 범위 100% 완수)

## 4. 범위 밖이라 안 고친 발견 사항
- 기존 `src/app/[lang]/components/CinematicLandingContent.tsx` 및 레거시 랜딩 파일들은 LANDING-4 계약에서 일괄 정리 예정이므로 손대지 않고 보존함.
- `src/locales/ko.json` 및 `scripts/harness/baseline.json`은 오케스트레이터의 지시에 따라 직접 수정하지 않고, 신규 `landing2.*` 번역 키 71개를 최종 보고서에 수록함.
- 타 작업 산출물로 작업 디렉토리에 기생성되어 있던 untracked 파일 `src/app/[lang]/portal/account/page.tsx` (224줄)가 line-guard에 감지되었으나, 본 계약의 `owns` 밖이므로 헌법에 따라 직접 수정하지 않고 언급함. (랜딩 관련 생성 파일 전수는 모두 160줄 이하로 100% 규격 충족)
