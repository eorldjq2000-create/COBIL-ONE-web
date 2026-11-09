---
intent: "W4 기반 AD-S — 관리자 앱의 두 인증 입구와 로그인·MFA를 Supabase 서명 검증 및 PG 플랫폼 운영자 신원으로 통일한다."
risk: high
bundle: "같은 관리자 API를 서로 다른 verifyAdmin 함수가 보호하므로 두 입구와 로그인·MFA를 함께 바꿔야 운영자 인증 우회와 혼합 세션을 막을 수 있다."
owns:
  - db/migrations/0035_operator_audit.sql
  - tests/pg/w4_ad_operator_audit.test.ts
  - "apps/admin/src/app/api/cron/expire-subscriptions/route.ts"
  - "apps/admin/src/app/api/cron/expire-subscriptions/route.test.ts"
  - "apps/admin/src/app/api/cron/maintenance-schedule/route.ts"
  - "apps/admin/src/app/api/cron/maintenance-schedule/route.test.ts"
  - "apps/admin/src/app/api/cron/revenue-snapshot/route.ts"
  - "apps/admin/src/app/api/cron/revenue-snapshot/route.test.ts"
  - "apps/admin/src/app/api/cron/subscription-invoices/route.ts"
  - "apps/admin/src/app/api/cron/subscription-invoices/route.test.ts"
  - "apps/admin/src/server/operatorAuth.test.ts"
  - "apps/admin/src/server/operatorAudit.test.ts"
  - "REPORT_W4_AD-S.md"
  - "apps/admin/src/lib/api-auth.ts"
  - "apps/admin/src/lib/api-auth.test.ts"
  - "apps/admin/src/lib/auth/verifyAdmin.ts"
  - "apps/admin/src/lib/auth/verifyAdmin.test.ts"
  - "apps/admin/src/lib/auth/blockedAdmin.test.ts"
  - "apps/admin/src/lib/auth/stepUp.ts"
  - "apps/admin/src/lib/auth/stepUp.test.ts"
  - "apps/admin/src/contexts/AuthContext.tsx"
  - "apps/admin/src/contexts/authTypes.ts"
  - "apps/admin/src/contexts/authHelpers.ts"
  - "apps/admin/src/contexts/AuthStatusScreens.tsx"
  - "apps/admin/src/app/login/page.tsx"
  - "apps/admin/src/app/api/auth/logout/route.ts"
  - "apps/admin/src/app/api/auth/logout/route.test.ts"
  - "apps/admin/src/components/auth/AdminMfaGate.tsx"
  - "apps/admin/src/components/auth/MfaCodeForm.tsx"
  - "apps/admin/src/components/auth/MfaEnrollPanel.tsx"
  - "apps/admin/src/components/auth/StepUpDialog.tsx"
  - "apps/admin/src/components/auth/StepUpDialog.test.tsx"
  - "apps/admin/src/components/auth/stepUp.logic.ts"
  - "apps/admin/src/components/auth/stepUp.logic.test.ts"
  - "apps/admin/src/app/api/admin/mfa/status/route.ts"
  - "apps/admin/src/app/api/admin/mfa/status/route.test.ts"
  - "apps/admin/src/app/api/admin/mfa/setup/route.ts"
  - "apps/admin/src/app/api/admin/mfa/setup/route.test.ts"
  - "apps/admin/src/app/api/admin/mfa/enroll/route.ts"
  - "apps/admin/src/app/api/admin/mfa/enroll/route.test.ts"
  - "apps/admin/src/app/api/admin/mfa/verify/route.ts"
  - "apps/admin/src/app/api/admin/mfa/verify/route.test.ts"
  - "apps/admin/src/app/api/admin/mfa/backup-codes/route.ts"
  - "apps/admin/src/app/api/admin/mfa/backup-codes/route.test.ts"
  - "apps/admin/src/app/api/admin/mfa/reset/route.ts"
  - "apps/admin/src/app/api/admin/mfa/reset/route.test.ts"
  - "apps/admin/src/app/api/admin/mfa/mfa.rules.test.ts"
  - "apps/admin/src/app/api/admin/mfa/mfa.test.ts"
  - "apps/admin/src/server/operatorAuth.ts"
  - "apps/admin/src/server/operatorAudit.ts"
  - "apps/admin/src/lib/auth/operatorClient.ts"
  - "apps/admin/src/lib/auth/operatorProfile.ts"
  - "apps/admin/src/app/api/v2/operator/me/route.ts"
  - "apps/admin/src/app/api/v2/operator/context/route.ts"
  - "apps/admin/src/components/auth/__tests__/w4_operator.ui.test.tsx"
  - "apps/admin/vitest.auth-ui.config.mts"
  - "apps/admin/tsconfig.json"
  - "apps/admin/next.config.ts"
  - "tests/pg/w4_ad_operator.test.ts"
  - "tests/e2e/w4/ad.spec.ts"
  - "REPORT_W4_AD-S.md"
