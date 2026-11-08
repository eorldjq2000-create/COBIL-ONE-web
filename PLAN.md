---
intent: PGR14-AUTH(W3) — 화면 로그인·세션·라우트 보호·구독 가드를 Firebase 에서 Supabase Auth + /api/v2/me 로 옮긴다(ADR D1·D5). W2 스파이크(REPORT_PGR12-SPIKEAUTH.md 3·5절)가 막힌 지점 9곳을 찾았고, 서버 쪽 인증·MFA·지점 격리는 로컬 Supabase 에서 관통됨. useAuth() 를 쓰는 화면 190개 파일이 같은 모양의 값을 계속 받아야 한다.
risk: high
bundle: 공통 인증 계층 전환은 쪼개면 중간 상태가 깨지므로 한 계약
owns:
  - src/contexts/AuthContext.tsx
  - src/contexts/auth/**
  - src/components/SubscriptionGuard.tsx
  - src/app/[lang]/login/**
  - src/app/auth/callback/**
  - src/hooks/hr/useHrScope.ts
  - src/lib/apiClient.ts
  - src/lib/v2/**
  - src/hooks/v2/**
  - src/components/auth/**
  - src/app/api/v2/me/**
  - src/server/auth/**
  - tests/pg/me_profile.test.ts
  - tests/e2e/auth_swap.spec.ts
  - src/locales/ko.json
  - src/locales/en.json
  - src/locales/ja.json
  - src/locales/zh.json
  - REPORT_PGR14-AUTH.md
  - src/proxy.ts
  - src/proxy*.test.ts
  - src/hooks/sidebar/useSidebarAuth.ts
  - src/components/layout/BlockedScreen.tsx
  - src/lib/apiClient*.test.ts
  - src/lib/api-auth.mfa.test.ts
owns_source: 클로드 확인(11-08 19:30) — W2 보고서 A:/lanes/pgr12-spikeauth/REPORT_PGR12-SPIKEAUTH.md 3절 표(useLoginFlow.ts·AuthContext.tsx·useAuthState.ts·useRouteProtection.ts·SubscriptionGuard.tsx·useHrScope.ts·v2/client.ts·MFA 모달 부재·소셜 콜백). git grep 집계 — useAuth() 사용 190파일, @/lib/apiClient import 112파일, AuthContextType 필드(currentUser·appUser·loading·isLoading·currentViewBranchId·setCurrentViewBranchId, src/contexts/AuthContext.tsx:21~28), appUser 필드 사용 빈도 상위: company_code 361·role 141·uid 115·rank 63·branch 50·user_name 39·custom_permissions 18·planType 12·company_name 10·branch_uid 9·subscription_end_date 13·activeModules 12·subscriptionStatus 7·stamp_url 7·serviceCredits 6·email 6·companyDefaultWriteRank 5·branch_isolation 5·ai_token_balance 4·is_approved 3·mfa_enabled 2. /api/v2/me(src/app/api/v2/me/route.ts:31~36)는 authUserId·isPlatformOperator·operatorMfaOk·memberships 만 반환.
verify: npx tsc --noEmit -p . && npx vitest run -c vitest.ui.config.mts && npx vitest run src/contexts src/lib src/hooks src/components && npx vitest run -c vitest.pg.config.mts && node scripts/check_i18n.js && node scripts/harness/line-guard.mjs && node scripts/harness/client-secret-guard.mjs && node scripts/harness/firebase-ratchet.mjs && test -s REPORT_PGR14-AUTH.md
attempt: 2
prior_failure:
  - 1차(코덱스)는 구현·AppUser 대응표까지 끝내고 최종 검증 전에 사용 한도로 중단. 남은 것은 REPORT_PGR14-AUTH.md "미확인·계약 밖 차단" 4건 — 로컬 Supabase 미기동으로 E2E 미실행, src/proxy.ts 가 /auth/callback 을 /ko/auth/callback 으로 리다이렉트, 옛 로그아웃(useSidebarAuth.ts·BlockedScreen.tsx)이 Firebase 직접 호출, 옛 시험(src/lib/apiClient*.test.ts·src/lib/api-auth.mfa.test.ts)이 Firebase 토큰을 단언.
open:
  - none
---

## 2차 (attempt 2, 안티 이어받기) — 이 절만 하면 된다
1차 구현은 커밋돼 있다. 대응표·구현을 다시 쓰지 말고 이어서 마무리만 한다. **설계 문서(ADR·W2 보고서 등)는 읽지 마라** — 필요한 사실은 이 절과 REPORT_PGR14-AUTH.md 에 다 있다.
1. owns 추가: `src/proxy.ts`(/auth/callback 경로만 언어 접두어 리다이렉트에서 예외 — 그 외 동작 변경 금지), `src/hooks/sidebar/useSidebarAuth.ts`, `src/components/layout/BlockedScreen.tsx`(로그아웃을 공통 Supabase 세션 종료로), `src/lib/apiClient*.test.ts`, `src/lib/api-auth.mfa.test.ts`, `src/proxy*.test.ts`.
2. 옛 시험이 Firebase 토큰을 단언하는 부분은 **새 동작(Supabase 세션 토큰)을 같은 강도로 단언**하도록 바꾼다. 단언을 지우거나 약하게 하지 마라. 바꾼 단언마다 파일:줄 전후를 REPORT 표로.
3. 로컬 Supabase 기동: Docker Desktop 을 켜고 엔진이 준비될 때까지 기다린 뒤 W2 의 scripts/spike 절차로 `npx supabase start`. 그래도 안 되면 오류 원문을 REPORT 에 남기고 E2E 는 "미실행"으로 명시(통과라고 쓰지 마라).
4. 계약 verify 전체를 포그라운드로(Postgres 확인 후) 실행하고 REPORT "최종 검증 결과" 절에 명령·exit code·Test Files/Tests 원문 줄을 채운다.
5. firebase-ratchet 이 줄었는지 숫자로.

포그라운드로만. 하위 에이전트 금지. 시험은 포그라운드로. 커밋하지 마라(클로드가 검수 후 커밋). BOM 없이.
먼저 읽을 것: A:/lanes/pgr12-spikeauth/REPORT_PGR12-SPIKEAUTH.md 전체, AGENTS.md §0·§2, ADR A:/안티그래비티/코빌원/_next/design/pg-rebuild/00_ADR.md D1·D5·D10, C:/Users/cs376/.agents/skills/security-best-practices/references/javascript-typescript-react-web-frontend-security.md, Supabase Auth 공식 문서(세션·onAuthStateChange·MFA TOTP enroll/challenge/verify·aal).
**가장 중요한 규칙 — 반복된 결함을 막는다**: useAuth() 가 주는 값의 **모양만 유지하고 속을 비우지 마라**. AppUser 의 모든 필드(위 owns_source 목록 전부)에 대해 "새 출처(v2 테이블·/me 응답 필드) 또는 출처 없음"을 대응표로 만들고, 출처 없음인 필드는 null 을 넣되 그 필드를 쓰는 호출부 파일 목록을 git grep 으로 뽑아 REPORT 에 적는다. 출처가 있는데 비워 두는 것은 실패다.
**기존 시험 단언 삭제·완화 금지. 새 의존성 금지.** 비밀값은 서버 환경변수로만(화면은 NEXT_PUBLIC_SUPABASE_URL·ANON_KEY 만).

## 할 일 1번 — 실패하는 시험 먼저
- `tests/pg/me_profile.test.ts`: /api/v2/me 가 로그인 사용자의 회사(id·code·이름)·지점·역할 등급·권한(permission_grant 요약)·구독 상태(구독·결제 테이블에서)·MFA 단계(aal)를 돌려준다. 다른 회사 데이터는 섞이지 않는다. 민감 열(암호문·해시)은 없다.
- UI 시험(AuthContext): Supabase 세션이 있으면 appUser 의 대응표 필드가 채워지고, 세션이 없으면 보호 경로에서 로그인으로 보낸다. aal1 상태로 MFA 필수 권한자가 들어오면 MFA 승급 화면을 띄운다.
- `tests/e2e/auth_swap.spec.ts`(Playwright, 로컬 Supabase — W2 의 scripts/spike 절차 재사용): 화면 로그인 버튼으로 로그인 → TOTP 승급 → /hr/contracts 목록이 보임 → 로그아웃.

## 할 일
2. /api/v2/me 확장(서버): 위 필드를 v2 테이블에서 조회. 회사 여러 개 소속이면 목록과 현재 선택 회사.
3. AuthContext·useAuthState: Firebase 제거, Supabase onAuthStateChange + /me 로 appUser 구성(대응표대로). currentUser 는 Supabase User 로(쓰는 곳 8곳의 사용 속성을 확인해 맞춤).
4. useRouteProtection·SubscriptionGuard·useHrScope: Supabase 세션·/me 기준으로.
5. 로그인 화면 useLoginFlow: signInWithPassword, MFA 등록(QR)·검증 컴포넌트(src/components/auth/**), 카카오 OAuth 버튼과 `/auth/callback` 경로(로컬 확인 불가면 코드만 + REPORT 미확인 표시). 네이버는 ADR 열린 질문이라 버튼 숨김 + REPORT.
6. apiClient.ts: 토큰 출처를 Supabase 세션으로. 옛 v1 API 는 Firebase 토큰을 검증하므로 이제 실패한다 — 그 화면 목록(아직 v1 을 부르는 화면)을 git grep 으로 뽑아 REPORT 에 "W4 이전 대상"으로. 이 화면들은 401 시 "새 구조로 이전 중" 안내를 띄우고 무한 재시도·로그아웃 반복을 하지 않게.
7. firebase-ratchet 은 줄어야 한다(늘면 실패). 화면 문구는 t() 정적 키 + 4개 언어.
8. verify 포그라운드(Postgres·로컬 Supabase 확인 후). REPORT: 실패 먼저, AppUser 대응표, 출처 없음 필드와 호출부, v1 화면 목록, 시험 결과 원문 숫자.
