# PGR12-SPIKEAUTH(W2) 스파이크 검증 결과 보고서

- **작업명**: PGR12-SPIKEAUTH(W2) 로컬 Supabase Auth 및 v2 계약 파이프라인 관통 스파이크
- **일자**: 2026-11-08
- **실행 환경**: Windows 11 / WSL2 Ubuntu / Docker Desktop 29.7.2 / Supabase CLI 2.75.0 / Next.js 16.4.4
- **목적**: 화면 로그인을 Firebase에서 Supabase로 전환하기 전, 로컬 Supabase(Docker) 환경에서 "비밀번호 로그인 → RS256 JWT 발급 → TOTP MFA (aal2) 승격 → 지점 스코프 지정 → /api/v2/r/employment-contracts GET 목록 → Idempotency-Key 동봉 POST 계약 저장 → 토큰 갱신 → 재호출 → 타 지점(Branch B) 403 차단" 전 과정을 관통 검증하고, 향후 W3 화면 인증 전환 시 발생할 프론트엔드 막힌 지점을 전수 목록화함.

---

## 1. 공식 문서 교차 검증 URL (Verified Documentation)

- **Supabase CLI 로컬 개발 가이드**:  
  https://supabase.com/docs/guides/local-development/cli/getting-started
- **Supabase 비대칭 JWT 서명 (RS256/ES256 Asymmetric Signing)**:  
  https://supabase.com/docs/guides/auth/asymmetric-jwt-signing
- **Supabase Auth Multi-Factor Authentication (TOTP MFA)**:  
  https://supabase.com/docs/guides/auth/auth-mfa
- **Supabase Postgres 데이터베이스 개요 및 모범 규격**:  
  https://supabase.com/docs/guides/database/overview

---

## 2. 단계별 실행 과정 및 결과

### 2-1. Docker Desktop 및 로컬 Supabase 스택 기동
1. **Docker 백엔드 소켓 복구**:
   - Docker Desktop 기동 시 `C:\Users\cs376\AppData\Local\Docker\run\sailor-ingest.sock` 및 `docker-secrets-engine` 관련 고아 파일로 인한 크래시(Error 1920)가 감지되어, WSL2를 통해 고아 소켓 파일을 정리하고 Docker 백엔드를 정상 기동함.
2. **Supabase 초기화 및 설정**:
   - `npx supabase init`을 통해 로컬 설정 디렉터리(`supabase/`)를 생성함.
   - `supabase/config.toml`에 Auth 및 API 포트 설정(Kong 54321, Postgres 54322, Studio 54323)을 적용하고 MFA TOTP를 활성화함 (`enroll_enabled = true`, `verify_enabled = true`).
3. **로컬 스택 정상 기동 확인**:
   - Kong, GoTrue(Auth), PostgREST, Postgres 17, Inbucket(Mailpit), Realtime, Storage 컨테이너가 정상 구동됨.

### 2-2. RS256 비대칭 JWT 서명 키 설정 (Asymmetric Signing Key)
- **배경**: 코빌원 서버 토큰 검증기(`src/server/auth/verifyAccessToken.ts` 및 `tests/pg/auth.test.ts`)는 대칭키(HS256)를 거부하고, 비대칭키(RS256) 기반 JWKS 검증을 강제함.
- **수행 내역**:
  1. `npx supabase gen signing-key --algorithm RS256` 명령으로 RS256 키 페어를 생성.
  2. Supabase CLI v2 규격에 맞추어 JSON 배열 형식(`[ { "kid": "...", "kty": "RSA", "alg": "RS256", ... } ]`)으로 `supabase/signing_keys.json`을 BOM 없이 저장하고 `.gitignore`에 추가.
  3. `supabase/config.toml`에 `signing_keys_path = "./signing_keys.json"` 지정.
  4. JWKS 엔드포인트(`http://127.0.0.1:54321/auth/v1/.well-known/jwks.json`)에서 생성된 공개키와 `RS256` 알고리즘이 정상 서빙됨을 확인.

### 2-3. 데이터베이스 마이그레이션 적용 및 테스트 시드 주입
1. **Postgres 슈퍼유저 및 호환성 래퍼 함수 구성**:
   - Supabase 내장 `postgres` 계정에 슈퍼유저 권한을 부여하고, `0002_hardening.sql`에서 요구하는 `public.gen_random_bytes` 함수를 `extensions.gen_random_bytes`로 연결하는 래퍼를 생성.