owns_source: "2026-11-09 A:/lanes/pgr2int HEAD dcc1b47393e1ae55e35410516efe63e6abfbbfc0. git -C A:/lanes/pgr2int ls-files apps/admin/src/lib apps/admin/src/contexts apps/admin/src/app/api/auth apps/admin/src/app/login 및 관리자 mfa 추적 목록으로 기존 경로를 확인했다. rg -n -l 'verifyAdmin' apps/admin/src 결과는 216파일이다. Get-Content api-auth.ts 및 auth/verifyAdmin.ts에서 별개 Firebase Users/Admins 조회, AuthContext.tsx에서 같은 DB 구독을 확인했다. PG 운영자 기반은 0003_platform_auth.sql의 platform_operator와 resolve_identity에 이미 있다. 새 operator 서버, 클라이언트, v2 라우트, w4 시험 및 UI 설정은 제안 경로다."
verify: "npx.cmd tsc --noEmit -p apps/admin && npm.cmd --prefix apps/admin test -- --configLoader native && npx.cmd vitest run --configLoader native -c apps/admin/vitest.auth-ui.config.mts && npx.cmd vitest run --configLoader native -c vitest.pg.config.mts && npx.cmd playwright test tests/e2e/w4/ad.spec.ts --project=chromium --workers=1 && node scripts/check_i18n.js && node scripts/harness/kst-guard.mjs && node scripts/harness/client-secret-guard.mjs && node scripts/harness/line-guard.mjs && node scripts/harness/audit-guard.mjs && npm.cmd --prefix apps/admin run harness && npm.cmd run harness"
attempt: 5
prior_failure:
  - "검수(11-09 저녁): 다른 묶음 대기를 *_REQUIRED 503 으로 막아 둔 채 끝남 — 통합 브랜치 병합 뒤 실제 연결 필요. 기존 시험 회귀 다수."
  - "3차 보정 후 PG 전체 1건 실패: tests/pg/fk_index.test.ts — 0035 새 테이블 외래키 2개에 인덱스 없음."
  - "2차 적대 검수: app.record_operator_audit·app.operator_company_context 를 REPORT 에 제안만 하고 마이그레이션에 넣지 않아 MFA 완료가 항상 503. TOTP 재사용·실패 잠금 단언을 대체 없이 삭제. 쿠키 인증 쓰기에 same-origin 검사 없음. 크론 SYSTEM_ACTOR 감사가 항상 false."
  - "코덱스가 사용 한도로 세 번 중단(00:47·01:15·06:14). 작업물은 wip 커밋에 누적. 최종 검증 전."
open:
  - "C-U가 운영자 감사용 PG 권한/함수를 새 마이그레이션에 직렬 통합해야 감사 실패 시 작업 차단을 검증할 수 있다."
  - "관리자 업무 31개 화면·90개 API·161개 Firebase 파일의 나머지 전환은 AD-U/R이며 이 인증 계약으로 완료 처리하지 않는다."
  - "실제 관리자 개발 서버·Supabase TOTP 환경과 관리자 앱 자체 audit 시작값은 미확인이다."
