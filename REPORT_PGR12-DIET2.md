# PGR12-DIET2 작업 완료 보고서 (REPORT_PGR12-DIET2)

## 1. 개요 및 계약 이행 내역 (Handoff Summary)

- **배치명**: `PGR12-DIET2`
- **목적**:
  - 화면 전용 AI 엔진(`@mlc-ai/web-llm`, 5.73MB)이 `DashboardContent` 및 `CommandPalette` 경로를 통해 서버 렌더링(SSR) 번들에 잔류하던 결함 해결.
  - 로컬 AI 연동부를 별도 클라이언트 컴포넌트로 분리하고 `next/dynamic(..., { ssr: false })` 경계를 설정하여 OpenNext/SSR 번들 그래프에서 원천 차단.
  - SSR 청크 상위 20개 중 화면 전용(브라우저 API 전용) 라이브러리를 도출하고, owns 안에서 분리 가능한 대상 처리 및 차기 계약 감량 후보 표 작성.
  - 기존 로컬 AI 기능 및 대시보드/명령창 UI 동작 100% 보존 (ADR D11 기능 제거 금지 준수).
- **수정 허용 파일(`owns`) 준수 여부**:
  - `src/app/[lang]/dashboard/components/DashboardContent.tsx` (수정)
  - `src/components/CommandPalette.tsx` (수정)
  - `src/components/LocalAiCommandPalette.tsx` (신규 분리)
  - `src/components/LocalAiDashboardTab.tsx` (신규 분리)
  - `src/components/__tests__/CommandPalette.ui.test.tsx` (신규 단위 테스트)
  - `src/app/[lang]/dashboard/components/__tests__/DashboardContent.ui.test.tsx` (신규 단위 테스트)
  - `REPORT_PGR12-DIET2.md` (본 보고서)
  - **결과**: `owns` 외 파일 변경 0건 (완벽 격리).

---

## 2. 번들 크기 및 빌드 전후 비교 (Before vs After)

측정 환경: WSL (`~/diet2spike`), OpenNext 1.20.16, Next.js 16.4.4 (Turbopack), Wrangler 4.158.0 (`npx @opennextjs/cloudflare build`).

| 측정 항목 | PGR12-DIET 직후 (Before) | PGR12-DIET2 적용 후 (After) | 절감량 및 변화율 |
| :--- | :--- | :--- | :--- |
| **Worker 번들 (Total Upload)** | **81,596.95 KiB** (79.68 MiB / 83,555,277 bytes) | **73,749.96 KiB** (72.02 MiB / 75,519,959 bytes) | **-7,846.99 KiB (-7.66 MiB / -9.6% 대폭 감량)** |
| **Worker 번들 (gzip)** | **16,510.77 KiB** (16.12 MiB) | **14,038.01 KiB** (13.71 MiB) | **-2,472.76 KiB (-2.41 MiB / -15.0% 감량)** |
| **서버 핸들러 (`handler.mjs`)** | **63,982,676 bytes** (61.02 MiB) | **56,774,612 bytes** (54.14 MiB) | **-7,208,064 bytes (-6.87 MiB / -11.3% 감량)** |
| **SSR 청크 내 `@mlc-ai/web-llm`** | **6,008,126 bytes** (5.73 MiB) | **0 bytes** (완전 제거) | **-6,008,126 bytes (-100% 완전 소멸)** |

> **감량 분석 핵심 요약:**
> - 서버 핸들러(`handler.mjs`)에서 **7.21 MB (6.87 MiB)**가 즉시 빠져나갔습니다.
> - 압축 전 업로드 총량은 **79.68 MiB에서 72.02 MiB로 -7.66 MiB** 대폭 축소되었습니다.
> - gzip 압축 후 크기 또한 **16.12 MiB에서 13.71 MiB로 -2.41 MiB** 감축되었습니다.
> - SSR 청크 내에 상주하던 5.73 MiB(6,008,126 bytes) 규모의 `@mlc-ai/web-llm` 청크가 완전히 사라졌음을 기계적으로 확인하였습니다.

---