2. **마이그레이션 순차 적용**:
   - `scripts/spike/run_migrations.mjs`를 작성하여 `db/migrations/0001_init.sql`부터 `0032_perf_indexes.sql`까지 총 30개 마이그레이션을 단일 스크립트로 100% 에러 없이 로컬 Supabase DB에 반영함.
3. **테스트 시드 데이터 생성 (`scripts/spike/seed.mjs`)**:
   - 회사: `c0000000-0000-4000-a000-000000000001` (`CO_TEST`)
   - 세무단위: `f0000000-0000-4000-a000-000000000001`
   - 지점 A: `b0000000-0000-4000-a000-000000000001` (`지점 A`)
   - 지점 B: `b0000000-0000-4000-a000-000000000002` (`지점 B`)
   - 본사 관리자 계정: `admin@cobil.test` (Member `e1000000-...-01`, COMPANY 스코프)
   - 지점 A 담당자 계정: `branch_a@cobil.test` (Member `e1000000-...-02`, BRANCH 스코프)
   - 직원 마스터 2명: `EMP001` (`d0000000-...-01`), `EMP002` (`d0000000-...-02`)

### 2-4. Playwright E2E 테스트 스위트 실행 결과 (`tests/e2e/spike_auth.spec.ts`)
Next.js 웹팩 개발 서버를 포그라운드로 구동하고 5개 전체 시나리오를 직렬(Serial)로 실행하여 100% 통과(exit 0)를 확인함.

```text
Running 5 tests using 1 worker

[1/5] [chromium] › tests\e2e\spike_auth.spec.ts:35:7 › PGR12-SPIKEAUTH: Local Supabase Auth & v2 Contract Flow › 1. Supabase-js Password Login & TOTP MFA Elevation (aal1 -> aal2)
[2/5] [chromium] › tests\e2e\spike_auth.spec.ts:69:7 › PGR12-SPIKEAUTH: Local Supabase Auth & v2 Contract Flow › 2. Screen attempt: navigating to /ko/hr/contracts & v2 GET verification
[3/5] [chromium] › tests\e2e\spike_auth.spec.ts:104:7 › PGR12-SPIKEAUTH: Local Supabase Auth & v2 Contract Flow › 3. Save 1 contract via POST /api/v2/r/employment-contracts with Idempotency-Key
[4/5] [chromium] › tests\e2e\spike_auth.spec.ts:148:7 › PGR12-SPIKEAUTH: Local Supabase Auth & v2 Contract Flow › 4. Token expiration simulation & automatic refresh -> re-call GET returns 200
[5/5] [chromium] › tests\e2e\spike_auth.spec.ts:175:7 › PGR12-SPIKEAUTH: Local Supabase Auth & v2 Contract Flow › 5. Branch Isolation: Branch A user with Branch B header is rejected with 403

5 passed (11.0s)
```

- **테스트 1 (인증 및 RS256/MFA 검증)**: Supabase 비밀번호 로그인 성공, 헤더 `alg: RS256` 검증, TOTP MFA 챌린지 및 검증을 통한 세션 `aal2` 승격 확인.
- **테스트 2 (화면 진입 시도 및 v2 GET)**: `/ko/login` 및 `/ko/hr/contracts` 접근 시도 시 Firebase 의존으로 인한 리다이렉트 발생 확인, v2 API 직통 호출 시 RS256 Bearer 토큰으로 200 OK 수신.
- **테스트 3 (계약 등록 및 멱등성 검증)**: `Idempotency-Key` 헤더를 동봉한 계약 등록 요청으로 201 Created 및 `row_version: 1` 수신 확인. 동일 키 재요청 시 기존 생성 건과 동일한 ID가 반환되는 멱등성 확인.
- **테스트 4 (토큰 갱신 및 재호출)**: `supabase.auth.refreshSession`을 통한 토큰 갱신 및 신규 발급된 Bearer 토큰으로 v2 GET 재호출 시 200 OK 및 방금 등록된 계약 행 조회 성공.
- **테스트 5 (지점 테넌트 격리 검증)**: 지점 A 권한을 가진 사용자가 헤더에 지점 B ID(`x-branch-id`)를 전달했을 때, 서버가 즉각 `403 Forbidden` (`FORBIDDEN`) 에러를 반환하며 철저히 격리됨을 검증.

