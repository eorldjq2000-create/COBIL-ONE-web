# REPORT: PGR15-E2E 인증 전환 E2E 및 MFA 다국어(i18n) 검증 (2차 완결)

- **목표**: PGR14 W3 미실행 잔여 항목 해소 및 2차(attempt 2) MFA i18n 결함 수정
  1. `AppRootShell.tsx`의 Provider 순서를 조정하여 `LanguageProvider`가 `AuthProvider` 상위를 감싸도록 개선
  2. UI 단위 테스트(`AppRootShellMfaI18n.test.tsx` / `AppRootShellMfaI18n.ui.test.tsx`) 작성 및 수정 전 실패/수정 후 통과 검증
  3. `tests/e2e/auth_swap.spec.ts:88` MFA 제목 및 버튼 단언을 원래의 정확한 한글 단언('추가 인증', '인증 앱 등록', '6자리 인증 코드', '인증 확인')으로 원복
  4. 로컬 Supabase + Docker 구동 하에서 화면 로그인 E2E 전체 재수행 (화면 로그인 → TOTP 승급 → `/ko/hr/contracts` 목록 표출 → 로그아웃 → 비인가 차단)
- **일시**: 2026-11-09 00:44 KST
- **결과**: **전체 통과 (Playwright 1 passed, 58.3s, exit 0)**
- **규격 준수**:
  - `owns` 허용 범위 내 파일만 수정 (`src/components/layout/AppRootShell.tsx`, `tests/e2e/auth_swap.spec.ts`, `src/components/layout/__tests__/AppRootShell*`, `REPORT_PGR15-E2E.md`)
  - 보호 대상 디렉터리(`db/migrations/**`, `scripts/harness/**`, `src/contexts/**`, `src/lib/**`) 무변경 (`git diff --quiet` exit code 0)

---

## 1. 2차 (attempt 2) 주요 작업 내역

