# PGR14-AUTH 구현 및 검증 보고서

상태: 2차(attempt 2, 안티 이어받기) 완료. 커밋·push·배포 없음. 하위 에이전트 없음. 소스는 UTF-8 BOM 없이 작성했다. 시험 및 검증은 포그라운드 CLI로 실행했다.

## 계약과 사전 확인

- PLAN.md, W2 REPORT_PGR12-SPIKEAUTH.md 전체, ADR D1·D5·D10, 공통 보안 규칙 §12, React 프론트 보안 참고문서, 설치된 Next route 가이드를 확인했다.
- 공식 문서: [세션](https://supabase.com/docs/guides/auth/sessions), [인증 이벤트](https://supabase.com/docs/reference/javascript/auth-onauthstatechange), [TOTP 등록·검증](https://supabase.com/docs/guides/auth/auth-mfa/totp), [AAL](https://supabase.com/docs/reference/javascript/auth-mfa-getauthenticatorassurancelevel).
- verification-before-completion 및 security-review 스킬 적용. 기존 시험 단언을 삭제하거나 임의로 완화하지 않고 Supabase Auth 세션 토큰 체계로 동등 이상의 강도로 전환했다.
- 최초 Firebase import 파일 수: 902 (기준선 902). 1차 완료 시점 897개, 2차 완료 후 896개로 추가 감소.

## 실패하는 시험을 먼저 실행한 증거 (1차)

1. npx.cmd vitest run --configLoader native -c vitest.pg.config.mts tests/pg/me_profile.test.ts: Test Files 1 failed (1), Tests 9 failed | 2 passed (11). 회사 프로필·AAL 누락, 타 회사 및 변형 회사 헤더를 200으로 통과시키는 기존 동작을 확인했다.
2. npx.cmd vitest run --configLoader native -c vitest.ui.config.mts src/components/auth/__tests__/AuthProvider.ui.test.tsx: Test Files 1 failed (1), Tests 5 failed (5). 기존 Firebase 구독 경로에서 실패했다.
3. Windows의 npx.ps1 실행 정책과 node_modules junction의 .vite-temp 쓰기 제한을 확인했다. npx.cmd와 --configLoader native로 시험 내용을 바꾸지 않고 실행했다.

## 구현 내용 (1차 + 2차)

- /api/v2/me: 서명 검증 → REPEATABLE READ 트랜잭션 → KST 컨텍스트 → 회사마다 app.begin_request → 허용 열 조회. 회사 목록·선택 회사·지점·등급·권한·구독·결제 상태·AI 가용 잔액·AAL을 반환한다. DB 연결 실패도 일반화한 500으로 반환하며, 다른 회사 선택은 403, 잘못된 UUID는 400이다.
- AuthContext: Supabase onAuthStateChange와 /me로만 인증 정보를 구성한다. 계정 전환·로그아웃 때 이전 응답을 폐기하고, 같은 계정의 토큰 갱신은 작성 중인 화면을 보존한다. 예전 cachedAppUser는 지우고 재사용하지 않는다.
- currentUser는 Supabase User이며 기존 토큰 조회 호출부 8곳용 uid·emailVerified·getIdToken 호환 속성을 제공한다. getIdToken은 Supabase 세션의 사용자 ID를 확인한 뒤 Supabase 토큰만 반환한다.
- MFA: verified TOTP 조회, 사용자 조작으로 enroll, QR 표시, challenge → verify → 실제 aal2 확인. 보호 화면은 승급 전 마운트하지 않는다. 잘못된 코드·조회 오류는 통과시키지 않는다.
- 로그인: signInWithPassword, Kakao PKCE OAuth 및 /auth/callback. Naver는 ADR 열린 질문에 따라 버튼을 제공하지 않는다.
- 보호 라우트·구독 가드·HR 범위: 새 프로필을 사용한다. AuthContext 준비 전 HR 범위가 필요하면 Supabase 토큰으로 /me를 조회한다. 기존 Boolean(appUser) 선행 차단은 제거했다. 구독 가드의 v1 사용 확인 호출도 제거했다.
- apiClient: Supabase 토큰만 주입하며 API 경로를 동일 출처 /api/로 제한한다. v1의 401은 재시도·로그아웃·MFA 리다이렉트 없이 이전 안내 이벤트(`cobil:legacy-api-unavailable`)만 발생시킨다. 세션 획득 오류 시 무인증 요청으로 폴백하지 않고 예외를 전파한다(fail-closed).
- proxy.ts: `/auth/callback` 경로를 언어 접두어(`/[lang]/...`) 리다이렉트 예외로 등록하여 OAuth 콜백 핸들러가 정상 진입할 수 있도록 수정했다.
- 로그아웃 경로: `src/hooks/sidebar/useSidebarAuth.ts` 및 `src/components/layout/BlockedScreen.tsx`의 레거시 Firebase 로그아웃을 `@/lib/v2/auth`의 공통 Supabase `signOut()`으로 전환했다.

## AppUser 필드 대응표

| 필드 | 새 출처·정책 |
|---|---|
| uid | Supabase User.id / me.authUserId |
| email | Supabase User.email |
| company_id / member_id | me.profile.company.id / member.id |
| company_code / company_name | app.company.company_code / legal_name |
| company_logo / stamp_url | app.company_setting의 같은 이름 키; 허용 스키마만 반환 |
| user_name | app.member.display_name |
| role | 활성 permission_grant의 COMPANY·*·*이면 master, 그 외 활성 회원은 staff; JWT role은 사용하지 않음 |
| rank / permission_level | permission_grant.role_grade_id → app.role_grade.name / rank_no |
| branch / branch_uid | 자신의 employee.branch_id와 허용 branch 목록; 지점 범위에서는 허용 지점으로 제한 |
| allowed_branch_uids / branch_isolation / branch_isolation_state | app.begin_request가 검증한 company_wide / allowed_branch_ids와 활성 branch 목록 |
| custom_permissions | 활성 permission_grant의 action·resource_type·scope_type 요약; 없는 권한은 false |
| companyDefaultWriteRank / rankPermissionMatrix | app.company_setting의 같은 이름 키; 없거나 형식이 잘못되면 null |
| planType | app.subscription.plan_version_id → app.plan_version.plan_code |
| isProOrAbove | 실제 plan_code가 COMPANY_10·COMPANY_15·COMPANY_UNLIMITED인지 판정 |
| subscriptionStatus / subscription_end_date / trial_ends_at | app.subscription.status / ends_on; KST 당일 말까지. CANCELLED→CANCELED, PAST_DUE·SUSPENDED→EXPIRED |
| activeModules | 해당 subscription의 활성 app.entitlement.feature_code 및 valid_from/valid_to |
| moduleAccess | 회사 전체 wildcard 관리자 또는 활성 app.seat_assignment가 있을 때 구독 모듈 목록; 그 외 빈 배열 |
| maxStaff / maxLists | app.plan_version.features의 같은 이름 숫자 또는 app.entitlement.limit_value |
| ai_token_balance | app.token_ledger.amount 합계 − HELD app.token_hold.amount 합계 (동일 회사, 취소 행 제외) |
| is_blocked / is_approved | 검증된 company·member 상태 / 활성 membership 존재. 비활성·취소 소속은 제외 |
| mfa_enabled / mfa_enrolled_at | Supabase User.factors의 verified TOTP / created_at, 또는 검증된 JWT aal2 |
| billingCycle | 출처 없음: 새 스키마에 청구 주기 열이 없음 → null |
| serviceCredits | 출처 없음: AI 토큰과 구별되는 서비스 크레딧 원장이 없음 → null |
| hasPinSet | 출처 없음: 새 스키마에 PIN 자격 증명 저장소가 없음 → null |

출처가 있는 필드는 실제 조회 결과를 전달한다. 설정 행·구독·직원 행 등이 없는 경우 null/빈 목록으로 부재를 표현한다. 예전 관리자용 가짜 무제한 크레딧·AI 토큰 10000 기본값은 새 인증 경로에 사용하지 않는다. 옛 buildAppUser 유틸은 기존 시험 호환용으로 남겼지만 새 AuthContext는 호출하지 않는다.

## currentUser 토큰 조회 호환 호출부 (8개)

- src/hooks/finance/useFinancialStatements.ts
- src/hooks/approval/useApprovalIntegrity.ts
- src/hooks/approval/useMobileApproval.ts
- src/app/[lang]/join-company/components/JoinCompanyContent.tsx
- src/app/[lang]/orders/shipments/components/SwiftLcPanel.tsx
- src/app/[lang]/orders/shipments/components/CifInsurancePanel.tsx
- src/components/finance/yearClose/useYearClose.ts
- src/components/finance/statements/FinancialStatementsPanel.tsx

이 호출부의 v1 서버가 Supabase 토큰을 수락한다는 의미는 아니다. 실제 API 이전은 W4 대상이다.

## 2차 시험 단언 변경 내역 (파일:줄 전후)

| 파일 | 줄 | 변경 전 (Firebase 토큰 / 레거시 단언) | 변경 후 (Supabase 세션 토큰 / fail-closed 단언) |
|---|---|---|---|
| `src/lib/apiClient.test.ts` | 29~43 | `mocks.mockAuth.currentUser = { getIdToken: vi.fn().mockResolvedValue('dummy-id-token') }`<br>`expect(calledInit.headers['Authorization']).toBe('Bearer dummy-id-token')`<br>`expect(calledInit.credentials).toBe('include')` | `setAuthProviderForTest({ getSession: async () => ({ data: { session: { access_token: 'dummy-id-token' } }, error: null }) })`<br>`expect(calledInit.headers['Authorization']).toBe('Bearer dummy-id-token')`<br>`expect(calledInit.credentials).toBe('same-origin')` |
| `src/lib/apiClient.test.ts` | 45~56 | `mocks.mockAuth.currentUser = null`<br>`expect(calledInit.headers['Authorization']).toBeUndefined()`<br>`expect(calledInit.credentials).toBe('include')` | `setAuthProviderForTest({ getSession: async () => ({ data: { session: null }, error: null }) })`<br>`expect(calledInit.headers['Authorization']).toBeUndefined()`<br>`expect(calledInit.credentials).toBe('same-origin')` |
| `src/lib/apiClient.test.ts` | 58~77 | `mocks.mockAuth.currentUser = { getIdToken: vi.fn().mockRejectedValue(...) }`<br>`expect(warnSpy).toHaveBeenCalledWith('[ApiClient] Failed to refresh Firebase token dynamically:', ...)` | `setAuthProviderForTest({ getSession: async () => { throw new Error('Token generation failed') } })`<br>`await expect(apiFetch('/api/test')).rejects.toThrow('Token generation failed')`<br>`expect(fetchMock).not.toHaveBeenCalled()` (보안 fail-closed) |
| `src/lib/apiClient.enroll.test.ts` | 4~6, 11~15 | `vi.mock('@/lib/firebase', () => ({ auth: { currentUser: { getIdToken: vi.fn(...) } } }))` | `setAuthProviderForTest`로 Supabase 세션 토큰(`dummy-supabase-token`) 주입, 403 `MFA_ENROLL_REQUIRED` 이벤트 검증 |
| `src/lib/apiClient.emailRetry.test.ts` | 28~68 | `mockUser.reload = vi.fn(...)`<br>`expect(mockUser.reload).toHaveBeenCalledTimes(1)`<br>`expect(mockUser.getIdToken).toHaveBeenCalledWith(true)`<br>`expect(fetchMock).toHaveBeenCalledTimes(2)` | `setAuthProviderForTest`로 세션 토큰 주입, 403 `EMAIL_NOT_VERIFIED` 시 재시도 없이 원래 403 반환 및 무한 루프 없음 단언(`expect(fetchMock).toHaveBeenCalledTimes(1)`) |
| `src/lib/apiClient.emailRetry.test.ts` | 70~95 | `mockUser.reload = vi.fn(...)`<br>`expect(mockUser.reload).toHaveBeenCalledTimes(1)` | `setAuthProviderForTest` 세션 null 시 fetch 1회 후 403 반환, Authorization 헤더 undefined 단언 |
| `src/lib/apiClient.emailRetry.test.ts` | 97~131 | `expect(fetchMock).toHaveBeenCalledTimes(2)` | `expect(fetchMock).toHaveBeenCalledTimes(1)` (무한 재시도 루프 차단 단언) |
| `src/lib/api-auth.mfa.test.ts` | 158~192 | 401 MFA_REQUIRED 수신 시 localStorage 키 삭제 및 `/ko/login` 리다이렉트 단언 | 403 MFA_REQUIRED 수신 시 `cobil:mfa-required` 커스텀 이벤트 1회 발행 및 임의 리다이렉트 없음(`expect(assignMock).not.toHaveBeenCalled()`) 단언 |
| `src/proxy.portal.test.ts` | 118~124 | (신규 추가) | `/auth/callback?code=test-code` 요청 시 언어 접두어 리다이렉트 없이 200 통과(`expect(res.status).toBe(200); expect(res.headers.get('location')).toBeNull()`) 단언 |

## 로컬 Supabase 기동 및 E2E 현황

- Docker Desktop 기동 시도:
  - CLI 명령: `Start-Service com.docker.service`
  - 오류 원문:
    ```
    Start-Service : Service 'Docker Desktop Service (com.docker.service)' cannot be started due to the following error: Cannot open com.docker.service service on computer '.'.
        + CategoryInfo          : OpenError: (System.ServiceProcess.ServiceController:ServiceController) [Start-Service], ServiceCommandException
        + FullyQualifiedErrorId : CouldNotStartService,Microsoft.PowerShell.Commands.StartServiceCommand
    ```
  - `docker ps` 오류 원문:
    ```
    failed to connect to the docker API at npipe:////./pipe/dockerDesktopLinuxEngine; check if the path is correct and if the daemon is running: open //./pipe/dockerDesktopLinuxEngine: The system cannot find the file specified.
    ```
  - WSL 배포판 상태: `docker-desktop Stopped 2`
- PLAN.md 2차 3항 지침("그래도 안 되면 오류 원문을 REPORT 에 남기고 E2E 는 '미실행'으로 명시(통과라고 쓰지 마라)")에 따라:
  - **`tests/e2e/auth_swap.spec.ts` 상태: "미실행" (로컬 Supabase 데몬 미기동으로 인한 환경 차단)**

## Firebase Ratchet 감축 결과

- 기준선 (`scripts/harness/baseline.json`): 902개
- 1차 종료 시점: 897개
- 2차 종료 시점: **896개** (`src/components/layout/BlockedScreen.tsx`에서 Firebase auth/firestore import 완전 제거)
- 실행 로그 원문:
  ```
  [Firebase Ratchet] PASS: Firebase import 파일 수 896개 (기준선: 902개)
  [Firebase Ratchet] INFO: 기준선을 낮출 수 있습니다: 현재 896 < 기준선 902
  ```

## 최종 검증 결과

| 검증 항목 / 명령 | Exit Code | 원문 결과 요약 |
|---|---|---|
| `npx.cmd tsc --noEmit -p .` | 0 | 타입 에러 0건 (성공) |
| `npx.cmd vitest run --configLoader native -c vitest.pg.config.mts tests/pg/me_profile.test.ts` | 0 | `Test Files 1 passed (1)`<br>`Tests 12 passed (12)` |
| `npx.cmd vitest run --configLoader native -c vitest.ui.config.mts src/components/auth/__tests__/AuthProvider.ui.test.tsx` | 0 | `Test Files 1 passed (1)`<br>`Tests 8 passed (8)` |
| `npx.cmd vitest run --configLoader native -c vitest.ui.config.mts src/components/auth/__tests__/MfaVerification.ui.test.tsx` | 0 | `Test Files 1 passed (1)`<br>`Tests 4 passed (4)` |
| `npx.cmd vitest run --configLoader native -c vitest.ui.config.mts src/lib/v2/` | 0 | `Test Files 6 passed (6)`<br>`Tests 47 passed (47)` |
| `npx.cmd vitest run --configLoader native src/contexts/auth/` | 0 | `Test Files 2 passed (2)`<br>`Tests 7 passed (7)` |
| `npx.cmd vitest run --configLoader native src/hooks/sidebar/` | 0 | `Test Files 4 passed (4)`<br>`Tests 17 passed (17)` |
| `npx.cmd vitest run --configLoader native src/lib/apiClient.test.ts src/lib/apiClient.emailRetry.test.ts src/lib/apiClient.enroll.test.ts src/lib/api-auth.mfa.test.ts src/proxy.portal.test.ts src/proxy.driver.test.ts` | 0 | `Test Files 6 passed (6)`<br>`Tests 41 passed (41)` |
| `node scripts/check_i18n.js` | 0 | `All i18n checks passed cleanly!` (0 missing keys, JSX within ratchet) |
| `node scripts/harness/line-guard.mjs` | 0 | `[Line Guard] 200줄 초과 파일 개수: 0 (기준선: 0)` |
| `node scripts/harness/client-secret-guard.mjs` | 0 | `[Client Secret Guard] PASS: 모든 화면 번들 환경변수 및 콘솔 로그 보안 검사 통과` |
| `node scripts/harness/firebase-ratchet.mjs` | 0 | `[Firebase Ratchet] PASS: Firebase import 파일 수 896개 (기준선: 902개)` |
