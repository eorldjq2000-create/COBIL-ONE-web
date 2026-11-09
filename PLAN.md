---
intent: "W4 기반 C-U — 기존 로그인·프로필 구현을 유지하면서 가입·회사 생성/초대·메일 action·회사/지점·동시 만료 갱신의 남은 실제 흐름을 연결하고 공용 통합 파일을 직렬 관리한다."
risk: high
bundle: "가입부터 활성 소속·회사/지점 선택·MFA·갱신·로그아웃까지 같은 세션과 프로필을 공유하므로 잔여 흐름과 최소 서버 선행 작업을 한 C 소유권에서 연결한다."
owns:
  - "src/lib/v2/**"
  - "src/components/hr/__tests__/**"
  - "src/components/settings/**"
  - "tests/pg/pgr4_i_*.test.ts"
  - "tests/pg/fixtures/**"
  - "src/app/[lang]/auth/action/components/AuthActionContent.tsx"
  - "src/app/[lang]/auth/action/page.tsx"
  - "src/app/[lang]/forgot-password/components/ForgotPasswordContent.tsx"
  - "src/app/[lang]/forgot-password/page.tsx"
  - "src/app/[lang]/join-company/components/JoinCompanyContent.tsx"
  - "src/app/[lang]/join-company/page.tsx"
  - "src/app/[lang]/login/components/LoginCard.tsx"
  - "src/app/[lang]/login/components/LoginForm.tsx"
  - "src/app/[lang]/login/components/LoginHeader.tsx"
  - "src/app/[lang]/login/components/LoginSignupActions.tsx"
  - "src/app/[lang]/login/hooks/useLoginFlow.ts"
  - "src/app/[lang]/login/page.tsx"
  - "src/app/[lang]/mfa-recovery/MfaRecoveryReadyStep.tsx"
  - "src/app/[lang]/mfa-recovery/page.tsx"
  - "src/app/[lang]/mfa-recovery/useMfaRecovery.ts"
  - "src/app/[lang]/mobile/settings/components/MobileSettingsContent.tsx"
  - "src/app/[lang]/mobile/settings/page.tsx"
  - "src/app/[lang]/pending-approval/components/PendingApprovalContent.tsx"
  - "src/app/[lang]/pending-approval/page.tsx"
  - "src/app/[lang]/register-staff/components/RegisterStaffContent.tsx"
  - "src/app/[lang]/register-staff/components/StaffEmailInput.tsx"
  - "src/app/[lang]/register-staff/components/StaffHeader.tsx"
  - "src/app/[lang]/register-staff/components/StaffTermsSection.tsx"
  - "src/app/[lang]/register-staff/hooks/useRegisterStaffForm.ts"
  - "src/app/[lang]/register-staff/page.tsx"
  - "src/app/[lang]/register/components/RegisterContent.tsx"
  - "src/app/[lang]/register/components/RegisterEmailInput.tsx"
  - "src/app/[lang]/register/components/RegisterHeader.tsx"
  - "src/app/[lang]/register/components/RegisterTermsSection.tsx"
  - "src/app/[lang]/register/hooks/useRegisterMasterForm.ts"
  - "src/app/[lang]/register/page.tsx"
  - "src/app/[lang]/verify-email/components/VerifyEmailContent.tsx"
  - "src/app/[lang]/verify-email/page.tsx"
  - "src/app/auth/callback/layout.tsx"
  - "src/app/auth/callback/page.tsx"
  - "src/contexts/AuthContext.tsx"
  - "src/contexts/auth/useAuthState.ts"
  - "src/contexts/auth/useRouteProtection.ts"
  - "src/contexts/auth/routePolicy.ts"
  - "src/contexts/auth/fromMeProfile.ts"
  - "src/contexts/auth/types.ts"
  - "src/contexts/FeatureFlagContext.tsx"
  - "src/components/auth/AuthSessionControls.tsx"
  - "src/components/auth/MfaVerification.tsx"
  - "src/components/auth/__tests__/AuthProvider.ui.test.tsx"
  - "src/components/auth/__tests__/MfaVerification.ui.test.tsx"
  - "src/lib/v2/auth.ts"
  - "src/lib/v2/auth.test.ts"
  - "src/lib/v2/client.ts"
  - "src/lib/v2/client.test.ts"
  - "src/lib/v2/client.errors.test.ts"
  - "src/lib/v2/__tests__/fixtures.ts"
  - "src/lib/v2/sessionCookie.ts"
  - "src/lib/v2/supabase.ts"
  - "src/server/auth/profileSubscription.ts"
  - "src/server/auth/readCompanyProfile.ts"
  - "src/server/auth/readFeatureFlags.ts"
  - "src/server/invites/schema.ts"
  - "src/server/invites/service.ts"
  - "src/app/api/v2/invites/accept/route.ts"
  - "src/app/api/v2/me/flags/route.ts"
  - "src/server/onboarding/schema.ts"
  - "src/server/onboarding/service.ts"
  - "src/server/onboarding/bootstrap.ts"
  - "src/app/api/v2/onboarding/company/route.ts"
  - "src/app/api/v2/onboarding/join/route.ts"
  - "db/migrations/0034_w4_foundation.sql"
  - "src/server/resources/domains/subscription_ai_portal.ts"
  - "src/server/resources/index.ts"
  - "src/locales/ko.json"
  - "src/locales/en.json"
  - "src/locales/ja.json"
  - "src/locales/zh.json"
  - "src/components/auth/__tests__/w4_onboarding.ui.test.tsx"
  - "src/components/auth/__tests__/w4_session.ui.test.tsx"
  - "tests/pg/w4_c_onboarding.test.ts"
  - "tests/pg/w4_c_invites.test.ts"
  - "tests/pg/w4_c_integration.test.ts"
  - "tests/e2e/w4/c.spec.ts"
  - "REPORT_W4_C-U.md"
  - "src/contexts/auth/compatibleUser.ts"
  - "src/app/api/v2/files/upload/[token]/route.ts"
  - "tests/pg/w4_c_files.test.ts"
