# 코빌원 랜딩페이지 v2 — 플랜 A·B·C (결정 문서)

> 작성: 클로드 2026-11-03. 사장님이 A/B/C 중 하나(또는 조합)를 고르면, 그 안으로 4문서(PRD·SPEC·FLOW·WIREFRAME)와 안티용 계약을 쓴다.
> 랜딩은 방문자가 보는 화면이라 handoff 규칙상 4문서 없이는 구현 계약을 낼 수 없다.

## 0. 지금 랜딩의 문제 (코드 근거)
| 문제 | 근거 |
|---|---|
| 실제 제품 화면이 0장 — 스톡 영상(도시 야경·사무실 직원)과 장식 HUD 문구("MODULE 01"·고정 HUD 텍스트)뿐 | `src/app/[lang]/landing/LandingBackgroundMedia.tsx`, `LandingModulePanel.tsx` |
| 휠을 가로채 4단계로 넘김 → 일반 스크롤 불가, 검색엔진은 1단계만 봄, 모바일은 별도 분기 | `useLandingNavigation.ts` (wheel·touch accumulator, `innerWidth < 768` 분기) |
| 첫 화면에 mp4 2개 + `public/` 42MB — 첫 표시가 느림 | `public/images/*.mp4` |
| 모든 단계가 `absolute inset-0` 겹침 + opacity 토글 → 화면 읽기 프로그램·키보드 이동이 순서를 잃음 | 위 3개 파일 |

## 1. 지켜야 할 것 (금고 결정 + 규칙)
- **정직:** "실제 구현한 기능만" 노출(금고 `01_COBIL-ONE/00_대시보드.md` 2026-07-20 사장님 지시). 준비 중 기능은 기능 플래그로 대체 문구(`.agents/rules/feature-flag.md`).
- **과거 실패 재발 금지:** 스크롤 진행도로 조건부 렌더(`progress > 0.5 && <X/>`) → hydration·insertBefore 오류, `useState` 스크롤 추적 → 버벅임(같은 문서). → **스크롤 연출은 CSS(`animation-timeline: view()`/`scroll()`) 또는 IntersectionObserver 1회 클래스 부여만.** 렌더 트리는 처음부터 전부 그린다.
- 통화 `원`(₩ 금지), 4개 언어 `t()`, 코빌원 기본 폰트(Pretendard), 기존 가격 훅 `useLandingPrice` 재사용.
- **등장 모션 안전장치 필수:** 기본 `opacity:1`, 애니메이션은 `fill-mode: both`로만 숨김, 2.4초 안에 안 끝나면 강제 표시(코퍼스 [[Agent Wave]]·[[Autonomous Ops]]·[[Task Engine]] — 빈 화면 사고 방지). `prefers-reduced-motion` 이면 모션·영상 끔.
- **재료 없이도 완성:** 모든 이미지·영상 자리는 "슬롯"으로 두고, 파일이 없으면 CSS 대체(그라디언트·노이즈·목업)로 그대로 보인다. 재료는 나중에 미니맥스 API로 채운다(§5).

## 2. 플랜 A — "제품이 주인공" (CSS로 그린 실제 화면) ★추천
**한 줄:** 스톡 영상 대신 **코빌원 실제 화면을 CSS/HTML 로 재현한 목업**이 첫 화면에서 살아 움직인다. 재료가 없어도 100% 완성.

