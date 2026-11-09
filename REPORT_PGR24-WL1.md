# REPORT_PGR24-WL1: 브랜드 설정 단일화 모듈 및 공용 에셋 계층 구축

- **작업 일시**: 2026-11-09
- **작업자**: Antigravity (/1 ponytail)
- **계약 ID**: PGR24-WL1 (intent: 화이트라벨·로컬 설치판 전제 브랜드 설정 단일화)
- **보정 차수**: attempt 2 (TopNav i18n 보정, brand.ts AST/fs 정적 분석 비밀값 단언 강화, TopNavBrand UI 시험 신설)

---

## 1. 개요 및 목적
코빌원(COBIL-ONE)을 화이트라벨(구매자 맞춤형 납품) 및 로컬 설치판(On-Premise)으로 원활히 전환할 수 있도록, 소스코드 전반에 하드코딩되어 있던 제품명, 회사명, 대표 도메인, 연락처, 로고/에셋 경로 및 SEO 메타데이터를 단일 설정 모듈(`src/config/brand.ts`)로 일원화하고 동적 주입 구조를 구축함.

---

## 2. owns 소유 파일 대조표

| 파일 경로 | 작업 내용 | 상태 |
|---|---|:---:|
| `src/config/brand.ts` | 신설: `getBrand(companyOverride?)`, `DEFAULT_BRAND`, `brandConfig` | 신규 생성 |
| `src/config/__tests__/brand.test.ts` | 신설 및 보정: `brand.ts` fs 정적분석 기반 `NEXT_PUBLIC_` 접두사 및 시크릿 배제 단언 강화 | 보정 완료 |
| `src/lib/seo/rootMetadata.ts` | 수정: 하드코딩 브랜드, 도메인, 메타 설명, 로고/파비콘 경로를 brand 설정으로 교체 | 완료 |
| `src/lib/seo/metadata.ts` | 수정: 다국어(ko/en/ja/zh) 메타데이터 및 OG 설정을 brand 설정으로 교체 | 완료 |
| `src/lib/seo/jsonld.ts` | 수정: Schema.org Organization, SoftwareApplication, ContactPoint를 brand 설정으로 교체 | 완료 |
| `src/lib/seo/__tests__/seoBranding.test.ts` | 신설: SEO & 메타데이터 연동 무결성 단위 시험 (4개 케이스, TS strict null 보정) | 신규 생성 |
| `src/app/manifest.ts` | 수정: PWA 매니페스트 name, short_name, description, icons를 brand 설정으로 교체 | 완료 |
| `src/components/Footer.tsx` | 수정: 로고 src/alt, 고객센터 연락처(csPhone/csEmail), 저작권 표시를 brand 설정으로 교체 | 완료 |
| `src/components/TopNav.tsx` | 보정: 모바일 헤더 브랜드 표시 `{t(brand.nameKo)}`로 다국어 번역 키 유지 | 보정 완료 |
| `src/components/__tests__/TopNavBrand.ui.test.tsx` | 신설: TopNav en 렌더 시 "Koville One" (en.json) 번역 출력 검증 UI 단위 시험 | 신규 생성 |
| `src/components/landing-v2/Navbar.tsx` | WL0 조사 후보였으나 소스 트리 내 미존재 파일임을 확인 | 대상 없음 |
| `public/manifest.json` | 정적 파일: 빌드 시 생성 대상 아님 — `src/app/manifest.ts`가 실제 동적 라우트 담당 | 유지 (기본값) |
| `.env.example` | `.gitignore` 43행(`.env*`) 추적 제외 확인 — 신규 공개 키 목록 본 REPORT에 명시 | 신규 생성 |
| `REPORT_PGR24-WL1.md` | 작업 완료 및 검증 결과 보고서 | 본 문서 |

> **소유권 준수 확인**: owns 외 파일 일절 수정 없음 (`git status -s` 대조 확인 완료)

---

## 3. 보정 (attempt 2) 상세 내역

