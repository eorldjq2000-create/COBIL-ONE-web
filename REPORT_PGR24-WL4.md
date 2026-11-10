# REPORT_PGR24-WL4: W4 묶음 단위 기능 모듈 온오프 플래그 및 3중 격리 체계 구축 보고서

- **작업 기준일**: 2026-11-09
- **작업 브랜치**: `rebuild/pgr26-wl4`
- **담당 작업**: PGR24-WL4 (W4 묶음 단위로 기능 모듈을 켜고 끄는 플래그 체계 구축)

---

## 1. 현황 조사 요약 (기존 me/flags · FeatureFlagContext · readFeatureFlags 구조)

1. **기존 `readFeatureFlags.ts`**:
   - `isAutoScrapingReady`, `isDemoMode`, `isAutoPayReady` 3개 플래그만 `app.company_setting`에서 JSONB로 조회하는 구조였음.
   - W4 묶음(15개 이상 도메인 모듈) 단위의 활성화/비활성화 스키마 및 조회 기능이 전무했음.
2. **기존 `src/app/api/v2/me/flags/route.ts`**:
   - 인증(Bearer JWT) 및 테넌트 식별자(`x-company-id`, `x-branch-id`)를 검증 후 `readFeatureFlags` 결과를 반환.
3. **기존 `src/contexts/FeatureFlagContext.tsx`**:
   - `FeatureFlagState`는 위 3개 boolean 값만 관리하며, 30초 주기로 `/api/v2/me/flags`를 폴링.
   - W4 도메인 모듈에 대한 온오프 플래그 및 UI 메뉴 제어 인터페이스가 없었음.
4. **기존 `src/server/http/defineRoute.ts`**:
   - 라우트 진입 시 모듈 단위의 접근 차단 옵션이 없어, 미구매/비활성화된 모듈의 API 호출을 원천 차단하지 못함.

---

## 2. 구현 내역 (3중 격리망 및 W4 모듈 카탈로그)

### 2.1 W4 모듈 카탈로그 (`src/server/modules/catalog.ts`)
- `A:/lanes/_w4plan/W4_BUNDLES.md` 2절 및 `REPORT_PGR24-WL0.md` 3.2절에 정의된 W4 15대 도메인 묶음 + 인프라 모듈 전수 정의:
  - `C`: 공통 인증·회사/지점·셸 (Core - 필수 모듈, 비활성화 불가)
  - `I`: 마스터·재고·입고/실사
  - `S`: 영업·CRM·견적/수주/반품
  - `P`: 구매요청·RFQ·발주
  - `L`: 출하·물류·기사
  - `T`: 무역·수입·EDI
  - `N`: 생산·계획·설비·원가
  - `Q`: 품질·A/S·환경안전
  - `F`: 회계·세무·은행·예산
  - `H`: 인사·급여·채용
  - `A`: 전자결재
  - `G`: 그룹웨어·프로젝트·렌탈
  - `U`: 고객/거래처 포털
  - `B`: 구독·결제·좌석·토큰
  - `D`: 대시보드·BI·경영리포트
  - `Z`: 설정·감사·보존·지원
  - `X`: 공유 어댑터·옛 실행기 정리
  - `AD`: 관리자 앱 전환
- **기본값은 전부 켜짐(`true`)**: 기존 회사 및 기존 테스트가 어떤 영향도 받지 않도록 기본값 100% 활성화 보장.

### 2.2 PG DB 마이그레이션 (`db/migrations/0037_feature_modules.sql`)
- 테이블 `app.company_feature_module` 생성 (`company_id`, `module_id`, `enabled`, `updated_at`, `created_at`, PK: `(company_id, module_id)`).
- **RLS & FORCE 활성화**: Row Level Security 강제 적용.
- **cobil_app 쓰기 차단**: `cobil_app` 역할에는 `SELECT` 권한만 부여하고 `INSERT, UPDATE, DELETE`는 원천 배제(42501 거부).
- **테넌트 격리 정책**: `company_feature_module_select` 정책을 통해 세션의 `app.current_company_id()`와 일치하는 자기 회사 행만 읽기 허용.
- **운영자 전용 쓰기 함수**: `app.set_company_feature_module(p_company_id, p_module_id, p_enabled)`
  - SECURITY DEFINER로 선언.
  - `session_user`가 `cobil_app`인 경우 `app.platform_operator` 검증을 통과해야만 실행 가능하며, 일반 사용자는 `42501 OPERATOR_REQUIRED`로 차단.

### 2.3 서버 모듈 조회 및 검증 계층 (`src/server/modules/`)
- `readModules.ts`: 회사별 모듈 상태를 DB에서 읽어 기본 플래그(`true`)와 병합하여 반환. `C`(Core)는 항상 `true` 보장.
- `checkModule.ts`: `assertModuleEnabled(client, companyId, moduleId)` 구현. 비활성화된 모듈 접근 시 `HttpError(403, 'MODULE_DISABLED', '비활성화된 모듈입니다')` 발생.
- `src/server/auth/readFeatureFlags.ts`: 반환 객체에 `modules` 필드(`Record<string, boolean>`)를 추가하여 W4 모듈 상태 제공.