owns_source: "2026-11-09 A:/lanes/pgr2int HEAD dcc1b47393e1ae55e35410516efe63e6abfbbfc0. git -C A:/lanes/pgr2int ls-files로 추적 파일 전체를 읽고 가입·직원가입·회사합류·메일 action·MFA 복구·로그인·mobile/settings·callback의 정확한 35파일을 추출했다. Get-Content useAuthState.ts와 AuthContext.tsx에서 기존 Supabase 프로필·회사선택을, rg -n signUp·refreshSession·TOKEN_REFRESHED·401 검색 src/contexts/auth src/lib/v2 에서 갱신 분산을 확인했다. Get-Content JoinCompanyContent.tsx와 register hooks에서 남은 Firebase와 옛 회사 API를 확인했다. git ls-files db/migrations와 src/app/api/v2 목록의 최종 SQL은0033이며 신규 onboarding, flags 및0034와 w4 시험은 제안 경로다. Get-Content로 파일 upload 라우트가 R2 모드에서404를 반환함을 확인했고 이 정확한 경로를 C의 선행 통합 소유로 추가했다."
verify: "npx.cmd tsc --noEmit -p . && npx.cmd vitest run --configLoader native -c vitest.ui.config.mts && npx.cmd vitest run --configLoader native src/contexts src/lib src/hooks src/components && npx.cmd vitest run --configLoader native -c vitest.pg.config.mts && npx.cmd playwright test tests/e2e/w4/c.spec.ts --project=chromium --workers=1 && node scripts/check_i18n.js && node scripts/harness/kst-guard.mjs && node scripts/harness/client-secret-guard.mjs && node scripts/harness/direct-fetch-ratchet.mjs && node scripts/harness/firebase-ratchet.mjs && node scripts/harness/line-guard.mjs && node scripts/harness/audit-guard.mjs && npm.cmd run harness"
attempt: 3
prior_failure:
  - "검수(11-09 저녁): 다른 묶음 대기를 *_REQUIRED 503 으로 막아 둔 채 끝남 — 통합 브랜치 병합 뒤 실제 연결 필요. 기존 시험 회귀 다수."
  - "코덱스가 세 번 연속 사용 한도로 중단(01:15·06:15). 작업물은 wip 커밋 3개에 누적돼 있다. 최종 검증 전."
open:
  - "실제 Supabase 로그인·메일 action·MFA E2E는 기존 보고서에서도 미실행이다. 로컬 환경이 없으면 완료로 판정하지 않는다."
  - "회사 생성 bootstrap API는 현 추적 목록에 없으므로 이 계약의 최소 서버 선행 작업으로 명시했다. B의 무료 권리 정책과 AD 감사 SQL 인계가 필요하다."
  - "복구 수단·메일 공급자·Kakao 설정은 실환경 확인이 필요하고 Naver는 미정으로 유지한다. 미지원/숨김은 기능 완료가 아니다."
  - "C 전체 18개 page·30개 옛 route·88개 Firebase 제거와 다른 도메인 registry 확장은 후속 C-S/R 범위다."