---

## 실행 규칙
기준은 A:/lanes/pgr2int의 위 HEAD다. owns는 관리자 인증에 필요한 정확한 경로만 허용한다.
포그라운드로만. 하위 에이전트 금지. 커밋·push 금지. BOM 없이. 배포·미리보기 배포 금지.
단언 삭제·완화·압축 금지. 기준선 완화 금지. 새 파일 200줄 이하. 새 의존성 금지.
설계 문서 읽지 마라. 필요한 사실은 이 계약 본문에 직접 적었다.
A:/lanes/_K_RULES.md, 루트와 apps/admin/AGENTS.md, 공통 보안 §12와 관리자 규칙을 따른다.
_K_RULES의 화면용 서버 수정 금지에 대해서만 이 AD-S의 정확한 서버 owns가 예외다. 고객 앱 파일은 수정하지 않는다.
읽을 스킬: C:/Users/cs376/.agents/skills/supabase/SKILL.md, C:/Users/cs376/.agents/skills/supabase-postgres-best-practices/SKILL.md, C:/Users/cs376/.agents/skills/security-best-practices/SKILL.md.
Cloudflare 설정을 바꾸지 않는다. 필요 사실은 C로 인계하고 workers-best-practices/SKILL.md·cloudflare/SKILL.md를 따른다.
시작·종료 git status --short와 변경 목록을 기록한다. 기존 slotManifest.generated.ts 변경을 보존한다.