### 2.4 v2 API 라우트 가드 (`src/server/http/defineRoute.ts`)
- `RouteDefinitionWithMfa`에 선택적 `module?: string` 옵션 추가.
- 트랜잭션 진입 및 권한 검사 단계에서 `assertModuleEnabled` 호출.
- 꺼진 모듈 호출 시:
  - HTTP `403` 상태 코드 및 에러 코드 `MODULE_DISABLED` 응답.
  - 트랜잭션이 롤백되거나 핸들러가 실행되지 않아 **DB 쓰기 0건** 보장.
- `module` 옵션이 없거나 켜진 모듈인 경우: 기존 동작과 100% 동일하게 통과.

### 2.5 UI 네비게이션 가드 (`src/components/sidebar/SidebarMenuList.tsx`)
- `FeatureFlagContext.tsx`: `isModuleEnabled(moduleId: string): boolean` 헬퍼 제공. (기본값: 미설정 모듈 true, C는 항상 true).
- `SidebarMenuList.tsx`:
  - `isModuleEnabled`를 통해 비활성화된 모듈의 카테고리 및 그룹을 사이드바 렌더링에서 동적으로 숨김 처리.
  - `D`(경영) 꺼짐 시: `/analytics` 및 `cat-management` 카테고리 숨김.
  - `F`(회계) 꺼짐 시: `cat-finance` 카테고리 숨김.
  - `H`(인사) 꺼짐 시: `cat-hr` 카테고리 숨김.
  - `A`(결재) 꺼짐 시: `mod.approval` 카테고리 숨김.
  - 기본값 상태(모두 켜짐)에서는 기존과 100% 동일한 모든 메뉴 노출.

---

## 3. attempt 2 보정 내역

1. **fail-open 제거**:
   - `src/server/modules/readModules.ts`: 에러 코드가 `42P01`(테이블 부재, 마이그레이션 전)일 때만 기본값 폴백, 그 외 모든 DB 오류는 `throw err`.
   - `src/server/modules/checkModule.ts`: `isModuleEnabled`에서 DB 오류 발생 시 `HttpError(503, 'MODULE_CHECK_FAILED', '모듈 활성화 여부를 확인할 수 없습니다')`를 던져 안전하게 차단.
2. **대행(impersonation) 우회 차단**:
   - `src/server/http/defineRoute.ts`: 대행 세션 분기(`x-impersonation-session`)가 return하기 전에도 `definition.module`이 있으면 `withImpersonation` 세션을 열어 `assertModuleEnabled`를 동일 회사 기준으로 실행. 꺼진 모듈 라우트 대행 호출 시 `403 MODULE_DISABLED` + DB 쓰기 0 보장.
3. **멤버십 확인 선행(순서 정비)**:
   - `defineRoute.ts`의 `authorize` 내부에서 멤버십 조회/검증을 `assertModuleEnabled`보다 먼저 수행. 비회원/타 회사 접근 시 멤버십 에러(`403 FORBIDDEN`)가 먼저 발생하여 모듈 활성화 여부 정보가 외부로 누출되지 않도록 차단.
4. **실제 v2 라우트 2개 연결**:
   - `src/app/api/v2/journal-entries/route.ts`: `module: 'F'` (재무) 연결.
   - `src/app/api/v2/sales-orders/route.ts`: `module: 'S'` (영업) 연결.
   - 신규 `tests/pg/wl4_modules_routes.test.ts`에 두 라우트의 비활성화 시 403 차단 및 DB 쓰기 0 검증 추가.
5. **무관한 재포맷 되돌림**:
   - `src/server/http/defineRoute.ts`의 무관한 줄바꿈/주석 합치기(+77/-60)를 333730a1 원본 형태로 전면 복원하고 module/impersonation 변경점만 남김 (197줄로 200줄 래칫 엄격 준수).
6. **시험 순서 의존 제거**:
   - `tests/pg/wl4_modules.test.ts`: 2절 (a)가 1절 (e)의 상태에 의존하지 않고 독립된 식별자로 기본값(전부 true)을 검증하도록 수정, 각 테스트가 필요한 상태를 자체 설정·원복.

---

## 4. 검증 결과 (포그라운드 실행 로그 원문 요약)

### 4.1 TypeScript 타입 검사 (`npx tsc --noEmit`)
- 실행 결과: **Exit Code 0** (0 에러, 무결성 확인)

### 4.2 단위 테스트 (`src/server/http/__tests__/defineRouteModule.test.ts`)
```
 RUN  v4.1.12 A:/lanes/pgr26-wl4b

 Test Files  1 passed (1)
      Tests  4 passed (4)
   Start at  22:42:51
   Duration  443ms (transform 100ms, setup 0ms, import 239ms, tests 14ms, environment 0ms)
```

### 4.3 UI 컴포넌트 테스트 (`src/components/sidebar/__tests__/SidebarMenuList.ui.test.tsx`)
```
 RUN  v4.1.12 A:/lanes/pgr26-wl4b

 Test Files  1 passed (1)
      Tests  4 passed (4)
   Start at  22:42:57
   Duration  1.71s (transform 233ms, setup 0ms, import 660ms, tests 66ms, environment 802ms)
```