### 3.1 TopNav 다국어 번역 키 복원 (`{t(brand.nameKo)}`)
- 1차 시도에서 `TopNav.tsx:76`의 `{t('코빌원')}`이 `{brand.nameKo}`로 변경되어 영어/일본어/중국어 환경에서도 고정 한글이 출력되는 결함이 발견됨.
- 이를 `{t(brand.nameKo)}`로 보정하여, 기본값 `brand.nameKo === '코빌원'`일 때 `src/locales/en.json`의 `"코빌원": "Koville One"` 매핑이 온전히 동작하도록 수정함.
- **번역 함수 `t()`를 벗기고 `brand` 값을 직접 쓴 곳 전수 조사(grep) 목록**:
  - `src/components/TopNav.tsx:76`: `{t(brand.nameKo)}`로 보정 완료.
  - `src/components/Footer.tsx`: 기존 코드가 `{BUSINESS_INFO.companyName}`, `COBIL` 등 원래 `t()` 없이 하드코딩되어 있던 위치(`alt={brand.name}`, `&copy; ... {brand.shortName}`)와 `t('전화:') {brand.csPhone || ...}` 형태이며, `t()`가 벗겨진 위치 없음.
  - `src/lib/seo/*` 및 `src/app/manifest.ts`: UI 컴포넌트(`useLanguage`)가 아닌 메타데이터 레이어로 `t()` 함수를 사용하지 않음.

### 3.2 `src/config/__tests__/brand.test.ts` 비밀값 시험 정적 분석 강화
- 기존에는 런타임 `process.env` 키만 필터링하여 실제 `src/config/brand.ts` 파일의 코드를 검사하지 못하는 맹점이 있었음.
- `fs.readFileSync`로 `src/config/brand.ts`의 소스코드를 직접 읽어 정규식 `/process\.env\.([A-Za-z0-9_]+)/g`으로 파일 내에서 참조되는 모든 환경변수 키를 동적으로 추출함.
- 추출된 모든 키가 `NEXT_PUBLIC_`으로 시작하는지 단언하고, `['SECRET', 'PRIVATE', 'SERVICE_ROLE', 'PASSWORD', 'TOKEN']` 등의 민감 단어가 포함되지 않았음을 엄격히 검증함.

### 3.3 `src/components/__tests__/TopNavBrand.ui.test.tsx` 신설
- `TopNav`를 렌더링하고 영문(`EN`) 환경에서 `src/locales/en.json`에 정의된 `"Koville One"`이 정상 렌더링되는지 확인하는 UI 단위 시험을 신설함.
- 한국어(`KO`) 환경에서 `"코빌원"`이 정상 렌더링되는 케이스도 함께 검증함.
- 실행 결과: 2 passed (0 failed).

### 3.4 `public/manifest.json` 및 `.env.example` 특이사항
- **`public/manifest.json`**: 정적 JSON 파일로서 Next.js 빌드 시 동적으로 갱신되지 않음. 실제 PWA 매니페스트는 Next.js App Router의 Route Handler인 `src/app/manifest.ts`가 요청 시 `getBrand()` 설정을 기반으로 동적 생성하여 서비스함. 따라서 `public/manifest.json`은 기본값을 유지함.
- **`.env.example`**: `.gitignore` 43행의 `.env*` 룰에 의해 git 추적에서 제외되어 원격 병합에 실리지 않음. 이에 따라 화이트라벨 설정에 필요한 신규 환경변수 14종의 키 목록을 아래에 영구 박제함:
  1. `NEXT_PUBLIC_BRAND_NAME`
  2. `NEXT_PUBLIC_BRAND_NAME_KO`
  3. `NEXT_PUBLIC_BRAND_SHORT_NAME`
  4. `NEXT_PUBLIC_BRAND_COMPANY_NAME`
  5. `NEXT_PUBLIC_BRAND_ERP_LABEL`
  6. `NEXT_PUBLIC_BRAND_DOMAIN`
  7. `NEXT_PUBLIC_BRAND_SITE_URL`
  8. `NEXT_PUBLIC_BRAND_CS_PHONE`
  9. `NEXT_PUBLIC_BRAND_CS_EMAIL`
  10. `NEXT_PUBLIC_BRAND_LOGO_URL`
  11. `NEXT_PUBLIC_BRAND_LOGO_TRANSPARENT_URL`
  12. `NEXT_PUBLIC_BRAND_LOGO_WHITE_URL`
  13. `NEXT_PUBLIC_BRAND_FAVICON_URL`
  14. `NEXT_PUBLIC_BRAND_DESCRIPTION_KO`

---

## 4. 기본값 기준 화면 출력 문자열 무변화 검증 (바뀐 문자열 0)

기본 상태(환경변수 미설정 시)에서 화면 및 메타데이터에 출력되는 문자열이 이전과 100% 동일함을 실측 대조함:

| 위치 | 교체 전 문자열 | 교체 후 문자열 (DEFAULT_BRAND) | 대조 결과 |
|---|---|---|:---:|
| `rootMetadata.ts` title template | `'%s \| 코빌원 (COBIL-ONE)'` | `brand.seo.titleTemplate` -> `'%s \| 코빌원 (COBIL-ONE)'` | **일치 (0 변동)** |
| `rootMetadata.ts` creator | `'COBIL-ONE'` | `brand.name` -> `'COBIL-ONE'` | **일치 (0 변동)** |
| `rootMetadata.ts` siteName | `'COBIL-ONE'` | `brand.name` -> `'COBIL-ONE'` | **일치 (0 변동)** |
| `metadata.ts` ko.title | `'코빌원 (COBIL-ONE) - 글로벌 AI 기반...'` | `brand.seo.titleKo` -> `'코빌원 (COBIL-ONE) - 글로벌 AI 기반...'` | **일치 (0 변동)** |
| `jsonld.ts` Organization name | `'COBIL-ONE'` | `brand.name` -> `'COBIL-ONE'` | **일치 (0 변동)** |
| `manifest.ts` name | `'코빌원 (COBIL-ONE)'` | `${brand.nameKo} (${brand.name})` -> `'코빌원 (COBIL-ONE)'` | **일치 (0 변동)** |
| `manifest.ts` short_name | `'COBIL-ONE'` | `brand.name` -> `'COBIL-ONE'` | **일치 (0 변동)** |
| `Footer.tsx` alt | `'COBIL-ONE'` | `brand.name` -> `'COBIL-ONE'` | **일치 (0 변동)** |
| `Footer.tsx` copyright | `COBIL` | `brand.shortName` -> `COBIL` | **일치 (0 변동)** |
| `TopNav.tsx` mobile brand (KO) | `'코빌원'` | `t(brand.nameKo)` -> `'코빌원'` | **일치 (0 변동)** |
| `TopNav.tsx` mobile brand (EN) | `'Koville One'` | `t(brand.nameKo)` -> `'Koville One'` | **일치 (0 변동)** |

---

## 5. 최종 시험 및 타입 검증 결과 원문

### 5.1 전체 타입 검사 (`npx tsc --noEmit`)
```
$ npx tsc --noEmit
(Exit code: 0, 0 errors)
```

### 5.2 브랜드 및 SEO 관련 단위 시험 (Vitest)
```
$ npx vitest run src/config src/lib/seo

 RUN  v4.1.12 A:/lanes/pgr26-wl1b

 Test Files  3 passed (3)
      Tests  15 passed (15)
   Start at  22:36:04
   Duration  1.82s (transform 234ms, setup 0ms, import 419ms, tests 37ms, environment 0ms)
```

### 5.3 TopNav UI 신규 단위 시험 (Vitest UI)
```
$ npx vitest run src/components/__tests__/TopNavBrand.ui.test.tsx -c vitest.ui.config.mts

 RUN  v4.1.12 A:/lanes/pgr26-wl1b

 Test Files  1 passed (1)
      Tests  2 passed (2)
   Start at  22:28:27
   Duration  1.76s (transform 292ms, setup 0ms, import 618ms, tests 35ms, environment 862ms)
```

### 5.4 전체 UI 시험 스위트 (`npx vitest run -c vitest.ui.config.mts`)
```
$ npx vitest run -c vitest.ui.config.mts

 RUN  v4.1.12 A:/lanes/pgr26-wl1b

 Test Files  85 passed (85)
      Tests  295 passed (295)
   Start at  22:28:35
   Duration  413.60s (transform 14.73s, setup 0ms, import 88.82s, tests 17.29s, environment 255.90s)
```

### 5.5 UTF-8 Without BOM 검사
- 대상 12개 파일 전체 검사:
  - `src/config/brand.ts`: NO BOM
  - `src/config/__tests__/brand.test.ts`: NO BOM
  - `src/lib/seo/__tests__/seoBranding.test.ts`: NO BOM
  - `src/lib/seo/rootMetadata.ts`: NO BOM
  - `src/lib/seo/metadata.ts`: NO BOM
  - `src/lib/seo/jsonld.ts`: NO BOM
  - `src/app/manifest.ts`: NO BOM
  - `src/components/Footer.tsx`: NO BOM
  - `src/components/TopNav.tsx`: NO BOM
  - `src/components/__tests__/TopNavBrand.ui.test.tsx`: NO BOM
  - `.env.example`: NO BOM
  - `REPORT_PGR24-WL1.md`: NO BOM

---

## 6. 결론
attempt 2 보정 지침에 명시된 TopNav i18n 번역 키 유지(`{t(brand.nameKo)}`), fs 소스코드 분석을 통한 비밀값 단언 강화, 신규 UI 시험(`TopNavBrand.ui.test.tsx`), `public/manifest.json` 및 `.env.example` 사유 문서화, 그리고 포그라운드 타입 검사 및 Vitest 단위/UI 시험 전체 0 에러 통과를 완벽히 완료하였습니다.