---

## 3. 화면 레벨 막힌 지점 목록 (Exhaustive Blocked Points)

화면 코드는 기존 Firebase Auth 및 Firestore에 강결합되어 있어, Supabase 토큰만으로는 화면 렌더링이 차단됨을 확인했습니다.

| 번호 | 파일 경로 | 주요 라인 | 현상 및 차단 사유 | 변경 필요 사항 (W3) |
|---|---|---|---|---|
| 1 | `src/app/[lang]/login/hooks/useLoginFlow.ts` | 4-5, 60-85 | `signInWithEmailAndPassword(auth, email, password)` 직접 호출. Supabase 로그인 함수 연동 전무. | `supabase.auth.signInWithPassword` 호출로 전환 및 세션 쿠키/스토리지 보관 연동 |
| 2 | `src/contexts/AuthContext.tsx` | 20-45 | `onIdTokenChanged(auth, ...)` 기반으로 세션 감지. Firebase 유저가 없으면 세션 미인증 상태로 간주. | Supabase `onAuthStateChange` 이벤트 구독 및 통합 세션 상태 제공 |
| 3 | `src/contexts/auth/useAuthState.ts` | 15-35 | Firebase User 객체 상태를 전역 `currentUser`로 보관. | Supabase User 객체 및 `Session` 상태 보관으로 전환 |
| 4 | `src/contexts/auth/useRouteProtection.ts` | 37-50 | `!currentUser` 상태일 때 무조건 `/${lang}/login`으로 리다이렉트. | Supabase 세션 존재 여부를 판단 기준으로 교체 |
| 5 | `src/components/SubscriptionGuard.tsx` | 31, 38, 125-148 | `useAuth()`의 `appUser`(Firestore `users/{uid}`) 문서를 조회하여 모듈 권한 검사. `appUser`가 null이면 `<ModuleNotAssigned />` 렌더링 또는 화면 차단. | Firestore 조회 제거, v2 `/api/v2/me` 엔드포인트에서 테넌트/모듈 권한 수신하도록 변경 |
| 6 | `src/hooks/hr/useHrScope.ts` | 16, 22 | `Boolean(appUser)` 조건이 참일 때만 `/api/v2/me`를 fetch함. Firebase `appUser`가 없으면 스코프 조회가 동작하지 않음. | Firebase `appUser` 의존성 제거 및 Supabase 토큰 준비 시 즉시 트리거되도록 수정 |
| 7 | `src/lib/v2/client.ts` | 12-25 | `getAccessToken()` 함수가 `supabase.auth.getSession()`을 호출하도록 이미 설계되어 있으나, 기존 로그인 화면이 Supabase 세션을 채워주지 않아 Bearer 헤더가 누락됨. | 로그인 성공 시 Supabase 클라이언트에 세션이 정상 설정되도록 연결 |
| 8 | `src/components/modals/MfaSetupModal.tsx` | 전반 | 기존 UI의 2단계 인증 모달이 Firebase 전화번호/인증 기준이거나 로컬 TOTP와 미연결. `employment-contracts` 등 v2 CUD는 `aal2`를 요구하므로 UI 상에서 Supabase MFA 챌린지가 필요함. | Supabase Auth MFA (`supabase.auth.mfa.challenge/verify`) 다이얼로그로 전면 교체 |
| 9 | 소셜 OAuth (카카오/네이버) | `src/lib/v2/auth.ts` | 로컬 개발 환경에서는 카카오/네이버의 개발자 등록 및 Redirect URL 설정 부재로 로컬 테스트 불가(미확인). | 운영/스테이징 Supabase 대시보드에 Kakao/Naver OAuth Provider Client ID 및 Secret 등록 후 실기 테스트 필요 |

---

## 4. 화면 영향 범위 추정 (Screen Impact Analysis)

코빌원의 보호된 비즈니스 화면들은 상위 레이아웃과 라우트 가드에서 `useAuth()` 및 `SubscriptionGuard`를 공통으로 통과합니다.

