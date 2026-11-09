---
intent: "PGR24-WL1 — 브랜드 설정을 한 곳(src/config/brand.ts)으로 모으고 SEO 메타·매니페스트·푸터·상단 내비의 하드코딩 브랜드를 그 설정으로 바꾼다(화이트라벨·로컬 설치판 전제)."
risk: medium
bundle: "화이트라벨 WL1 — WL0 조사 보고서의 다음 계약 후보."
owns:
  - "src/components/__tests__/TopNavBrand.ui.test.tsx"
  - "src/config/brand.ts"
  - "src/config/__tests__/**"
  - "src/lib/seo/rootMetadata.ts"
  - "src/lib/seo/metadata.ts"
  - "src/lib/seo/jsonld.ts"
  - "src/lib/seo/__tests__/**"
  - "src/app/manifest.ts"
  - "src/components/Footer.tsx"
  - "src/components/TopNav.tsx"
  - "src/components/landing-v2/Navbar.tsx"
  - "public/manifest.json"
  - ".env.example"
  - "REPORT_PGR24-WL1.md"
owns_source: "클로드 확인(11-09 21:45) — A:/lanes/pgr24-wl0/REPORT_PGR24-WL0.md 0.2절 후보 WL1 의 owns 추정을 기준으로, 다른 레인과 겹치는 파일(SidebarMenuHeader.tsx — pgr23-shell)은 제외."
verify: "npx tsc --noEmit && npx vitest run"
attempt: 2
prior_failure:
  - "1차: TopNav.tsx:76 t('코빌원') 을 brand.nameKo 로 바꿔 영·일·중 화면 이름이 한글로 바뀜(번역 키 우회). tsc·전체 vitest 미실행."
open:
  - none
---

포그라운드로만. 하위 에이전트 금지. 커밋하지 마라. BOM 없이. 비밀값 출력 금지. 설계 문서는 읽지 마라 — 단 같은 폴더 밖 `A:/lanes/pgr24-wl0/REPORT_PGR24-WL0.md` 의 해당 분류 표는 읽는다(현재 값·파일:줄 목록).
**기능을 지우거나 503 으로 바꾸거나 시험 경로를 피하게 해서 통과시키는 것 금지(사장님 지시). 화면에 보이는 결과는 지금과 똑같아야 한다(기본 브랜드 = 코빌원) — 바뀌는 건 값이 어디서 오는지뿐이다.**

## 할 일
1. **실패하는 시험 먼저**(src/config/__tests__): brand 설정이 (a) 환경변수(NEXT_PUBLIC_BRAND_* 등, 이름은 설계) → (b) 기본값 순서로 값을 정하는지, 기본값이 현재 화면 값과 같은지, 비밀값 키가 섞이지 않는지(서버·클라이언트 공용이므로 공개 값만).
2. `src/config/brand.ts` 신설: 제품명(한·영·짧은 이름), 회사명, 대표 도메인, 고객센터 메일·전화, 로고·파비콘 경로, 기본 메타 설명. 회사별 DB 값은 이번 범위 밖 — 함수 시그니처만 열어 둔다(`getBrand(companyOverride?)`).
3. owns 의 파일에서 WL0 보고서 1.1·1.3·1.4·1.5·1.6 분류에 해당하는 하드코딩만 brand 설정으로 교체. 사이드바(SidebarMenuHeader)는 다른 레인이 작업 중이니 건드리지 마라.
4. `.env.example` 에 새 공개 키 이름만(값은 기본값) 추가.
5. 검증: `npx tsc --noEmit`, 단위 전체 `npx vitest run`, UI `npx vitest run -c vitest.ui.config.mts`, `npm run build` 가 정션 때문에 안 되면 미실행 사유. 요약 줄 원문을 REPORT 에. 기본값으로 화면 문자열이 바뀌지 않았다는 근거(바뀐 문자열 0 — 스냅샷이나 grep 대조)를 REPORT 에.

## 보정 (attempt 2) — 이 절만 하면 된다
1. `src/components/TopNav.tsx:76` 을 `{t(brand.nameKo)}` 로 바꾼다(번역 키 유지 — 기본값에서 키가 "코빌원"이라 ko·en·ja·zh 결과가 1차 이전과 같다). 같은 패턴(번역 함수 t() 를 벗기고 brand 값을 직접 쓴 곳)을 owns 안에서 grep 으로 전부 찾아 같이 고친다 — 목록을 REPORT 에.
2. `src/config/__tests__/brand.test.ts` 의 비밀값 시험 강화: `src/config/brand.ts` 소스를 fs 로 읽어 `process.env.` 뒤 키 이름을 전부 뽑고, 모두 `NEXT_PUBLIC_` 으로 시작하는지 단언(지금은 process.env 키 이름만 봐서 brand.ts 를 검사하지 않음).
3. 시험 추가: TopNav 를 en 으로 렌더하면 상단 이름이 "Koville One"(src/locales/en.json 값)인지 — UI 시험 파일은 src/components/__tests__/TopNavBrand.ui.test.tsx 신설(owns 에 추가됨).
4. `public/manifest.json` 은 정적 파일이라 이번에 안 바꿨다면 REPORT 에 사유("빌드 시 생성 대상 아님 — src/app/manifest.ts 가 실제 사용" 인지 확인해서)를 적는다. `.env.example` 은 .gitignore 43행(`.env*`)으로 추적 제외라 병합에 안 실린다는 사실을 REPORT 에 적고, 새 키 이름 목록을 REPORT 에 옮긴다.
5. 검증(전부 포그라운드, 하나라도 빠지면 미완료): `npx tsc --noEmit`, `npx vitest run`, `npx vitest run -c vitest.ui.config.mts`. 요약 줄 원문을 REPORT 최종 검증 절에. **금지: 번역 키를 지우거나 en/ja/zh 사전 값을 바꿔서 맞추기.**