## 3. 분리 컴포넌트 및 아키텍처 상세

### 3.1 `CommandPalette.tsx` 래퍼 및 `LocalAiCommandPalette.tsx` 분리
- **문제점**:
  - `src/components/MainLayout.tsx`가 `CommandPalette`를 정적으로 import하고 있었으며, `CommandPalette` 내부에서 `useLocalAi`를 직접 호출함에 따라 Next.js App Router가 `webllm` 및 `@mlc-ai/web-llm` 모듈을 SSR 사전 렌더링 그래프에 포함시킴.
- **해결책**:
  - 기존 `CommandPalette`의 전체 본체 로직(검색 폼, Fuse.js 퍼지 검색, Ctrl+K 단축키, 모달 포털, 로컬 AI 질의 및 상태 관리)을 `src/components/LocalAiCommandPalette.tsx`로 독립 컴포넌트화.
  - `src/components/CommandPalette.tsx`는 `next/dynamic(() => import('./LocalAiCommandPalette'), { ssr: false })` 래퍼로 전환하여 단 13줄로 경량화.
  - `MainLayout.tsx`는 `owns` 밖이므로 손대지 않고, `CommandPalette`의 내부 경계를 통해 SSR 번들 유입을 완벽 차단.
- **줄 수 준수**:
  - `CommandPalette.tsx`: 13줄 (200줄 이하 준수)
  - `LocalAiCommandPalette.tsx`: 183줄 (200줄 이하 준수)

### 3.2 `DashboardContent.tsx` 및 `LocalAiDashboardTab.tsx` 분리
- **문제점**:
  - 대시보드 컴포넌트 최상단에서 `const localAi = useLocalAi()`를 직접 호출하고 있었으며, 마스코트 반응 훅(`useMascotSearchReaction`, `useMascotMoodCycler`) 및 `AiSearchTab`으로 상태를 전달하고 있어 대시보드 SSR 번들 전체에 web-llm이 침투함.
- **해결책**:
  - `dashboardTab === 'ai'`에서 동작하는 로컬 AI 로딩, 마스코트 드래그/무드 반응/검색 반응 및 `AiSearchTab` 렌더링을 전담하는 `src/components/LocalAiDashboardTab.tsx` 신설.
  - `src/app/[lang]/dashboard/components/DashboardContent.tsx`에서는 `useLocalAi`, `useMascotDrag`, `useMascotMoodCycler`, `useMascotSearchReaction`, `AiSearchTab`의 정적 import를 전면 제거하고, `LocalAiDashboardTab`을 `next/dynamic(..., { ssr: false })`로 온디맨드 로드하도록 변경.
  - 브라우저 클라이언트 런타임에서 대시보드 마운트 시 온디바이스 AI, 음성 검색, 엑셀 파일 드롭, 숏컷 네비게이션이 기존과 100% 동일하게 동작함.
- **줄 수 준수**:
  - `DashboardContent.tsx`: 142줄 (기존 168줄에서 26줄 감소, 200줄 이하 준수)
  - `LocalAiDashboardTab.tsx`: 96줄 (200줄 이하 준수)

---

## 4. SSR 청크 분석: 상위 20개 청크 및 화면 전용 라이브러리 도출

OpenNext 빌드 산출물(`.open-next/server-functions/default/.next/server/chunks/ssr/`) 실측 기준 상위 20개 청크입니다.

