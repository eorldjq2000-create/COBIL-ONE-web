# 랜딩 v2 — SPEC (기능 명세)

> PRD·PLAN_ABC 와 함께 읽는다. 상수는 금고 코퍼스 원문(`second-brain/1. Projects/COBIL/05_COBIL-Web/참고_프롬프트_원문/`)에서 그대로 가져왔다(출처 표기).

## 1. 라우트·파일 구조 (각 파일 wc -l ≤ 199)
| 파일 | 역할 |
|---|---|
| `src/app/[lang]/page.tsx` | 서버 컴포넌트. 메타·JSON-LD, `<LandingV2 />` 렌더 |
| `src/components/landing-v2/LandingV2.tsx` | 섹션 7개를 **처음부터 전부 렌더**(조건부 렌더 금지) |
| `src/components/landing-v2/landing.css` | 토큰·키프레임·`.appear` 안전장치(§4) |
| `…/sections/HeroSection.tsx` | 헤드라인·CTA 2개 + `<HeroBackground/>` + `<DashboardMockup/>` |
| `…/sections/TrustStrip.tsx` | 실제 수치 마퀴 |
| `…/sections/ModuleBento.tsx` | 8칸 벤토 + 칸별 미니 목업 |
| `…/sections/FlowSection.tsx` | 견적→수주→출하→세금계산서→수금 단계 |
| `…/sections/SecuritySection.tsx` | 실제 보안 항목 5개 |
| `…/sections/PricingSection.tsx` | 기존 `useLandingPrice` 재사용 |
| `…/sections/FinalCtaFooter.tsx` | 최종 CTA + 사업자정보 + 워드마크 푸터 |
| `…/mockups/DashboardMockup.tsx` | 경영자 리포트 목업(§3-1) |
| `…/mockups/Mini{Inventory,Scm,Mes,Sales,Finance,Hr,Approval,Ai}.tsx` | 벤토 칸 미니 목업 8개(각 ≤ 80줄) |
| `…/primitives/{SpotlightCard,Marquee,Appear,LandingSlot,ScaledFrame}.tsx` | 재사용 부품 |
| `src/data/landing/assetSlots.ts` | 재료 슬롯 레지스트리(§5) |
| `src/data/landing/claims.ts` | 화면에 쓰는 수치·기능 문구와 그 근거 경로(§6) |
| `scripts/landing/generate-assets.mjs` | 미니맥스 로컬 생성 스크립트(§5-3) |
| 삭제 | `src/app/[lang]/components/CinematicLandingContent.tsx`, `src/app/[lang]/landing/*`(LANDING-4 에서, 사용처 0 확인 후) |

## 2. 공통 토큰 (`landing.css` `:root[data-landing]`)
| 토큰 | 값 | 출처 |
|---|---|---|
| `--l-bg` / `--l-bg-2` | `#05040a` / `#0d0b17` | 다크 기본(코빌 보라 근접 — [[Datacore Booking]] `#7b39fc` 계열) |
| `--l-accent` | `#7b39fc` | 같음 |
| `--l-text` / `--l-dim` / `--l-line` | `#f4f2ff` / `rgba(244,242,255,.62)` / `rgba(255,255,255,.08)` | [[Signal ID]] 토큰 구조 |
| `--l-ease` | `cubic-bezier(0.16,1,0.3,1)` | [[Agent Wave]]·[[Signal ID]] |
| `--l-ease-up` | `cubic-bezier(0.22,1,0.36,1)` | [[SaaS Value]]·[[Rocket CTA]] |
| 유리 | `backdrop-filter: blur(20px) saturate(140%)` + inset 하이라이트 | [[Rocket CTA]] liquid-glass |
| 폰트 | 기존 `font-sans`(`var(--font-chosungu)` → Pretendard) | `tailwind.config.js:11-12` |
| 라이트 모드 | 랜딩은 다크 고정(마케팅 화면). 시스템 라이트여도 다크 | 결정 — REVIEW §3 |

## 3. 섹션 명세
### 3-1. 히어로
- 레이아웃: 데스크톱 2열(좌 45% 카피 / 우 55% 목업), 모바일 1열(카피 → 목업, 목업은 `ScaledFrame`).
- 카피: 배지(실제 기능 1개) → H1 2줄 → 서브 1줄 → CTA 2개(`무료로 시작하기` → `/[lang]/register`, `요금 보기` → `#pricing`). 문구는 WIREFRAME §1.
- 배경 `<HeroBackground/>`: `LandingSlot id="hero-bg"`(영상) 있으면 영상 + 2겹 스크림(가로 `linear-gradient(90deg, var(--l-bg) 0%, transparent 60%)` + 세로 `to top`), 없으면 `radial-gradient(120% 80% at 70% 20%, rgba(123,57,252,.35), transparent 60%)` + SVG feTurbulence 노이즈(opacity .06) — [[Email Landing Page]] 노이즈 필터. 영상 루프 이음새는 rAF 크로스페이드(종료 0.55s 전 250ms 페이드아웃, `fadingOutRef` 로 재발화 차단) — [[Transform Data]].
- `DashboardMockup`: `ui.md` 모바일 표준 프롬프트 카드 구성 그대로 — 헤더 "DASHBOARD / 경영자 리포트 / 본사 ▼", 히어로 카드 "스마트 회계 & 세무 · 당월 누적 매출액 1,245,000,000 원"(**예시 표기 `예시 화면` 배지 필수**), 4카드(스마트 영업 & 수주 / 스마트 창고 & 재고 / MES 생산 & BOM / 스마트 결재 라인), 실시간 생산 진행바. ₩ 금지.
- `ScaledFrame`: 설계폭 896px 고정 → `ResizeObserver` 로 `scale = min(1, 부모폭/896)`, 외곽 높이 = `inner.offsetHeight * scale` — [[SaaS Value]] ScaledDashboard.
- 진입 안무: 배지 0ms → H1 120ms → 서브 260ms → CTA 400ms → 목업 패널 460ms(panel-settle) → 차트 620ms(chart-unmask). 지속 700ms, `--l-ease-up` — [[SaaS Value]] 지연값·[[Task Engine]] 키프레임 이름.

