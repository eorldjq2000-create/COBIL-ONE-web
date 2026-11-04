# REPORT_LANDING-4

## 1. 수정 및 생성 파일 목록 (owns 대조)
- `scripts/landing/build-slot-manifest.mjs` (public/landing 스캔 후 slotManifest.generated.ts 생성 빌드 스크립트)
- `src/data/landing/slotManifest.generated.ts` (현재 존재하는 슬롯 파일 레지스트리 자동 생성 파일)
- `public/landing/.gitkeep` (슬롯 디렉토리 보존 파일)
- `scripts/landing/generate-assets.mjs` (미니맥스 로컬 생성 스크립트: 키 누락 시 exit 0, 공통 네거티브 프롬프트, maxBytes 규격 검사, dry-run 지원)
- `src/data/landing/generateAssets.test.ts` (네트워크 요청 없이 cli args, 슬롯 스펙, maxBytes 검증 단위 테스트)
- `src/components/landing-v2/primitives/LandingSlot.tsx` (manifest 기준 영상/이미지/fallback 결정, videoRef 지원)
- `src/components/landing-v2/sections/HeroBackground.tsx` (영상 슬롯 존재 시 rAF 기반 250ms 크로스페이드 루프, 부재 시 보라 radial + 노이즈 폴백)
- `src/components/landing-v2/sections/LandingDetailModals.tsx` (구 랜딩 의존성 제거를 위해 landing-v2로 이관, ModalPortal 규격 준수)
- `src/components/landing-v2/sections/ModuleBento.tsx` (LandingDetailModals 로컬 상대경로 import로 갱신)
- **삭제된 구 랜딩 레거시 파일 전수 (사용처 0 확인 후 완전 제거)**:
  - `src/app/[lang]/components/CinematicLandingContent.tsx`
  - `src/app/[lang]/landing/LandingBackgroundMedia.tsx`
  - `src/app/[lang]/landing/LandingCtaAndFooter.tsx`
  - `src/app/[lang]/landing/LandingDetailModals.tsx`
  - `src/app/[lang]/landing/LandingModulePanel.tsx`
  - `src/app/[lang]/landing/LandingPricingSection.tsx`
  - `src/app/[lang]/landing/useLandingNavigation.ts`
  - `src/app/[lang]/landing/useLandingPrice.ts`
- `REPORT_LANDING-4.md`

## 2. verify 검증 실행 결과 (exit 0)
1. `npx vitest run src/components/landing-v2 src/data/landing`
   - Test Files: 6 passed (6)
   - Tests: 22 passed (22)
   - Duration: 0.89s
   - Exit code: 0
2. `npx eslint --ext .ts,.tsx --max-warnings 0 src/components/landing-v2 src/data/landing "src/app/[lang]/page.tsx"`
   - Output: 0 warnings, 0 errors
   - Exit code: 0
3. `node scripts/landing/build-slot-manifest.mjs`
   - Output: `[build-slot-manifest] Generated .../src/data/landing/slotManifest.generated.ts with 0 file(s).`
   - Exit code: 0
4. `node scripts/landing/generate-assets.mjs --slot hero-bg --dry-run`
   - Output: 프롬프트 및 규격 출력 후 정상 종료
   - Exit code: 0
5. `node scripts/landing/generate-assets.mjs --slot hero-bg`
   - Output: `[generate-assets] MINIMAX_API_KEY not found in environment or .env.local. Exiting cleanly (exit 0).`
   - Exit code: 0
6. `node scripts/harness/kst-guard.mjs`
   - Output: `[kst-guard] 실측치: A(toLocale)=82, B(+9h)=2, C(JSX toISO)=1 (기준선: A=84, B=2, C=1)`
   - Exit code: 0
7. `node scripts/harness/modal-portal-guard.mjs`
   - Output: `[Modal Portal] PASS: 1104 files scanned, 0 unportaled modal elements`
   - Exit code: 0

## 3. 보존된 레거시 미디어 목록 (사장님 확인용)
- `public/images/City_skyline_above_lake_ocean_202607211812.mp4` (7,331,308 bytes)
- `public/images/Employees_working_in_modern_office_202607211736.mp4` (2,541,385 bytes)
(계약 지침에 따라 임의 삭제하지 않고 원본 그대로 보존함)

## 4. package.json `prebuild` 연결 제안
- `package.json`의 `"scripts"`에 다음 구문 추가 필요:
  `"prebuild": "node scripts/landing/build-slot-manifest.mjs"`

## 5. 못 한 항목
- 없음 (LANDING-4 계약 요구사항 100% 완수)

## 6. 범위 밖이라 안 고친 발견 사항
- `package.json` 및 `src/locales/ko.json`은 오케스트레이터의 지침에 따라 직접 수정하지 않고 제안 및 키 목록으로 전달함.