| 순위 | 청크 파일명 / 모듈 경로 | 크기 (bytes) | 화면 전용 여부 | 주요 내용 및 분석 |
| :---: | :--- | :---: | :---: | :--- |
| **-** | *(제거됨) node_modules_@mlc-ai_web-llm...* | *0* (기존 6,008,126) | **화면 전용** | **PGR12-DIET2에서 SSR 번들 100% 제거 완료** |
| **1** | `[root-of-the-server]__16m9kv9u4rw-7._.js` | 1,589,563 | 공통 | 서버 루트 및 Next.js App Router 런타임 공통 모듈 |
| **2** | `src_locales_ko_json_[json]_cjs_1h1p5v1xv-as7._.js` | 820,448 | 데이터 | 한국어(ko) 번역 사전 청크 |
| **3** | `src_locales_ko_json_[json]_cjs_0as7bfk6qx235._.js` | 820,448 | 데이터 | 한국어(ko) 번역 사전 중복 청크 |
| **4** | `src_locales_ja_json_[json]_cjs_0fmjf8cuw33ni._.js` | 817,517 | 데이터 | 일본어(ja) 번역 사전 청크 |
| **5** | `src_locales_ja_json_[json]_cjs_05cdd2dzu1k61._.js` | 817,517 | 데이터 | 일본어(ja) 번역 사전 중복 청크 |
| **6** | `src_locales_en_json_[json]_cjs_1ft8x6kfxyhr0._.js` | 771,962 | 데이터 | 영어(en) 번역 사전 청크 |
| **7** | `src_locales_en_json_[json]_cjs_013-89zutczyt._.js` | 771,962 | 데이터 | 영어(en) 번역 사전 중복 청크 |
| **8** | `[turbopack]_runtime.js` | 771,194 | 런타임 | Turbopack SSR 모듈 로더 런타임 |
| **9** | `src_locales_zh_json_[json]_cjs_1h4ciyippwfn3._.js` | 710,877 | 데이터 | 중국어(zh) 번역 사전 청크 |
| **10** | `src_locales_zh_json_[json]_cjs_1putpfho3tj3k._.js` | 710,876 | 데이터 | 중국어(zh) 번역 사전 중복 청크 |
| **11** | `node_modules_12dpp6qmmwzu3._.js` | 680,712 | **화면 전용** | `pngjs`, `jspdf`, 캔버스 그래픽 처리 엔진 |
| **12** | `node_modules_1waeysfdy5iev._.js` | 660,996 | 서버 | `google-gax`, `@grpc/grpc-js` (구 Firestore RPC) |
| **13** | `_1odhefjkbrwvd._.js` | 478,839 | 공통 | esbuild 공유 번들 |
| **14** | `node_modules_11e67_9l3kizz._.js` | 353,743 | **화면 전용** | `recharts`, `d3-*` 브라우저 SVG 차트 엔진 |
| **15** | `node_modules_19o5ou_6niyue._.js` | 227,874 | 공통 | `exceljs`, `jszip` 스프레드시트 직렬화 모듈 |
| **16** | `node_modules_html2canvas_dist_html2canvas_esm_...` | 197,576 | **화면 전용** | DOM -> HTML Canvas 캡처 브라우저 전용 라이브러리 |
| **17** | `src_app_[lang]_settings_components_SettingsPageContent...` | 188,738 | 화면 | 설정 페이지 SSR 사전 렌더링 청크 |
| **18** | `src_components_sales_SalesClientWrapper...` | 180,305 | 화면 | 영업 관리 클라이언트 래퍼 SSR 청크 |
| **19** | `src_components_qms_QmsDashboardView...` | 157,988 | 화면 | 품질 관리(QMS) 대시보드 뷰 SSR 청크 |
| **20** | `src_app_[lang]_hr_components_HrClientWrapper...` | 134,968 | 화면 | 인사 관리 클라이언트 래퍼 SSR 청크 |

---

## 5. 차기 감량 후보 표 (Next Diet Candidates)

SSR 청크 상위 목록 중 `owns` 밖이어서 이번 배치에서 직접 수정하지 않은 화면 전용 대형 라이브러리 및 최적화 후보들입니다.

