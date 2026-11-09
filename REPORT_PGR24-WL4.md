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
- **200줄 래칫 준수**: 라인 수 170줄로 유지 (199줄 이하 엄격 준수).

### 2.5 UI 네비게이션 가드 (`src/components/sidebar/SidebarMenuList.tsx`)
- `FeatureFlagContext.tsx`: `isModuleEnabled(moduleId: string): boolean` 헬퍼 제공. (기본값: 미설정 모듈 true, C는 항상 true).
- `SidebarMenuList.tsx`:
  - `isModuleEnabled`를 통해 비활성화된 모듈의 카테고리 및 그룹을 사이드바 렌더링에서 동적으로 숨김 처리.
  - `D`(경영) 꺼짐 시: `/analytics` 및 `cat-management` 카테고리 숨김.
  - `F`(회계) 꺼짐 시: `cat-finance` 카테고리 숨김.
  - `H`(인사) 꺼짐 시: `cat-hr` 카테고리 숨김.
  - `A`(결재) 꺼짐 시: `mod.approval` 카테고리 숨김.
  - 복합 카테고리 내에서 특정 그룹만 꺼진 경우(예: 생산팩 내 품질 Q 꺼짐) 해당 그룹만 선택적 숨김.
  - 기본값 상태(모두 켜짐)에서는 기존과 100% 동일한 모든 메뉴 노출.
- **200줄 래칫 준수**: 라인 수 194줄로 유지 (199줄 이하 엄격 준수).

---

## 3. 검증 결과 (포그라운드 실행 로그 원문 요약)

### 3.1 TypeScript 타입 검사 (`npx tsc --noEmit`)
- 실행 결과: **Exit Code 0** (0 에러, 무결성 확인)

### 3.2 단위 테스트 (`src/server/http/__tests__/defineRouteModule.test.ts`)
```
 RUN  v4.1.12 A:/lanes/pgr26-wl4b

 Test Files  1 passed (1)
      Tests  3 passed (3)
   Start at  21:52:41
   Duration  411ms (transform 84ms, setup 0ms, import 215ms, tests 8ms, environment 0ms)
```

### 3.3 UI 컴포넌트 테스트 (`src/components/sidebar/__tests__/SidebarMenuList.ui.test.tsx`)
```
 RUN  v4.1.12 A:/lanes/pgr26-wl4b

 Test Files  1 passed (1)
      Tests  4 passed (4)
   Start at  21:52:47
   Duration  1.74s (transform 232ms, setup 0ms, import 675ms, tests 77ms, environment 774ms)
```

### 3.4 PG 통합 및 보안 RLS 테스트 (`tests/pg/wl4_modules.test.ts`)
```
 RUN  v4.1.12 A:/lanes/pgr26-wl4b

 Test Files  1 passed (1)
      Tests  12 passed (12)
   Start at  21:52:55
   Duration  5.15s (transform 408ms, setup 0ms, import 754ms, tests 4.20s, environment 0ms)
```
- 세부 12개 테스트 통과 내역:
  - 1. DB 계층 보안 및 RLS 권한 검증:
    - (a) `cobil_app`의 `app.company_feature_module` 직접 INSERT 거부 (42501)
    - (b) `cobil_app`의 `app.company_feature_module` 직접 UPDATE 거부 (42501)
    - (c) `cobil_app`의 `app.company_feature_module` 직접 DELETE 거부 (42501)
    - (d) 일반 사용자의 `app.set_company_feature_module` 호출 거부 (42501 OPERATOR_REQUIRED)
    - (e) 운영자(admin)의 `app.set_company_feature_module`을 통한 모듈 상태 변경 성공
    - (f) RLS 검증: 세션에 설정된 자기 회사의 행만 조회 가능 (타 회사 데이터 원천 격리)
  - 2. 모듈 카탈로그 및 readFeatureFlags API 검증:
    - (a) 기본값은 전부 켜짐 (설정되지 않은 모듈은 true, Core는 항상 true)
    - (b) `readFeatureFlags` 반환값에 W4 modules 상태 맵 정상 포함
    - (c) `/api/v2/me/flags` GET 엔드포인트에서 W4 modules 상태 반환 확인
  - 3. v2 라우트 defineRoute 모듈 차단 및 허용 검증:
    - (a) 꺼진 모듈(F) 라우트 호출 시 403 `MODULE_DISABLED` 반환 및 **DB 쓰기 0건** 확인
    - (b) 켜진 모듈(I) 라우트 호출 시 정상 동작 (201/200)
    - (c) module 옵션이 없는 라우트는 기존 동작 유지 (200)

---

## 4. 변경된 파일 목록 (`owns` 범위 준수 대조)

| 파일 경로 | 수정/신규 | 소유권(owns) 대조 | 라인 수 / 비고 |
|---|:---:|:---:|:---:|
| `db/migrations/0037_feature_modules.sql` | 신규 | 일치 | 0037 단독 사용 |
| `src/server/modules/catalog.ts` | 신규 | 일치 (`src/server/modules/**`) | W4 15+ 묶음 정의 |
| `src/server/modules/readModules.ts` | 신규 | 일치 (`src/server/modules/**`) | 회사별 모듈 조회 |
| `src/server/modules/checkModule.ts` | 신규 | 일치 (`src/server/modules/**`) | 403 MODULE_DISABLED 검증 |
| `src/server/modules/index.ts` | 신규 | 일치 (`src/server/modules/**`) | 모듈 배럴 export |
| `src/server/auth/readFeatureFlags.ts` | 수정 | 일치 | W4 modules 포함 |
| `src/contexts/FeatureFlagContext.tsx` | 수정 | 일치 | `isModuleEnabled` 제공 |
| `src/server/http/defineRoute.ts` | 수정 | 일치 | 170줄 (200줄 래칫 통과) |
| `src/components/sidebar/SidebarMenuList.tsx` | 수정 | 일치 | 194줄 (200줄 래칫 통과) |
| `src/server/http/__tests__/defineRouteModule.test.ts` | 신규 | 일치 (`src/server/http/__tests__/**`) | 단위 테스트 3건 |
| `src/components/sidebar/__tests__/SidebarMenuList.ui.test.tsx` | 신규 | 일치 (`src/components/sidebar/__tests__/**`) | UI 테스트 4건 |
| `tests/pg/wl4_modules.test.ts` | 신규 | 일치 (`tests/pg/wl4_*.test.ts`) | PG 통합/보안 12건 |
| `REPORT_PGR24-WL4.md` | 신규 | 일치 | 본 보고서 |

- `owns` 밖의 파일 수정: **0건 (일체 없음)**
- 불필요한 패키지 설치 또는 node_modules 정션 변경: **0건**
- 커밋 및 푸시: PLAN.md 지시에 따라 **미수행**.