| 섹션 | 내용 | 코퍼스 기법(상수값 그대로 차용) |
|---|---|---|
| 1 히어로 | 좌: 헤드라인·서브·CTA 2개(무료 체험/요금 보기). 우: **CSS 대시보드 목업**(경영자 리포트 — `ui.md` 모바일 표준 프롬프트의 카드 구성 그대로: 스마트 회계 누적매출, 영업·재고·MES·결재 4카드, 실시간 생산 진행바) | [[SaaS Value]] ScaledDashboard(고정 설계폭 896px → `transform: scale`, 외곽 높이=inner×scale), [[Task Engine]] 진입 안무(panel-settle·chart-unmask 키프레임 + 2400ms 페일세이프) |
| 2 신뢰 띠 | 실제 수치만: 모듈 수(메뉴 데이터에서 계산), 4개 언어, 오프라인 PWA, 2단계 인증 필수 | [[USD Halo]] 마퀴(22s, 트랙 2벌 복제) |
| 3 모듈 벤토 | 영업·SCM·생산·품질·회계·인사·결재·무역 8칸 벤토. 칸마다 그 모듈의 **미니 목업**(표 3줄·도장·차트) | [[Rocket Pricing]] SpotlightBorder(`--spot-x/y` + `mask-composite: exclude` 1px 링) |
| 4 흐름 시연 | "견적 → 수주 → 출하 → 세금계산서" 한 줄 흐름을 스크롤에 따라 단계가 켜짐(CSS view-timeline) | [[Network Hero]] 코닉 그라디언트 회전 테두리(`@property --border-angle`) |
| 5 보안·신뢰 | 실제 구현: 2단계 인증 서버 강제, 해시체인 감사로그, 지점 격리, 매일 백업 7일 보관(DPA 부속서 3 문구와 일치) | — |
| 6 요금 | 기존 `LandingPricingSection` 데이터 그대로, 카드만 새 스타일 | [[Rocket Pricing]] 다크 가격표 구조 |
| 7 CTA·푸터 | 최종 CTA + 사업자 정보(`src/lib/legal/businessInfo.ts`) | [[Rocket CTA]] liquid-glass, [[Stark Minimal Footer]] 점 패턴 드리프트(18s) + 초대형 워드마크(`clamp(58px,11.1vw,214px)`) |

- **장점:** 정직(진짜 화면), 가장 가볍다(영상 0, 첫 표시 빠름), 검색 노출 좋음, 재료 없이 완성. 제품이 바뀌면 목업도 코드로 같이 고친다.
- **단점:** 영상 같은 "와" 하는 첫 인상은 B보다 약하다 → 히어로 배경에 슬롯 1개(선택)로 보완 가능.
- **규모:** 화면 1개 + 목업 컴포넌트 10여 개. 안티 3~4배치.

## 3. 플랜 B — "시네마틱 + 유리" (영상 히어로)
**한 줄:** 첫 화면을 풀블리드 영상(미니맥스 생성)으로 압도하고, 그 위에 유리(liquid-glass) 내비·카드. 아래는 일반 스크롤 섹션.

| 섹션 | 내용 | 코퍼스 기법 |
|---|---|---|
| 1 히어로 | 영상 슬롯(공장·물류·사무 3클립) + 2겹 스크림 그라디언트 + 14vw 대형 헤드라인 + 네 귀퉁이 실제 통계 | [[Securify Data Security]], [[Signal ID]](reduced-motion 시 포스터 대체, 640px 단축 화면 티어) |
| 루프 | 짧은 클립 1개로 이음매 없는 무한 배경 | **BoomerangVideoBg**(`requestVideoFrameCallback` 30fps 정/역 핑퐁) 또는 rAF 크로스페이드(종료 0.55s 전 250ms 페이드, `fadingOutRef`) |
| 2~7 | A의 2~7과 같되 카드 배경에 영상 카드 2장(유즈케이스) | [[USD Halo]] 영상 배경 카드, [[Agent Grove]] 유리 토큰표(내비 white/10 blur-lg …) |

- **장점:** 첫 인상이 가장 강하다. 기존 랜딩의 "영상" 정체성을 살리면서 질을 올린다.
- **단점:** 재료(영상) 품질에 성패가 달림. 영상 없을 땐 CSS 대체로 평범해 보일 수 있다. 무게(영상 용량) 관리 필요(클립당 ≤ 2MB, webm+mp4, `preload="none"` + 포스터).
- **규모:** A + 영상 시스템. 안티 4~5배치 + 재료 제작.

## 4. 플랜 C — "공간형 3D 쇼룸" (three.js 없이)
**한 줄:** 모듈 카드들이 **CSS 3D 원통 캐러셀**로 돌고, 커서를 따라 스포트라이트가 비춘다. 스크롤하면 원통이 회전하며 모듈이 하나씩 정면으로.

| 요소 | 코퍼스 기법 |
|---|---|
| 3D 원통 캐러셀 | **CSS 3D 원통 캐러셀**(`perspective: 1350px` + `preserve-3d`, smoothstep 측면 밀어내기, 관성 감쇠) — [[Animated Cards]], React 19 실제 소스 있음 |
| 커서 스포트라이트 히어로 | `SPOTLIGHT_R = 260`, `smooth += (mouse - smooth) * 0.1`, 6단 그라디언트 스톱(색인 §0) |
| 카드 호버 | [[Pixel Grid Hover]] 12×8 대각 스태거 디졸브 |
| 스크롤 회전 | CSS `animation-timeline: scroll()` (React state 금지 — 과거 버벅임 원인) |