---

## 실행 규칙과 최소 선행 서버 범위
기준은 A:/lanes/pgr2int의 위 HEAD다. 기존 W3 로그인·프로필을 다시 만들지 말고 남은 흐름을 잇는다.
포그라운드로만. 하위 에이전트 금지. 커밋·push 금지. BOM 없이. 배포·미리보기 배포 금지.
단언 삭제·완화·압축 금지. 기준선 완화 금지. 새 의존성·가짜 UUID·누락값 기본 한도·입력 버림 금지.
설계 문서 읽지 마라. 필요한 사실은 이 계약 본문에 직접 적었다.
A:/lanes/_K_RULES.md와 루트 AGENTS.md·공통 보안 §12를 따른다. 새 파일 200줄 이하로 분리한다.
_K_RULES의 서버·lib/v2 금지에 대해서는 이 C 계약에 열거한 최소 인증/가입·통합 파일만 예외다. 다른 서버·프록시·하네스 수정 금지.
시작·종료 git status --short와 git diff --name-only를 보고한다. 기존 slotManifest.generated.ts를 수정·재생성하지 않는다.
읽을 스킬: C:/Users/cs376/.agents/skills/supabase/SKILL.md, C:/Users/cs376/.agents/skills/supabase-postgres-best-practices/SKILL.md, C:/Users/cs376/.agents/skills/security-best-practices/SKILL.md.
Workers/R2 변경이 필요하면 계약을 재편성하고 workers-best-practices/SKILL.md·cloudflare/SKILL.md를 따른다. 이 계약에 배포 작업은 없다.

## 이미 있는 사실과 동결 인터페이스
- /api/v2/me는 authUserId,isPlatformOperator,operatorMfaOk,aal,requiresMfa,memberships,companies,currentCompanyId,profile을 반환한다.
- profile은 company/member/grade/employee/companyWide/seatAssigned/branches/permissions/subscription/aiTokenBalance/settings를 가진다.
- useAuth는 currentUser,appUser,session,me,loading,isLoading,error,currentViewBranchId,setCurrentViewBranchId,reloadProfile,selectCompany를 제공한다. 기존 export·반환 모양을 유지한다.
- company_id는 UUID, company_code는 표시/합류 입력용 코드다. /me.companies와 branches에 있는 UUID로만 범위를 바꾼다.
- 현재 v2Fetch는 401이면 즉시 signOut한다. compatibleUser에는 별도 refreshSession 호출이 있어 동시 만료 갱신의 단일화가 필요하다.
- 가입·직원가입·join-company·메일 action·복구에는 Firebase/옛 API 경로가 남아 있다. 새 v2 onboarding 경로는 기존 목록에 없다.
- 기존 POST /api/v2/invites/accept 입력은 token 43자 base64url, display_name 1~100자다. 반환은 ok/company_id/member_id/membership_id다.
- app.accept_invite는 해시 토큰·인증 사용자·이메일로 원자 처리한다. 회사 코드만으로 소속/권한을 얻는 API를 만들지 않는다.
- B-S가 profile.ts/rights.ts/bootstrap.ts를 제공한다. C는 기존 profileSubscription/readCompanyProfile에서 같은 PG 트랜잭션으로 소비한다.
- 기존 /api/v2/files/upload/{token}은 OBJECT_STORE=r2이면404다. X의 같은 출처 업로드를 위해 이 경로만 C가 안전한 서버 R2 전달로 보강한다.
- X-S가 SubscriptionGuard·지점 목록·오프라인 큐·범위 캐시 무효화를 맡는다. C가 그 파일들을 고치지 않는다.
- AD-S는 관리자 앱만 고치고 C는 AD 감사 SQL을 새0034에 통합한다. 관리자 신원은 platform_operator이며 일반 회사 역할과 별개다.
- locale·루트 resource aggregator/index·새 SQL 번호는 C 단독이다. X/B/AD 요청은 REPORT의 정확한 키·정의·SQL로 받아 직렬 반영한다.
- 0034가 시작 시 이미 있으면 번호를 임의로 바꾸거나 덮어쓰지 않고 계약 경로를 재고정한다. 기존0033 이전 마이그레이션은 불변이다.