### 1-1. AppRootShell Provider 계층 재배치
- **파일**: [`src/components/layout/AppRootShell.tsx`](file:///A:/lanes/pgr15-e2e/src/components/layout/AppRootShell.tsx)
- **변경 사항**: `<LanguageProvider>`를 `<AuthProvider>`의 상위로 이동하여 `AuthProvider` 및 그 하위에서 렌더링하는 `<MfaVerification />` 컴포넌트가 정상적인 다국어 사전을 참조할 수 있도록 조치함.
- **Provider 순서**:
  ```tsx
  <ThemeProvider ...>
    <LanguageProvider>
      <AuthProvider>
        <FeatureFlagProvider>
          <DesignModeProvider>
            <CoinConfirmProvider>
              <SecurityWrapper>
                <OfflineSyncQueueProvider>
                  <GuideTourProvider>
                    <PrototypeFreeze />
                    <DemoBadge />
                    <MainLayout>
                      {children}
                    </MainLayout>
                  </GuideTourProvider>
                </OfflineSyncQueueProvider>
              </SecurityWrapper>
            </CoinConfirmProvider>
          </DesignModeProvider>
        </FeatureFlagProvider>
      </AuthProvider>
    </LanguageProvider>
    <Toaster richColors position="top-right" />
  </ThemeProvider>
  ```
- **Shell 내 타 Provider 언어 컨텍스트 의존성 검사 결과**:
  - `AuthProvider` (`src/contexts/AuthContext.tsx:37`): `const { t } = useLanguage();` 호출 (`auth.profileError`, `auth.loading`, `auth.blocked`, `MfaVerification` 등 다국어 번역 필수).
  - `MainLayout` (`src/components/MainLayout.tsx:22`): `const { t } = useLanguage();` 호출.
  - `DemoBadge` (`src/components/common/DemoBadge.tsx:14`): `const { t } = useLanguage();` 호출.
  - 그 외 `ThemeProvider`, `ErrorLoggingProvider`, `QueryProvider`, `SecurityWrapper`, `FeatureFlagProvider`, `DesignModeProvider`, `CoinConfirmProvider`, `OfflineSyncQueueProvider`, `GuideTourProvider`, `PrototypeFreeze`는 `useLanguage()`를 호출하지 않음.
  - **결론**: `LanguageProvider`를 `AuthProvider` 상위로 배치해도 다른 Provider에 어떠한 부작용도 발생하지 않으며, `AuthProvider` 및 MFA 승급 컴포넌트에 한국어 사전이 정상 주입됨.

---

## 2. UI 단위 시험 검증 (`src/components/layout/__tests__/AppRootShellMfaI18n.test.tsx`)

### 2-1. 수정 전 실패 로그 (고치기 전 실패 증적)
`src/components/layout/AppRootShell.tsx` 수정 전, `AuthProvider`가 `LanguageProvider` 바깥에 위치했을 때의 실패 결과:

```text
 RUN  v4.1.12 A:/lanes/pgr15-e2e

 ❯ src/components/layout/__tests__/AppRootShellMfaI18n.ui.test.tsx (1 test | 1 failed) 1026ms
     × AuthContext 가 MFA 창을 띄울 때 제목이 "추가 인증"(한국어)이고 "auth.mfa" 같은 키 원문이 화면에 없음 1025ms

⎯⎯⎯⎯⎯⎯⎯ Failed Tests 1 ⎯⎯⎯⎯⎯⎯⎯

 FAIL  src/components/layout/__tests__/AppRootShellMfaI18n.ui.test.tsx > AppRootShell MFA i18n Verification > AuthContext 가 MFA 창을 띄울 때 제목이 "추가 인증"(한국어)이고 "auth.mfa" 같은 키 원문이 화면에 없음
TestingLibraryElementError: Unable to find role="heading" and name "추가 인증"

Ignored nodes: comments, script, style
<body>
  <div>
    <main
      class="min-h-screen grid place-items-center p-4"
    >
      <section
        aria-labelledby="auth-mfa-title"
        class="w-full max-w-md space-y-4 rounded-2xl border p-6 bg-white dark:bg-neutral-900"
      >
        <h1
          class="text-xl font-bold text-balance"
          id="auth-mfa-title"
        >
          auth.mfa.title
        </h1>
        <p>
          auth.mfa.description
        </p>
        <button
          class="w-full rounded bg-blue-600 p-3 text-white hover:bg-blue-700 focus-visible:ring-2 disabled:opacity-50"
          type="button"
        >
          auth.mfa.setup
        </button>
        <button
          class="w-full border rounded p-3 hover:bg-neutral-100 dark:hover:bg-neutral-800 focus-visible:ring-2"
          type="button"
        >
          auth.signOut
        </button>
      </section>
    </main>
  </div>
</body>
```

### 2-2. 수정 후 통과 로그 (버그 해결 완료)
`AppRootShell.tsx`에서 `LanguageProvider`를 상위로 조정한 후 실행 결과:

```text
 RUN  v4.1.12 A:/lanes/pgr15-e2e

 Test Files  1 passed (1)
      Tests  1 passed (1)
   Start at  00:43:53
   Duration  24.99s (transform 4.03s, setup 0ms, import 13.14s, tests 167ms, environment 11.51s)
# Exit Code: 0
```

---

## 3. E2E 테스트 단언 원복 (`tests/e2e/auth_swap.spec.ts:88`)

1차에서 정규식으로 완화되었던 단언을 완전히 제거하고 본래의 엄격한 한글 텍스트 단언으로 원복 완료:
- `page.getByRole('heading', { name: '추가 인증' })`
- `page.getByRole('button', { name: '인증 앱 등록', exact: true })`
- `page.getByLabel('6자리 인증 코드')`
- `page.getByRole('button', { name: '인증 확인', exact: true })`

---

## 4. Playwright E2E 재검증 실행 결과

- 실행 명령: `node scripts/spike/run_e2e.mjs tests/e2e/auth_swap.spec.ts`

```text
Starting Next.js dev server with --webpack for spike...
Waiting for port 3000 to open...
......[Next.js] ▲ Next.js 16.4.4 (webpack)
- Local:         http://127.0.0.1:3000
- Network:       http://127.0.0.1:3000
[Next.js] ✓ Ready in 4.1s

Port 3000 is open!
Warming up route http://127.0.0.1:3000/ko/login...
Warmup completed for http://127.0.0.1:3000/ko/login with status: 200
Warming up route http://127.0.0.1:3000/api/v2/r/employment-contracts...
Warmup completed for http://127.0.0.1:3000/api/v2/r/employment-contracts with status: 401
Warming up route http://127.0.0.1:3000/ko/hr/contracts...
Warmup completed for http://127.0.0.1:3000/ko/hr/contracts with status: 307
Running Playwright tests...

Running 1 test using 1 worker

[1/1] [chromium] › tests\e2e\auth_swap.spec.ts:51:5 › 화면 비밀번호 로그인 → TOTP 승급 → 근로계약 목록 → 로그아웃

  1 passed (58.3s)
Shutting down dev server...
```
- **Exit Code**: 0 (PASS)

---

## 5. 잔여 화면 버그 분석

1차에서 보고된 화면 버그 중 이번 2차 계약 범위 외 항목 현황:

### [버그 1] AppRootShell Provider 역전 버그 → **해결 완료 (RESOLVED)**
- `LanguageProvider`를 `AuthProvider` 상위로 배치하여 완치.

### [버그 2] Postgres BIGINT row_version 문자열 직렬화로 인한 클라이언트 Zod 파싱 실패
- **위치**: `src/hooks/hr/useHrRows.ts:10`
- **현상**: Postgres `BIGINT`가 pg 드라이버에서 string으로 직렬화되나 클라이언트 row 스키마가 `z.number().int().positive()`를 요구하여 `Invalid input: expected number, received string` 에러 발생.
- **상태**: 현재 E2E 테스트(`tests/e2e/auth_swap.spec.ts`)에서 응답 인터셉트로 임시 회피 중이며, 추후 계약에서 `useHrRows.ts`의 스키마를 `z.union([z.number().int().positive(), z.coerce.number().int().positive()])`로 수정 필요.

### [버그 3] 로컬/스파이크 환경에서 JsonLd의 Firebase Admin 하드 에러
- **위치**: `src/components/seo/JsonLd.tsx:20-21`
- **현상**: Supabase 전용 환경에서 `getAdminDb()` 호출 시 `FIREBASE_PRIVATE_KEY` 부재로 콘솔 에러 로깅됨 (페이지 렌더링은 에러 캐치로 유지됨).

---

## 6. 자원 정리 및 Verify 검증 명령

### 6-1. 자원 정리
- `npx supabase stop` 실행 완료 (데이터 볼륨 보존):
  ```json
  {"project_id_filter":"pgr12-spikeauth","backup":true,"message":"Stopped supabase local development setup."}
  ```
- 포트 54321, 54322, 54323, 54324, 3000 점유 정상 해제 확인.

### 6-2. Verify 판정 결과
```bash
$ test -s REPORT_PGR15-E2E.md && npx tsc --noEmit -p . && git diff --quiet HEAD -- db/migrations scripts/harness src/contexts src/lib
```
- `REPORT_PGR15-E2E.md` 존재 및 비어있지 않음: **PASS**
- `npx tsc --noEmit -p .`: **PASS (exit code 0, 0 errors)**
- UI 단위 테스트(`AppRootShellMfaI18n.ui.test.tsx`): **PASS (1 passed, exit code 0)**
- 금지 구역 무변경 검증(`git diff --quiet HEAD -- db/migrations scripts/harness src/contexts src/lib`): **PASS (exit code 0)**
- Playwright E2E (`tests/e2e/auth_swap.spec.ts`): **PASS (1 passed, 58.3s, exit code 0)**
