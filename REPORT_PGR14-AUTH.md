# PGR14-AUTH 구현 및 검증 보고서

상태: 최종 검증 진행 중. 커밋·push·배포 없음. 하위 에이전트 없음. 소스는 UTF-8 BOM 없이 작성했다. 시험은 포그라운드 CLI로 실행한다.

## 계약과 사전 확인

- PLAN.md, W2 REPORT_PGR12-SPIKEAUTH.md 전체, ADR D1·D5·D10, 공통 보안 규칙 §12, React 프론트 보안 참고문서, 설치된 Next route 가이드를 읽었다.
- 공식 문서: [세션](https://supabase.com/docs/guides/auth/sessions), [인증 이벤트](https://supabase.com/docs/reference/javascript/auth-onauthstatechange), [TOTP 등록·검증](https://supabase.com/docs/guides/auth/auth-mfa/totp), [AAL](https://supabase.com/docs/reference/javascript/auth-mfa-getauthenticatorassurancelevel).
- verification-before-completion 및 security-review 스킬 적용. 기존 시험 단언을 삭제하거나 완화하지 않았다. src/lib/v2/auth.test.ts의 클라이언트 생성 단언에는 PKCE·탭 저장소 옵션을 추가했다.
- 최초 Firebase import 파일 수: 902 (기준선 902). 기준선 파일은 수정하지 않았다.

## 실패하는 시험을 먼저 실행한 증거

1. npx.cmd vitest run --configLoader native -c vitest.pg.config.mts tests/pg/me_profile.test.ts: Test Files 1 failed (1), Tests 9 failed | 2 passed (11). 회사 프로필·AAL 누락, 타 회사 및 변형 회사 헤더를 200으로 통과시키는 기존 동작을 확인했다.
2. npx.cmd vitest run --configLoader native -c vitest.ui.config.mts src/components/auth/__tests__/AuthProvider.ui.test.tsx: Test Files 1 failed (1), Tests 5 failed (5). 기존 Firebase 구독 경로에서 실패했다.
3. Windows의 npx.ps1 실행 정책과 node_modules junction의 .vite-temp 쓰기 제한을 확인했다. npx.cmd와 --configLoader native로 시험 내용을 바꾸지 않고 실행했다.

## 구현 내용

- /api/v2/me: 서명 검증 → REPEATABLE READ 트랜잭션 → KST 컨텍스트 → 회사마다 app.begin_request → 허용 열 조회. 회사 목록·선택 회사·지점·등급·권한·구독·결제 상태·AI 가용 잔액·AAL을 반환한다. DB 연결 실패도 일반화한 500으로 반환하며, 다른 회사 선택은 403, 잘못된 UUID는 400이다.
- AuthContext: Supabase onAuthStateChange와 /me로만 인증 정보를 구성한다. 계정 전환·로그아웃 때 이전 응답을 폐기하고, 같은 계정의 토큰 갱신은 작성 중인 화면을 보존한다. 예전 cachedAppUser는 지우고 재사용하지 않는다.
- currentUser는 Supabase User이며 기존 토큰 조회 호출부 8곳용 uid·emailVerified·getIdToken 호환 속성을 제공한다. getIdToken은 Supabase 세션의 사용자 ID를 확인한 뒤 Supabase 토큰만 반환한다.
- MFA: verified TOTP 조회, 사용자 조작으로 enroll, QR 표시, challenge → verify → 실제 aal2 확인. 보호 화면은 승급 전 마운트하지 않는다. 잘못된 코드·조회 오류는 통과시키지 않는다.
- 로그인: signInWithPassword, Kakao PKCE OAuth 및 /auth/callback. Naver는 ADR 열린 질문에 따라 버튼을 제공하지 않는다.
- 보호 라우트·구독 가드·HR 범위: 새 프로필을 사용한다. AuthContext 준비 전 HR 범위가 필요하면 Supabase 토큰으로 /me를 조회한다. 기존 Boolean(appUser) 선행 차단은 제거했다. 구독 가드의 v1 사용 확인 호출도 제거했다.
- apiClient: Supabase 토큰만 주입하며 API 경로를 동일 출처 /api/로 제한한다. v1의 401은 재시도·로그아웃·MFA 리다이렉트 없이 이전 안내 이벤트만 발생시킨다. 공통 안내는 직접 fetch를 쓰는 v1 화면에도 적용된다.
- 기존 proxy가 쿠키 유무로 화면 진입을 판단하므로 /me에서 검증한 JWT를 HttpOnly·SameSite=Lax 쿠키로 발급한다(HTTPS/production에서는 Secure). 로그아웃은 인증·출처·Idempotency-Key를 검증한 DELETE /api/v2/me/session으로 쿠키를 만료시킨다.
- 브라우저 SDK 세션은 sessionStorage에만 보관한다. localStorage에 토큰이나 새 AppUser를 쓰지 않는다. sessionStorage는 JavaScript 접근이 가능하므로 XSS 방어를 대체하지 않는다.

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

## 미확인·계약 밖 차단

- 로컬 Postgres 127.0.0.1:5432는 연결된다. Supabase 54321·54322는 닫혀 있다. Docker Desktop 실행 후에도 엔진 파이프가 없고 서비스 시작은 권한 오류, WSL은 Wsl/EnumerateDistros/Service/E_ACCESSDENIED다. 실제 로컬 Auth E2E 통과를 주장하지 않는다.
- src/proxy.ts가 /auth/callback을 /ko/auth/callback으로 리다이렉트한다. PLAN owns 밖이므로 수정하지 않았다. 최소 예외를 사용자에게 비동기로 확인 요청한 상태이며 응답 없이 승인으로 간주하지 않는다. Kakao 제공자 설정과 실제 콜백은 미확인이다.
- src/hooks/sidebar/useSidebarAuth.ts 및 src/components/layout/BlockedScreen.tsx의 옛 로그아웃은 Firebase를 직접 호출한다. 새 공통 세션 로그아웃 버튼은 Supabase를 종료하지만, 이 기존 버튼들의 별도 이전은 owns 밖 W4 항목이다.
- src/lib/apiClient*.test.ts와 src/lib/api-auth.mfa.test.ts 일부는 Firebase 토큰·옛 이메일 재시도·v1 MFA 리다이렉트를 단언한다. 이 파일은 owns 밖이며 새 계약과 충돌하므로 변경하지 않는다. 최종 실행 결과에서 구분한다.

## 최종 검증 결과

검증 종료 후 실제 명령·exit code·시험 원문 숫자를 이 절에 반영한다.