### 3-2. 신뢰 띠 (`TrustStrip`)
- 항목은 `claims.ts` 의 수치만: 모듈 수(메뉴 데이터 실계산), 4개 언어(번역 완료 전엔 "한국어 우선" 표기 — I18N-FINAL 뒤 4개 언어), 오프라인 PWA, 2단계 인증 서버 강제, 매일 백업.
- 마퀴 22s linear infinite, 트랙 2벌 복제, 호버 시 일시정지, reduced-motion 이면 정지 + 줄바꿈 나열 — [[USD Halo]].

### 3-3. 모듈 벤토 (`ModuleBento`)
- 8칸 = `src/data/landingModules*` 의 8개(창고·재고 / SCM / MES / 영업·수주 / 회계·재무 / 인사·급여 / 전자결재 / 경영분석·AI). 데스크톱 4열·큰 칸 2개(0·3번 2×2), 태블릿 2열, 모바일 1열.
- 칸: 제목·설명(기존 `landing.core.m*` 키 재사용) + 미니 목업 + "자세히" 버튼(기존 상세 모달 `LandingDetailModals` 내용 재사용, `ModalPortal`).
- `SpotlightCard`: `pointermove` → `--spot-x/--spot-y` 갱신, `::before` 1px 링 `mask-composite: exclude` + `radial-gradient(circle var(--size,240px) at var(--spot-x) var(--spot-y), rgba(123,57,252,.55), transparent 70%)` — [[Rocket Pricing]]. 터치 기기는 링 고정 표시.

### 3-4. 업무 흐름 (`FlowSection`)
- 5단계 가로(모바일 세로) 타임라인: 견적 → 수주 → 출하·거래명세서 → 세금계산서 → 수금·전표. 각 단계에 실제 화면 경로 근거(`claims.ts`).
- 스크롤 연출: `animation-timeline: view(); animation-range: entry 10% cover 40%` 로 단계 점등. 미지원 브라우저는 IntersectionObserver 가 `.is-in` 1회 부여(React state 금지). 회전 테두리 `@property --border-angle` 코닉 그라디언트 — [[Network Hero]].
- 세금계산서 단계 문구는 기능 플래그: 팝빌 연동 켜짐이면 "국세청 자동 발행", 꺼짐이면 "발행 대장 관리(자동 발행 준비 중)" — feature-flag 규칙.

### 3-5. 보안 (`SecuritySection`)
5칸, 문구는 DPA 부속서 3(`src/lib/legal/dpaText.ts`)과 같게: 2단계 인증 서버 강제(2026-10-31~), 해시체인 감사 기록, 본사·지점 데이터 격리, 매일 백업 7일 보관, 전송 구간 HTTPS·HSTS.

### 3-6. 요금 (`PricingSection`, `id="pricing"`)
- 데이터: `useLandingPrice()`(→ `/api/public/site-config` → `SystemConfig/Pricing.corePrice`, 실패 시 10000). 표기 `{n.toLocaleString()}원/월`.
- 카드 구조는 [[Rocket Pricing]] 다크 가격표 + SpotlightCard. 플랜 구성은 기존 `LandingPricingSection.tsx` 항목 그대로(새 요금 만들지 않음).

### 3-7. 최종 CTA·푸터
- CTA 카드: liquid-glass(blur 20px saturate 140%) + FadeUp(whileInView 대신 `.appear`) — [[Rocket CTA]].
- 푸터: 점 패턴 3겹 radial(white .55/.45/.35) `width:200%` `translate3d(-50%,0,0)` 18s 무한 드리프트 + 워드마크 `clamp(58px,11.1vw,214px)` `line-height:.78` — [[Stark Minimal Footer]]. 사업자 정보는 `businessInfo.ts` 값, 약관·처리방침·환불 링크.