### 4.4 PG 통합 및 보안 RLS 테스트 (`tests/pg/wl4_modules.test.ts` & `tests/pg/wl4_modules_routes.test.ts`)
```
 RUN  v4.1.12 A:/lanes/pgr26-wl4b

 Test Files  2 passed (2)
      Tests  19 passed (19)
   Start at  22:42:40
   Duration  5.23s (transform 522ms, setup 0ms, import 1.26s, tests 3.51s, environment 0ms)
```

- 세부 19개 테스트 통과 내역:
  - `wl4_modules.test.ts` (12건):
    - DB 계층 보안 및 RLS 권한 검증 (cobil_app 쓰기 차단, 일반 사용자 set_company_feature_module 차단, 운영자 함수 성공, 테넌트 격리)
    - 모듈 카탈로그 및 readFeatureFlags API 검증 (기본값 전부 켜짐 독립 검증, modules 맵 포함, /api/v2/me/flags 응답)
    - defineRoute 모듈 차단 및 허용 검증 (F 차단 403, I 허용 201, 미지정 라우트 유지 200)
  - `wl4_modules_routes.test.ts` (7건):
    - POST /api/v2/journal-entries: F 모듈 꺼짐 시 403 MODULE_DISABLED 및 DB 쓰기 0
    - POST /api/v2/sales-orders: S 모듈 꺼짐 시 403 MODULE_DISABLED 및 DB 쓰기 0
    - readCompanyModules: 42P01 외의 DB 에러 발생 시 예외 throw
    - assertModuleEnabled: DB 오류 시 503 MODULE_CHECK_FAILED HttpError 발생
    - defineRoute: 모듈 확인 불가(503) 시 요청 차단 및 DB 쓰기 0
    - 꺼진 모듈 라우트를 대행 세션으로 호출 시 403 MODULE_DISABLED 반환 및 DB 쓰기 0
    - 다른 회사 ID + 꺼진 모듈: 비회원에게 MODULE_DISABLED 대신 403 FORBIDDEN 반환

### 4.5 기존 연동 라우트 회귀 테스트
- `tests/pg/w4_f_journal.test.ts`: **11 passed (11)**
- `tests/pg/w4_f_journal_atomicity.test.ts`: **3 passed (3)**
- `tests/pg/pgr2c_sales_order_limit.test.ts`: **2 passed (2)**
- `tests/pg/pgr8_r1_sales_purchase.test.ts`: **12 passed (12)**

---

## 5. 변경된 파일 목록 (`owns` 범위 준수 대조)

| 파일 경로 | 수정/신규 | 소유권(owns) 대조 | 라인 수 / 비고 |
|---|:---:|:---:|:---:|
| `db/migrations/0037_feature_modules.sql` | 신규 | 일치 | 0037 단독 사용 |
| `src/server/modules/catalog.ts` | 신규 | 일치 (`src/server/modules/**`) | W4 15+ 묶음 정의 |
| `src/server/modules/readModules.ts` | 수정 | 일치 (`src/server/modules/**`) | fail-open 제거 (42P01만 폴백) |
| `src/server/modules/checkModule.ts` | 수정 | 일치 (`src/server/modules/**`) | 503 MODULE_CHECK_FAILED 처리 |
| `src/server/modules/index.ts` | 신규 | 일치 (`src/server/modules/**`) | 모듈 배럴 export |
| `src/server/auth/readFeatureFlags.ts` | 수정 | 일치 | W4 modules 포함 |
| `src/contexts/FeatureFlagContext.tsx` | 수정 | 일치 | `isModuleEnabled` 제공 |
| `src/server/http/defineRoute.ts` | 수정 | 일치 | 197줄 (200줄 래칫 준수, 재포맷 복원) |
| `src/components/sidebar/SidebarMenuList.tsx` | 수정 | 일치 | 194줄 (200줄 래칫 준수) |
| `src/app/api/v2/journal-entries/route.ts` | 수정 | 일치 | `module: 'F'` 실제 연결 |
| `src/app/api/v2/sales-orders/route.ts` | 수정 | 일치 | `module: 'S'` 실제 연결 |
| `src/server/http/__tests__/defineRouteModule.test.ts` | 수정 | 일치 (`src/server/http/__tests__/**`) | 503 케이스 포함 4건 |
| `src/components/sidebar/__tests__/SidebarMenuList.ui.test.tsx` | 신규 | 일치 (`src/components/sidebar/__tests__/**`) | UI 테스트 4건 |
| `tests/pg/wl4_modules.test.ts` | 수정 | 일치 (`tests/pg/wl4_*.test.ts`) | 순서 의존성 제거 12건 |
| `tests/pg/wl4_modules_routes.test.ts` | 신규 | 일치 (`tests/pg/wl4_modules_routes.test.ts`) | 실제 라우트/보정 7건 |
| `REPORT_PGR24-WL4.md` | 수정 | 일치 | 본 보고서 |

- `owns` 밖의 파일 수정: **0건 (일체 없음)**
- 커밋 및 푸시: PLAN.md 및 사용자 지시에 따라 **미수행**.