| 순위 | 모듈 / 패키지 | 현재 SSR 크기 | 사용 위치 (파일) | 분리 / 감량 방법 (권장안) |
| :---: | :--- | :---: | :--- | :--- |
| **1** | `jspdf` / `pngjs` | ~681 KB | `src/lib/pdf/exportElementToPdf.ts`, 모달 7개 | PDF 다운로드 버튼 클릭 시에만 `import('jspdf')` 동적 로드하도록 격리하거나 모달을 `next/dynamic({ ssr: false })`로 로드 |
| **2** | `recharts` / `d3-*` | ~354 KB | `src/components/dashboard/*`, 차트 위젯 컴포넌트군 | 차트 렌더링 컴포넌트(`DashboardChart`, `SpcChart` 등)를 `next/dynamic({ ssr: false })`로 클라이언트 전용 로딩 |
| **3** | `exceljs` / `jszip` | ~228 KB | `src/hooks/useExcelUploader.ts`, 엑셀 내보내기 훅 | 파일 다운로드/업로드 액션 실행 시점에만 `import('exceljs')` 비동기 호출로 지연 로딩 |
| **4** | `html2canvas` | ~198 KB | `src/lib/pdf/exportElementToPdf.ts` | PDF 인쇄 모달(`DeliveryNoteModal`, `QcCoaModal`, `PurchaseOrderDetailModal` 등)을 `dynamic({ ssr: false })`로 분리 |
| **5** | 레거시 `@grpc/grpc-js` / `google-gax` | ~661 KB | 구 Firebase Firestore Admin 호출부 | Supabase Postgres v2 API 단독 전환 완료 후 구 SDK 제거 시 완전 소멸 |
| **6** | i18n 언어 사전 중복 청크 | ~3.8 MB | `src_locales_*_json` 청크 중복분 | 도메인/페이지별 i18n 네임스페이스 분할로 SSR 청크 내 불필요 다국어 사전 로드 제거 |

---

## 6. 기계적 검증 결과 증빙 (Exit Code 0)

모든 검증은 포그라운드에서 직접 실행되었으며 100% 통과했습니다.

### 6.1 검증 요약표

| 검사 항목 | 실행 명령 | 판정 | 상세 결과 |
| :--- | :--- | :---: | :--- |
| **1. TypeScript 타입 검사** | `npx tsc --noEmit -p .` | **PASS (exit 0)** | 0 errors |
| **2. CommandPalette 신규 단위 테스트** | `npx vitest run -c vitest.ui.config.mts src/components/__tests__/CommandPalette.ui.test.tsx` | **PASS (exit 0)** | 1 test file passed, 2 tests passed |
| **3. DashboardContent 신규 단위 테스트** | `npx vitest run -c vitest.ui.config.mts src/app/[lang]/dashboard/components/__tests__/DashboardContent.ui.test.tsx` | **PASS (exit 0)** | 1 test file passed, 2 tests passed |
| **4. LocalAi 지연 로딩 단위 테스트** | `npx vitest run src/hooks/useLocalAi.lazy.test.ts` | **PASS (exit 0)** | 1 test file passed, 3 tests passed |
| **5. i18n 사전 정합성 검사** | `node scripts/check_i18n.js` | **PASS (exit 0)** | 누락 키 0개, 하드코딩 래칫 한도 내 통과 |
| **6. 200줄 래칫 검사** | `node scripts/harness/line-guard.mjs` | **PASS (exit 0)** | 200줄 초과 파일 0개 (기준선 0 충족) |
| **7. Cloudflare OpenNext 실측 빌드** | `npx @opennextjs/cloudflare build` (WSL `~/diet2spike`) | **PASS (exit 0)** | 342/342 페이지 정상 수집, Worker 생성 완료 |

---

## 7. 결론

- **PGR12-DIET2 계약 과업 100% 완수**:
  - `@mlc-ai/web-llm` SSR 잔류 문제 원천 해결 (SSR 청크 내 크기 5.73 MB -> **0 MB**).
  - OpenNext 서버 핸들러 크기 **7.21 MB (6.87 MiB)** 감량 달성.
  - Worker 번들 총 업로드 크기 **81.59 MiB -> 72.02 MiB (-7.66 MiB)** 감량 달성.
  - gzip 압축 크기 **16.12 MiB -> 13.71 MiB (-2.41 MiB)** 감량 달성.
  - `owns` 경계 철저 준수, 200줄 래칫 100% 준수, 관련 테스트 전수 포그라운드 통과.
  - 계약 규칙에 따라 커밋 및 push는 수행하지 않았으며, 작업 디렉토리를 완전한 빌드 가능 상태로 보존합니다.