## 할 일 1번 — 실패하는 시험 먼저
1. w4_onboarding.ui.test.tsx와 w4_c_onboarding.test.ts: 실제 가입→메일 확인→개인/회사 생성→/me 활성 소속 재조회 흐름을 먼저 실패시킨다.
2. w4_c_invites.test.ts: 유효 초대 성공과 만료/취소/다른 이메일/회사코드만 입력/동시 수락 중복 방지를 실제 PG·HTTP로 단언한다.
3. w4_session.ui.test.tsx: 같은 세션의 동시 401 여러 개가 갱신 1회만 공유하고 원래 요청의 본문·회사/지점·멱등 키를 유지하는지 단언한다.
4. 정상 AAL1 업무→민감 경로 MFA→원래 작성 화면 복귀, 갱신 실패 단일 로그아웃, 회사 전환 후 늦은 응답 폐기를 실패로 확인한다.
5. w4_c_integration.test.ts: B 권리와 /me 일치, AD 운영자 감사, RLS·허용 응답 열·DB 장애 때 쓰기 0을 실제 기반에서 확인한다.
6. mock이 새 필드를 지어내 통과시키지 않는다. 메일/초대 토큰·TOTP·키·개인정보를 실패 출력과 REPORT에 쓰지 않는다.

## 할 일 2번 — 가입·회사·초대의 최소 서버
1. 가입은 Supabase 신원과 PG 소속 생성을 분리한다. 메일 확인 전 업무 권한을 열지 않고 계정 열거를 막는 일반화한 응답을 쓴다.
2. POST /api/v2/onboarding/company는 검증된 신원·동의·회사명·작업 키를 strict Zod로 받는다. 클라이언트 role/권리/유료 가격은 거부한다.
3. 소속이 없는 계정의 최초 회사 생성은 일반 tenant begin_request 전에 필요하다. bootstrap SQL 함수를 좁은 SECURITY DEFINER 입구로 둔다.
4. 함수는 검증된 actor와 같은 트랜잭션에서 회사·멤버·membership·필수 권한·B의 확정 무료 권리·감사를 생성한다. 요청 중간 실패면 전부 롤백이다.
5. 최초 생성 재시도/동시 요청은 같은 키+본문에 같은 회사 UUID, 다른 본문은409다. 무인증·위조 actor·공개 직접 실행은 거부한다.
6. POST /api/v2/onboarding/join은 검증된 초대 token/display_name 및 선택적 표시 회사코드를 받는다. token 대상과 코드가 다르면 거부한다.
7. 초대 수락은 검증된 이메일과 원자 DB 함수를 재사용한다. 다른 사용자가 실패했다고 생성한 Supabase 계정을 무조건 삭제하지 않는다.
8. 가입 생성 실패는 재개 가능한 미완료 상태로 보여 준다. 회사코드만 갖고 가입 승인·좌석·master 권한을 발급하지 않는다.
9. 신규 테이블 RLS ENABLE/FORCE·앱 최소 권한·SECURITY DEFINER search_path 고정·PUBLIC 실행 회수를 적용한다. 서비스 역할로 일반 DML 우회 금지.
10. B 좌석 제약·AD append-only 감사 SQL을0034 한 파일에 직렬 통합한다. 운영자 감사에는 액터/대상 UUID·작업 코드·결과만 저장한다.
11. GET /api/v2/me/flags는 인증·회사 범위에서 허용한 설정 키와 boolean만 반환한다. 없는/실패 플래그는 켜지지 않으며 오류와 부재를 구분한다.
12. 파일 upload 라우트는 기존 일회용 토큰·만료·크기·해시·회사/지점 검증을 유지하고 R2 put을 공용 safeFetch로 수행한다. 클라이언트 임의 URL 프록시를 열지 않는다.
13. w4_c_files.test.ts에서 R2 모드 정상 업로드와 만료/다른 계정·크기/해시 불일치·전송 실패 롤백을 검증하고 X에 합류한다.
14. 모든 입력은 Zod, 서버+RLS 권한, 오류 일반화, 날짜 KST, 쓰기 멱등 키+트랜잭션을 적용한다. 새 테이블이 필요 없으면 불필요한 스키마를 만들지 않는다.