- **장점:** 가장 독특하다. 경쟁 ERP 랜딩과 확실히 다르다.
- **단점:** 위험이 가장 크다(모바일 성능, 접근성, 저사양 PC). 실제 화면을 보여주는 힘은 A보다 약하다. 모바일은 일반 카드 목록으로 따로 떨어뜨려야 한다.
- **규모:** 안티 5~6배치, 성능 검증 필수.

## 5. 재료 슬롯 (미니맥스 API 연결 후 채움)
파일이 없으면 `fallback` 이 그대로 보인다 — **재료 없이 배포 가능.** 위치는 `public/landing/` 로 통일.

| 슬롯 ID | 쓰는 플랜 | 형식·규격 | 내용(생성 의도) | 없을 때 |
|---|---|---|---|---|
| `hero-bg` | B(필수) A(선택) | webm+mp4, 1920×1080, 6~8초, ≤2MB, 무음 | 새벽 공장 라인 위 데이터가 흐르는 느낌, 인물 얼굴 없음, 보라 계열 | 보라→검정 radial 그라디언트 + feTurbulence 노이즈 |
| `hero-poster` | A·B | webp 1920×1080 ≤200KB | `hero-bg` 첫 프레임 | 같은 CSS 그라디언트 |
| `usecase-factory` | B | webm 1280×720 5초 | 생산 라인·바코드 스캔 | 아이콘+그라디언트 카드 |
| `usecase-office` | B | webm 1280×720 5초 | 결재·회계 업무 화면을 보는 손 | 동일 |
| `og-image` | A·B·C | png 1200×630 | 공유 썸네일(로고+헤드라인) | 기존 `logo.png` |
| `module-<id>` ×8 | C(선택) | webp 800×600 | 모듈별 상징 일러스트 | CSS 목업 |

- 슬롯 목록은 코드에서 `src/data/landing/assetSlots.ts` 한 곳에 두고, 화면은 `<LandingSlot id="hero-bg" fallback={…}/>` 로만 쓴다(파일 존재는 빌드 시 `fs.existsSync` 로 판정해 정적 목록 생성 — 런타임 404 없음).
- 미니맥스 연결은 **로컬 스크립트**(`scripts/landing/generate-assets.mjs`)로: 슬롯 표의 "내용"을 프롬프트로 보내 결과를 `public/landing/` 에 저장. 키는 로컬 `.env.local` 의 `MINIMAX_API_KEY`(저장소에 넣지 않음). 프롬프트 작성은 금고 코퍼스 색인 §0 원칙(상수값 명세 밀도)과 실증된 실패(긍정문↔네거티브 모순, 비율 누락) 목록을 체크리스트로.

## 6. 클로드 추천
**A를 기본으로 하고, 히어로 배경만 B의 영상 슬롯(선택)을 얹는 "A+B 히어로"**.
- 이유 ① 사장님 원칙("실제 구현한 기능만")에 가장 맞다 — 진짜 화면을 보여준다.
- ② 재료가 없어도 오늘 완성되고, 미니맥스 영상이 생기면 히어로만 업그레이드된다.
- ③ 과거 실패(스크롤 조건부 렌더·state 스크롤 추적)를 구조적으로 피한다(일반 스크롤 + CSS 타임라인).
- C 의 3D 원통은 A 완성 후 "모듈 벤토" 섹션의 데스크톱 전용 대안으로 실험(실패해도 A가 남는다).

## 7. 고르신 뒤 순서
1. 클로드: 고른 안으로 `docs/design/landing-v2/{PRD,SPEC,FLOW,WIREFRAME}.md` + `REVIEW.md` 작성
2. 안티: `LANDING-1`(골격·일반 스크롤·섹션 1~2) → `LANDING-2`(목업 컴포넌트·벤토) → `LANDING-3`(흐름·보안·요금·푸터) → `LANDING-4`(슬롯·미니맥스 스크립트·OG)
3. 각 배치 완료 조건: verify exit 0 + FLOW 핵심 경로(첫 방문 → 모듈 보기 → 요금 → 가입 CTA) 브라우저 스크린샷(데스크톱·모바일 375px)