## 4. 모션 안전장치 (필수)
- `.appear` 기본 `opacity:1`. 숨김은 키프레임 `from{opacity:0;transform:translateY(12px)}` + `animation-fill-mode: both` 로만 — [[Agent Wave]].
- `<html>` 에 `data-landing-motion="pending"` 을 인라인 스크립트로 먼저 붙이고, `requestAnimationFrame` 2회 뒤 `document.getAnimations()` 에 running 이 없거나 **2400ms** 경과 시 강제 `ready` — [[Task Engine]] 페일세이프·[[Autonomous Ops]] 3s 해제 원칙.
- `@media (prefers-reduced-motion: reduce)`: 모든 키프레임·마퀴·드리프트·영상 정지, 영상 대신 `hero-poster` 배경 — [[Signal ID]].
- `max-height: 640px` 화면: 히어로 압축 티어(목업 숨기고 카피만) — [[Signal ID]].

## 5. 재료 슬롯
### 5-1. 레지스트리 `src/data/landing/assetSlots.ts`
`{ id, kind:'video'|'image', sources:{webm?,mp4?,webp?,png?}, width, height, maxBytes, poster?, fallback:'gradient'|'mockup'|'logo', alt_ko }` — 슬롯 6종은 PLAN_ABC §5 표 그대로(`hero-bg`, `hero-poster`, `usecase-factory`, `usecase-office`, `og-image`, `module-<id>`).
### 5-2. 존재 판정
`next.config` 가 아닌 **빌드 전 스크립트** `scripts/landing/build-slot-manifest.mjs` 가 `public/landing/` 을 읽어 `src/data/landing/slotManifest.generated.ts`(존재하는 파일 목록)를 만든다 → `LandingSlot` 은 manifest 에 없으면 fallback 렌더(런타임 404 없음). `package.json` `prebuild` 에 연결.
### 5-3. 미니맥스 스크립트
`node scripts/landing/generate-assets.mjs --slot hero-bg [--dry-run]`: `.env.local` 의 `MINIMAX_API_KEY`(없으면 즉시 종료 메시지), 슬롯의 생성 의도 문장 + 공통 네거티브(인물 얼굴·텍스트·로고·₩ 없음) 프롬프트, 결과를 규격으로 변환(ffmpeg 있으면 webm/mp4·크기 검사, 없으면 저장만)하고 `maxBytes` 초과 시 실패. 키·응답 원문을 로그에 남기지 않는다.

## 6. 정직성 표 (`claims.ts` — 화면 문구 ↔ 근거)
| 화면 문구 | 근거 |
|---|---|
| 모듈 N개 | `src/data/erpModules/categories.ts` 항목 수를 빌드 시 계산 |
| 2단계 인증 서버 강제 | `src/lib/api-auth.ts` MFA 강제, DPA 제6조 ② |
| 해시체인 감사 기록 | `src/utils/auditLogger.ts`(해시 체인) |
| 지점 격리 | `firestore.rules` 지점 조건, `src/lib/branch/*` |
| 매일 백업 7일 | `src/app/api/settings/backups`, DPA 제10조 ③ |
| 오프라인 PWA | `public/sw.js`, `src/hooks/useOfflineSyncQueue.ts` |
| 세금계산서 자동 발행 | 기능 플래그(팝빌) — 꺼지면 대체 문구 |
| 예시 수치(목업) | 모두 `예시 화면` 배지 — 실제 고객 데이터 아님 |
**근거가 없는 문구는 화면에 쓰지 않는다.** LANDING 계약마다 이 표를 시험(`claims.test.ts`: 각 근거 경로 파일 존재)으로 지킨다.

## 7. SEO·메타
- `generateMetadata`: 제목·설명 `ko.json` 키, OG 이미지 = `og-image` 슬롯(없으면 `logo.png`), canonical `/{lang}`, hreflang 4개.
- JSON-LD `SoftwareApplication`(이름·카테고리 BusinessApplication·offers 가격=corePrice KRW) — `src/components/seo/JsonLd.tsx`(이미 `<` 이스케이프) 재사용.
- `robots.ts`·`sitemap.ts` 변경 없음(이미 `/ko` 포함 확인).

## 8. i18n
새 문구 키는 `landing2.*` 네임스페이스로 `ko.json` 에만(D3). 기존 `landing.core.m*` 재사용. 문구 원문은 WIREFRAME.

## 9. 성능 예산 (PRD §5 와 같음)
LCP ≤ 2.5s(모바일 모사), 첫 전송 ≤ 400KB(영상 제외), CLS ≤ 0.05, a11y ≥ 95, 영상은 `preload="none"` + 포스터, 미니 목업은 순수 CSS(이미지 0), 마퀴·드리프트는 `transform` 만.

## 10. 시험
| 종류 | 내용 |
|---|---|
| 단위 | `claims.test.ts`(근거 파일 존재), `assetSlots.test.ts`(규격·fallback), `ScaledFrame` 배율 계산, 플래그별 세금계산서 문구 |
| Playwright | 320/375/768/1280/1512 가로스크롤 0, 휠·키보드로 끝까지, reduced-motion 에서 빈 화면 0, 슬롯 없음/있음 두 상태, 요금 값 표시 |
| Lighthouse | 모바일 모사 LCP·CLS·a11y·전송량 예산 |