## 할 일 3번 — 화면·세션·메일 action
1. register/register-staff/join-company를 새 가입/초대 계약에 연결한다. 필수 입력이 미지원이면 명시적으로 막고 준비 중/인계 조건을 보고한다.
2. forgot-password/verify-email/auth/action은 Supabase 메일 확인·재설정 action을 처리하고 허용된 같은 출처 복귀 경로만 사용한다.
3. action 코드 재사용·만료·잘못된 type·빈 값·%2C·외부 redirectTo·중복 쿼리를 시험한다. 민감 action 처리 뒤 URL에서 코드를 제거한다.
4. 복구 기능은 검증된 수단만 연결한다. 미확정 백업 코드를 Supabase TOTP 성공처럼 취급하지 않는다. Naver 버튼은 미정 상태로 유지한다.
5. 401 갱신은 세션/사용자별 single-flight로 한 번만 수행한다. 갱신 후 요청 재시도도 한 번, 다른 계정으로 바뀌면 원래 요청을 보내지 않는다.
6. 조회·쓰기 원래 headers/body/signal/작업 키를 보존한다. 거부된403·MFA·v1 이전 오류를 토큰 만료로 간주해 반복 갱신하지 않는다.
7. 회사 선택 때 이전 회사 프로필·지점·캐시를 즉시 비운다. 같은 계정 토큰 갱신은 작성 화면을 언마운트하거나 키를 재생성하지 않는다.
8. 회사 없는 계정은 합류 화면, 활성 소속 취소/차단은 업무 차단이다. 타 회사/허용 밖 지점 요청은 UI와 서버 양쪽에서 거부한다.
9. X의 mobile/settings 큐 상태를 소비하고 계정 격리를 유지한다. FeatureFlagContext는 v2 설정/폴링으로 바꾸며 Firebase FeatureFlags를 복구하지 않는다.
10. 일반 사용 AAL1은 불필요한 MFA 없이 성공하고 회계/급여/운영자 등 민감 작업은 AAL2 승급 뒤에만 성공해야 한다.
11. 새 문구는 정적 t 키와 4개 locale에 넣는다. X/B/AD 키를 직렬 반영하고 서로 파일을 직접 고치게 하지 않는다.
12. label/aria·키보드·focus 복귀·오류 연결·모달·축소 모션은 web-interface-guidelines·design-review 수용 기준으로 확인한다.

## 보안과 인계
외부 업무/메일/저장소 호출은 공용 safeFetch의 허용 호스트·최소화·마스킹·메타 감사 경계를 따른다. 개별 외부 fetch 금지.
인증 SDK에도 공급자 URL·키 허용 목록을 적용하고 비밀번호·세션 토큰을 일반 송신 로그/오류 보고에 남기지 않는다.
비밀값은 서버 환경변수만, 화면은 허용된 공개 URL/anon 키만 쓴다. Sentry PII 끔·본문/쿠키/인증 헤더 제거를 유지한다.
응답은 허용 열만 반환한다. 개인정보·암호문·해시·토큰은 로그/URL/CSV/REPORT에서 제거한다.
rg -n으로 src/apps/packages/scripts/tests의 함수·필드·토큰 소비자를 전수 따라간다. owns 밖 변경이 필요하면 호환 유지와 인계가 우선이다.
위 upload 라우트 이외 공용 송신·파일 서버·인증 검증기 자체의 범위 밖 결함은 재현과 파일:줄로 보고한다. 계약을 넓히지 않고 완료로 숨기지 않는다.

실제 인증 E2E는 trace/screenshot/video를 끄고 토큰·TOTP QR·개인정보가 산출물에 저장되지 않게 한다.

## 완료 판정 명령
첫 명령: npx.cmd vitest run --configLoader native -c vitest.pg.config.mts tests/pg/w4_c_onboarding.test.ts
로컬 Supabase·PG·메일 확인/TOTP 시험 환경을 준비하고 verify를 cmd.exe /d /c에서 포그라운드 실행한다. 무거운 검증은 합계 동시2개 이하.
c.spec.ts는 실제 셸 가입/로그인→회사 생성/초대 수락→회사/지점 선택→정상 AAL1→MFA→저장→동시 갱신→로그아웃을 클릭한다.
실제 네트워크에서 v2 경로·메서드·안전한 본문 구조·회사/지점·동일 멱등 키·상태를 관측하고 PG 행/감사·새로고침 결과를 대조한다.
관통 저장 대상은 기존 /api/v2/d/purchase-orders와 실제 자원 스키마를 사용한다. 문서/입력 품목 UUID를 PG에 준비하고 화면 가짜 응답으로 대체하지 않는다.
npm.cmd audit --omit=dev --json 시작/종료를 비교한다. moderate13·high0·critical0보다 증가 금지, 시작값이 낮으면 그 값 유지, 조회 실패는 미검증이다.
audit 원문 exit code·수량 판정을 분리한다. 래칫/예외/단언 완화 금지이며 이번 계약은 하네스 기준선 파일을 소유하지 않는다.
REPORT에 실패 먼저·AppUser 출처표·호출부·B/X/AD 인계 상태·미지원/준비 중·각 명령 exit code·Test Files/Tests·skip을 기록한다.
Firebase 전체 시작/종료와 C owns의 정확한 제거 집합을 구분한다. 다른 레인 감소량을 중복 공제하지 않는다.
필수 환경·클릭·인계가 없으면 미실행/차단이다. 이번 기반 부분 통과를 C 전체/R 완료로 보고하지 않는다.
서버 연결 최종 승인은 클로드 주관 security-audit run-1~3 순차 완료·각 두 검증기 통과 후다. 감사 미수행을 통과로 쓰지 않는다.