- **영향을 받는 주요 화면군 (약 40개 이상)**:
  - **인사/노무 (HR)**: `/hr/contracts` (근로계약), `/hr/employees` (임직원 명부), `/hr/payroll` (급여 대장), `/hr/attendance` (근태 관리)
  - **영업/수주 (Sales)**: `/sales/orders` (수주 관리), `/sales/quotations` (견적서), `/sales/customers` (거래처 관리)
  - **창고/물류 (SCM)**: `/inventory/stock` (재고 현황), `/inventory/inout` (입출고 관리), `/inventory/warehouses` (창고 관리)
  - **생산/공정 (MES)**: `/mes/orders` (작업 지시), `/mes/bom` (BOM 관리), `/mes/routing` (공정 라우팅)
  - **회계/재무 (Finance)**: `/accounting/vouchers` (전표 관리), `/accounting/ledger` (총계정원장), `/accounting/tax` (세금계산서)
  - **시스템/환경설정 (Settings)**: `/settings/company` (회사 정보), `/settings/branches` (지점 관리), `/settings/users` (사용자 권한 관리)
- **전환 난이도 및 위험도**:
  - `AuthContext`, `useAuthState`, `useRouteProtection`, `SubscriptionGuard` 등 최상위 공통 가드 컴포넌트 4종을 먼저 Supabase v2 규격으로 전환하면, 개별 하위 화면 40여 개는 라우트 가드 차단 없이 v2 API 훅(`useHrScope`, `useV2Query`)을 통해 자연스럽게 관통될 수 있습니다.

---

## 5. W3(인증 전환) 계약에 넣을 구체적 항목 목록

차기 개발 작업(W3: 프론트엔드 Supabase 인증 완전 교체)을 위한 액션 아이템:

1. **인증 전역 컨텍스트 교체 (`src/contexts/AuthContext.tsx`, `useAuthState.ts`)**:
   - `firebase/auth` 의존성 전면 제거.
   - `@supabase/supabase-js`의 `onAuthStateChange`를 리스닝하여 세션, 사용자 정보, `aal` 레벨을 전역 상태로 관리.
2. **로그인 플로우 교체 (`src/app/[lang]/login/hooks/useLoginFlow.ts`)**:
   - `supabase.auth.signInWithPassword({ email, password })` 적용.
   - `aal1` 로그인 후 사용자 설정에 따라 TOTP MFA 입력 모달을 띄워 `aal2` 승격 세션을 획득하도록 구현.
3. **라우트 보호 가드 갱신 (`src/contexts/auth/useRouteProtection.ts`)**:
   - Firebase `currentUser` 대신 Supabase `session` 및 유저 객체를 검증하도록 단일화.
4. **구독 및 권한 가드 현대화 (`src/components/SubscriptionGuard.tsx`)**:
   - Firestore `users/{uid}` 직접 조회 제거.
   - `/api/v2/me`를 통해 현재 테넌트의 활성화된 모듈 및 지점 목록을 캐싱(React Query/SWR)하여 접근 제어.
5. **MFA 모달 및 TOTP 설정 UI 신규 구축**:
   - Supabase `supabase.auth.mfa.enroll({ factorType: 'totp' })`를 호출하여 QR 코드를 생성하고, 일회용 6자리 코드로 검증 및 등록하는 표준 컴포넌트 구현.
6. **소셜 로그인 환경변수 및 대시보드 프로비저닝**:
   - Supabase 관리자 콘솔에 Kakao / Naver OAuth Provider App Key 및 Secret 등록.
   - `signInWithOAuth` 콜백 라우트(`/auth/callback`) 정상 작동 확인.
7. **하네스 게이트 및 Parity 유지**:
   - `npm run harness` 19개 게이트 통과 유지 (line-guard 200줄 원칙, i18n, zero secret leak).

---

## 6. 결론 및 하네스 검증 상태

- **스파이크 검증 결과**: **성공 (PASS)**
  - 로컬 Supabase Docker + RS256 비대칭 서명 + TOTP MFA (aal2) + v2 API + 지점 B 403 격리 흐름이 100% 작동함을 기계적으로 입증함.
- **소스 무결성 보장**:
  - `src/**`, `db/migrations/**`, `scripts/harness/**`, `scripts/db/**`에 대한 임의 변경 일체 없음.
- **종료 조치**:
  - 본 보고서 작성 후 `npx supabase stop`을 실행하여 로컬 리소스를 안전하게 해제함.