## 실제 기반과 인증 계약
- 현재 api-auth.ts의 verifyAdmin과 auth/verifyAdmin.ts의 verifyAdmin은 별개의 Firebase 신원 판정 입구다. 양쪽을 모두 바꾼다.
- 기존 관리자 AuthContext는 Users/Admins 및 점검 상태를 onSnapshot으로 읽는다. 로그인·MFA 컴포넌트도 Firebase 사용자 토큰을 쓴다.
- app.platform_operator는 auth_user_id 고유, status ACTIVE/SUSPENDED다. 회사 회원 역할 admin 문자열은 운영자 신원의 근거가 아니다.
- app.resolve_identity(uuid)는 operator와 memberships를 반환한다. 운영자는 회사 소속이 없어도 존재하며 고객 회사 회원 권한과 다르다.
- Supabase JWT는 서명·issuer·audience·exp·sub를 검증한다. 정적 비밀 Bearer·클라이언트 role·이메일 일치만으로 통과 금지.
- 공용 verifyAccessToken.ts·resolveIdentity.ts·db/pool.ts·outbound/send.ts는 루트의 기존 파일을 읽기 전용 재사용할 수 있다.
- 필요한 경우 @cobil/server/*를 관리자 tsconfig에 정확히 매핑한다. 관리자 @/* 별칭은 유지하고 루트 모듈의 의존 경로가 실제 빌드에서 풀리는지 검증한다.
- 인증/송신 로직을 관리자용으로 복제하지 않는다. 외부 송신은 공용 safeFetch와 허용 호스트·최소화·메타 감사 경계로 묶는다.
- 관리자 v2 GET /api/v2/operator/me의 허용 응답은 authUserId,operatorId,displayName,status,aal,operatorMfaOk다.
- 활성 운영자 AAL1은 등록/승급 화면에 필요한 최소 신원만 조회할 수 있다. operatorMfaOk=false이며 업무 API 접근은 거부한다.
- GET /api/v2/operator/context는 AAL2 운영자만 대상 companyId UUID·회사의 허용 id/code/name/status를 조회한다. 사용자 헤더만으로 선택 범위를 신뢰하지 않는다.
- MFA는 Supabase TOTP enroll/challenge/verify의 실제 세션 AAL2를 확인한다. 클라이언트 성공값·유예 일수·Firebase claim으로 승급하지 않는다.
- 기존 수동 백업 코드·reset API는 Supabase 복구와 같은 것으로 취급하지 않는다. 검증된 복구가 없으면 명시적 미지원 응답과 안전한 안내로 닫고 미완료로 보고한다.

## 할 일 1번 — 실패하는 시험 먼저
1. w4_ad_operator.test.ts: 일반 직원/위조 role/정지 운영자/없는 운영자/AAL1은 업무 진입 거부, ACTIVE+AAL2만 성공한다.
2. JWT 빈 값·공백·잘못된 issuer/audience·만료·알고리즘 변조·다른 계정 sub·DB/키 조회 실패를 각각 실제 검증 입구에서 차단한다.
3. 두 verifyAdmin 입구에 같은 입력을 넣어 판정이 일치함을 확인한다. 2xx 상태·최소 응답 형태·운영자 UUID를 성공 단언에 포함한다.
4. 실제 UI 로그인→TOTP 승급→회사 UUID 선택→context 재조회→로그아웃을 실패 시험으로 먼저 만들고 실행 증거를 남긴다.
5. mfaPending=true를 일반 업무 API 우회에 쓸 수 없고 MFA route allowlist에서만 제한적으로 허용되는지 시험한다.

## 할 일 2번 — 입구 통일과 세션
1. operatorAuth.ts에서 검증한 공용 토큰·PG 신원을 바탕으로 두 verifyAdmin 래퍼가 같은 결론을 내리게 한다.
2. 기존 export/반환 모양은 호출부 216파일을 따라가며 호환시킨다. 내부 sessionToken이 필요한 곳은 서버 메모리에서만 쓰고 응답/로그/감사로 내보내지 않는다.
3. userData는 명시 허용 필드만 구성한다. 없는 회사·요금·한도를 임의 값이나 무제한으로 채우지 않는다.
4. 인증 실패 401, 활성 운영자 아님 403, AAL2 미달 403+MFA_REQUIRED, 검증 기반 설정/DB 장애는 일반화한 503으로 고정한다.
5. createErrorResponse에서 DB/SDK 예외 원문을 반환하지 않는다. 상세는 비밀값 없는 오류 코드로만 기록한다.
6. 로그인과 AuthContext는 Supabase 세션·operator/me를 쓴다. 회사 회원이 없다는 이유로 운영자를 join-company에 보내지 않는다.
7. 갱신 요청을 단일화하고 이전 계정 응답을 폐기한다. 로그아웃/차단/정지 시 보호 자식을 마운트하지 않는다.
8. 운영자 목록·상태 조회 실패는 접근 불가다. 점검 상태 조회 실패를 관리자 권한 부여의 근거로 사용하지 않는다.
9. 대상 회사 변경 시 기존 화면·캐시·진행 요청을 폐기한다. 운영자 신원을 고객 멤버십으로 변조하지 않는다.
10. 고객 대리접속은 기존 별도 동의·만료·범위 절차를 따른다. 이 계약에서 전역 RLS 우회나 서비스 역할 DML을 열지 않는다.

## 할 일 3번 — MFA·감사·기존 소비자
1. 기존 status/setup/enroll/verify는 실제 TOTP 프로토콜로 연결한다. QR/비밀 시드는 등록 UI 외에는 남기지 않고 닫을 때 폐기한다.
2. StepUpDialog는 실제 새 세션의 검증 시각과 AAL2를 확인한다. TOTP 틀림·취소·네트워크 실패 때 원래 작업/본문/멱등 키를 유지한다.
3. 기존 TOTP 생성 유틸·Firebase 토큰 검증기를 임의 삭제하지 않는다. 남은 소비자와 문자열 기반 시험을 찾아 AD-U/R에 인계한다.
4. logAuditEvent의 참/거짓 계약을 유지하되 PG append-only 감사로 연결한다. 액터 운영자 ID·대상 회사 ID·작업 코드·결과만 남긴다.
5. SYSTEM_ACTOR는 신뢰된 서버 실행기 전용이다. 사용자 요청이 system 문자열/헤더를 보내도 운영자 인증을 대체하지 못한다.
6. 감사 실패는 성공으로 감추지 않는다. 새 context 경계는 실패 응답, 쓰기 핸들러가 감사 실패를 무시하는 기존 위치는 목록과 재현을 후속 인계한다.
7. 감사 함수/권한 SQL은 REPORT로 C-U에 제출한다. db/migrations는 C-U만 수정하며 기존 0003을 덮어쓰지 않는다.
8. next.config.ts 변경은 실제 Supabase 인증 통신·공유 서버 import·빌드에 필요한 항목만이다. CSP를 별표/unsafe 정책으로 넓히지 않는다.
9. 공개 환경변수는 허용된 URL/anon 키만 쓴다. 서버 키·토큰·이메일·개인정보를 화면/로그/Sentry/URL/REPORT에 남기지 않는다.
10. rg -n으로 apps/admin 전체·고객 앱·packages/scripts/tests를 따라간다. 외부 partners-recruiting은 미확인이다.
11. UI 수용 기준은 web-interface-guidelines·design-review: label/aria, 키보드·focus, 오류 연결, 조합 중 Enter, 축소 모션을 확인한다.

실제 인증 E2E는 trace/screenshot/video를 끄고 토큰·TOTP QR·개인정보가 산출물에 저장되지 않게 한다.

## 완료 판정 명령
첫 명령: npx.cmd vitest run --configLoader native -c vitest.pg.config.mts tests/pg/w4_ad_operator.test.ts
관리자 UI 전용 설정은 jsdom·@ 별칭·실제 UI 시험만 지정한다. 기존 vitest 설정/coverage 임계치를 바꾸지 않는다.
ad.spec.ts 실행 전 E2E_BASE_URL과 AD_E2E_BASE_URL을 같은 실제 로컬 관리자 서버 URL로 설정한다. 배포 URL을 만들지 않는다.
실제 Supabase·PG와 포그라운드 개발 서버를 준비하고 verify를 cmd.exe /d /c로 실행한다. 무거운 검증 합계 동시 2개 이하.
npm.cmd audit --omit=dev --json과 npm.cmd --prefix apps/admin audit --omit=dev --json을 시작/종료 각각 비교한다.
루트 기준 moderate 13·high 0·critical 0보다 증가 금지이며 시작값이 더 낮으면 유지한다. 관리자 기준은 실측 시작값에서 악화 금지다.
audit 원문 exit code·수량 판정·조회 실패를 따로 보고한다. 네트워크 실패를 취약점 0으로 처리하지 않는다.
관리자 Firebase는 apps/admin/src를 별도로 같은 정규식으로 재측정하고 정확한 제거 집합을 보고한다. 고객 앱 래칫 감소 기여는 0이다.
REPORT에 두 입구 판정표·호환 호출부·남은 Firebase/복구 경로·감사 실패·실제 HTTP/PG/E2E·명령 exit code·Tests/skip을 적는다.
인증 부분 통과와 AD 전체 완료를 구분한다. 실제 로그인/MFA/회사 선택 미실행이면 미확인·차단이다.
서버 연결 종료의 최종 보안 승인은 클로드 주관 security-audit run-1~3 순차 완료와 각 두 검증기 통과 후다.



## 이어받기 (attempt 2, 안티) — 이 절만 하면 된다
앞선 코덱스가 사용 한도로 중단한 작업을 이어받는다. 설계 문서는 읽지 마라.
1. `git log -6 --stat` 과 있으면 REPORT 파일을 먼저 보고, 이미 된 것은 다시 하지 말고 이 계약 할 일 중 남은 항목만 끝까지 구현한다.
2. 시험은 실제 HTTP+PG 로. Playwright 가 있다면 page.route·route.fulfill·page.evaluate(fetch) 로 /api/v2 를 꾸미지 마라. WSL 종료·Docker 재시작 금지.
3. 단위 전체 `npx vitest run`·src/server·PG 전체·tsc·client-secret-guard·error-leak-guard·line-guard 를 포그라운드로(Postgres 확인 후) 돌려 원문 줄을 REPORT 최종 검증 절에.


## 보정 (attempt 3, 안티) — 이 절만 하면 된다
설계 문서는 읽지 마라. 앞 절의 "db/migrations 는 C-U 만" 규칙은 이 절에서 `db/migrations/0035_operator_audit.sql` 한 파일에 한해 해제한다(0034 는 C-U 것, 건드리지 마라). 기존 단언을 지우지 마라 — 새 시험은 새 파일로.
1. **실패하는 시험 먼저**: `tests/pg/w4_ad_operator_audit.test.ts` 에 실제 PG 로 (a) app.record_operator_audit 존재·추가 전용(UPDATE/DELETE 거부)·cobil_app 직접 SELECT 불가, (b) app.operator_company_context 가 운영자에게 허용된 회사만 반환, (c) SYSTEM_ACTOR 감사 기록 성공. 그다음 `0035_operator_audit.sql` 로 테이블·두 함수·GRANT 를 만든다(REPORT 의 제안 SQL 을 출발점으로, SECURITY DEFINER 면 search_path 고정). 기존 PG 시험 :146-148 의 null 단언은 이 마이그레이션 뒤 실제 값으로 바뀌어야 하니 그 단언만 고친다.
2. `apps/admin/src/server/operatorAudit.ts:28` SYSTEM_ACTOR 가 항상 false 인 것을 고쳐 크론 4종 감사가 기록되게 하고, `app/api/cron/expire-subscriptions/route.ts:80-90` 이 쓰기 커밋 뒤 감사 실패로 500 을 내며 자동승인을 건너뛰지 않게(감사 실패는 기록·경고, 업무 흐름은 계속) 한다. 시험 추가.
3. `apps/admin/src/server/operatorAuth.ts` authenticateOperator 한 곳에서 "쿠키로 인증됐고 메서드가 GET/HEAD 가 아니면 requireSameOrigin" 을 적용. 다른 출처 POST 403 + 부수효과 0 시험, 같은 출처 POST 통과 시험, Bearer 는 영향 없음 시험.
4. TOTP 같은 스텝 재사용 거부와 연속 실패 잠금: 로컬 Supabase 가 막아 주는지 공급자 계약으로 확인할 수 없으면 서버에서 직접 막는다(운영자별 실패 횟수·마지막 사용 스텝을 0035 테이블 또는 기존 테이블에, 10회 실패 시 잠금). 단언을 새 시험 파일에.
5. REPORT_W4_AD-S.md 에 "삭제 단언 ↔ 대체 단언" 대응표(파일:줄)를 추가.
6. 검증(포그라운드, Postgres 확인 후): `npx tsc --noEmit`, `npx tsc --noEmit -p apps/admin`, 단위 전체 `npx vitest run`, `npx vitest run -c vitest.pg.config.mts`, 관리자 앱 시험은 `npx vitest run -c apps/admin/vitest.config.mts apps/admin`(경로 인자 필수 — 없으면 저장소 전체를 집는다), client-secret-guard·error-leak-guard·line-guard. 원문 요약 줄을 REPORT 최종 검증 절에. 커밋하지 마라.


## 보정 (attempt 4, 안티) — 이 절만 하면 된다
`db/migrations/0035_operator_audit.sql` 에서 인덱스 없는 외래키 2개에 인덱스를 추가한다(fk_index 시험이 요구하는 형태). 시험은 고치지 마라. 검증: `npx vitest run -c vitest.pg.config.mts tests/pg/fk_index.test.ts tests/pg/w4_ad_operator_audit.test.ts tests/pg/w4_ad_operator.test.ts` 후 PG 전체 `npx vitest run -c vitest.pg.config.mts` 요약 줄 원문을 REPORT 에. 포그라운드로만. 커밋하지 마라.

## W4 합류 보정 (attempt 5) — 이 절만 하면 된다
설계 문서는 읽지 마라. 이 레인에 통합 브랜치(rebuild/pgr2-int)가 방금 병합됐다 — P-S 구매·I-S 재고·S-S 영업·T-S 무역·B-S·X-S·U-S·Z-S·D-S·B-U·I-U·S-U 가 들어 있다.
1. **503 막음 해제**: 이 레인 코드의 `*_REQUIRED`·`*_UNSUPPORTED` 503 중 지금 저장소에 있는 함수로 연결할 수 있는 것은 실제 연결로 바꾸고, 그 시험을 503 단언에서 성공 흐름 단언으로 바꾼다(롤백·동시성·권한 거부+부수효과 0 포함). 아직 없는 묶음 때문에 못 하는 것만 REPORT 에 "남은 막음" 표(코드 파일:줄 | 기다리는 묶음)로.
2. **깨진 기존 시험**: 단언을 지우거나 느슨하게 하지 말고 동등 이상으로 전환한다. 의도된 동작 변경이면 이 계약의 원래 할 일 줄을 인용한다. 인용 못 하면 회귀로 보고 코드를 고친다.
3. 아래 레인별 항목.
4. 검증 — 포그라운드, Postgres 127.0.0.1:5432 확인 후, 하나라도 빠지면 미완료: `npx tsc --noEmit`, 단위 전체 `npx vitest run`, UI `npx vitest run -c vitest.ui.config.mts`, PG 전체 `npx vitest run -c vitest.pg.config.mts`, client-secret-guard·error-leak-guard·line-guard. 요약 줄 원문을 REPORT 최종 검증 절에. 부분 실행으로 통과라 쓰지 마라. 커밋 금지. BOM 없이. 비밀값 출력 금지. WSL 종료·Docker 재시작 금지.
- 통합 브랜치 병합 뒤 깨진 시험이 있으면 고친다. 관리자 앱 시험은 `npx vitest run -c apps/admin/vitest.config.mts apps/admin`(경로 인자 필수), `npx tsc --noEmit -p apps/admin` 도 검증에 포함.
- **TOTP 원자화·오류 시 닫힘**: GoTrue 호출 전에 함수 하나로 시도 횟수를 먼저 +1(ON CONFLICT DO UPDATE SET failed_attempts = t.failed_attempts + 1, 잠금 시각도 같은 문장, RETURNING). 잠겼으면 GoTrue 를 부르지 않는다. 성공 시 0 으로. last_used_step 은 조건부 UPDATE 로, `last_used_step >= p_step - 2` 면 거부. DB 오류는 503 으로 닫는다(현재 operatorProfile.ts:20-22·36-37 은 오류를 삼켜 열린다). 새 PG 시험 파일: 실패 20건 Promise.all → LOCKED, 같은 스텝 성공 2건 동시 → 1건만 통과.
- **GoTrue 직접 호출 우회**: 서버 MFA 경로로 성공한 세션의 session_id 를 PG 에 기록하고, operatorAuth 는 기록된 session_id 의 AAL2 만 인정한다. 시험 추가.
- `mfa.test.ts:87-88` 경계값을 -301/+61 로 되돌린다(실검사 창 -300/+60). `w4_ad_operator_audit.test.ts` 209줄을 200줄 이하 두 파일로 나눈다.
- 통합 쪽 `0034_w4_foundation.sql:170-183` 에 app.operator_audit_event 가 있으면(C-U 합류 후) 0035 operator_audit 와 중복이니 REPORT 에 정리안만 적는다(0034 는 고치지 마라).