## 이어받기 (attempt 2, 안티) — 이 절만 하면 된다
앞선 코덱스가 사용 한도로 세 번 중단한 작업을 이어받는다. 설계 문서는 읽지 마라.
1. `git log -6 --stat` 과 있으면 REPORT 파일을 먼저 보고, 이미 된 것은 다시 하지 말고 이 계약 '할 일' 중 남은 항목만 끝까지 구현한다.
2. 화면 연결 증거는 실제 클릭이어야 한다 — Playwright 에서 page.route·route.fulfill·page.evaluate(fetch)로 /api/v2 를 꾸미지 마라. 로컬 Supabase 를 띄울 수 없으면 E2E 는 "미실행"으로 적는다. WSL 종료·Docker 재시작 금지.
3. 단위 전체 `npx vitest run`·UI 전체·PG 전체·tsc·check_i18n·client-secret-guard·error-leak-guard·line-guard 를 포그라운드로(Postgres 확인 후) 돌려 원문 줄을 REPORT 최종 검증 절에.

## W4 합류 보정 (attempt 3) — 이 절만 하면 된다
설계 문서는 읽지 마라. 이 레인에 통합 브랜치(rebuild/pgr2-int)가 방금 병합됐다 — P-S 구매·I-S 재고·S-S 영업·T-S 무역·B-S·X-S·U-S·Z-S·D-S·B-U·I-U·S-U 가 들어 있다.
1. **503 막음 해제**: 이 레인 코드의 `*_REQUIRED`·`*_UNSUPPORTED` 503 중 지금 저장소에 있는 함수로 연결할 수 있는 것은 실제 연결로 바꾸고, 그 시험을 503 단언에서 성공 흐름 단언으로 바꾼다(롤백·동시성·권한 거부+부수효과 0 포함). 아직 없는 묶음 때문에 못 하는 것만 REPORT 에 "남은 막음" 표(코드 파일:줄 | 기다리는 묶음)로.
2. **깨진 기존 시험**: 단언을 지우거나 느슨하게 하지 말고 동등 이상으로 전환한다. 의도된 동작 변경이면 이 계약의 원래 할 일 줄을 인용한다. 인용 못 하면 회귀로 보고 코드를 고친다.
3. 아래 레인별 항목.
4. 검증 — 포그라운드, Postgres 127.0.0.1:5432 확인 후, 하나라도 빠지면 미완료: `npx tsc --noEmit`, 단위 전체 `npx vitest run`, UI `npx vitest run -c vitest.ui.config.mts`, PG 전체 `npx vitest run -c vitest.pg.config.mts`, client-secret-guard·error-leak-guard·line-guard. 요약 줄 원문을 REPORT 최종 검증 절에. 부분 실행으로 통과라 쓰지 마라. 커밋 금지. BOM 없이. 비밀값 출력 금지. WSL 종료·Docker 재시작 금지.
- `src/lib/v2/client.ts` 의 늦은 응답 AbortError 회귀를 고쳐 `src/hooks/v2/useV2Mutation.test.ts:67,80` 을 원래 단언 그대로 통과시킨다.
- UI 35건(hrContracts·hrEducation 등 hr 시험, aiSettings, 시간 초과)과 PG pgr4_i 8건: 세션 경계·bootstrap 변경을 시험 픽스처가 따라가게 고친다(단언 유지).
- E2E `tests/e2e/w4/c.spec.ts` 에 가입→최초 회사 생성→MFA→발주 저장→만료 갱신 관통을 실제 HTTP+PG 로 추가(page.route·route.fulfill·page.evaluate fetch 금지). 실행 환경이 없으면 시험만 쓰고 REPORT 에 미실행으로.
