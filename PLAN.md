---
intent: "PGR38-PACC — 고객 포털 계정 화면(PGR37-UU5)이 부르는 두 기능을 실제로 동작하게 한다: ① 담당자 이름 변경 PATCH /api/v2/portal/me 가 서버에 없고 표에 이름 열도 없다, ② 비밀번호 변경이 옛 Firebase 경로(/api/portal/auth/password)를 그대로 불러 Supabase 인증으로 바뀐 뒤에는 동작하지 않는다. 또 비밀번호 화면이 멱등 서명에 평문 비밀번호를 담는다."
risk: high
owns:
  - "db/migrations/0045_portal_principal_display_name.sql"
  - "src/app/api/v2/portal/me/route.ts"
  - "src/server/portal/w4/principals.ts"
  - "src/server/portal/w4/types.ts"
  - "src/lib/v2/auth.ts"
  - "src/lib/v2/__tests__/changePassword.test.ts"
  - "src/lib/portal/client/portalApi.ts"
  - "src/lib/portal/client/portalApi.test.ts"
  - "src/components/portal/PasswordChangeCard.tsx"
  - "src/app/[lang]/portal/__tests__/portal_account_ledger.ui.test.tsx"
  - "tests/pg/w4_u_patch_me.test.ts"
  - "REPORT_PGR38-PACC.md"
owns_source: "클로드 확인(11-10 21:10) — 레인 pgr37-uu5 커밋 18aad36f 기준. 표 db/migrations/0001_init.sql:2939-2947 app.portal_principal(party_id, auth_user_id, email_hmac, status — 이름 열 없음). 마이그레이션 0044 는 진행 중 레인 PGR38-QS 가 쓰므로 0045. 서버 src/app/api/v2/portal/me/route.ts:1-10(GET 만), src/server/portal/w4/principals.ts:4-34 getPrincipalProfile, 응답 타입 src/server/portal/w4/types.ts:136-145 PortalMeDto. 쓰기 경로 표준 src/server/portal/w4/definePortalRoute.ts:31-33(PATCH 는 Idempotency-Key 필수)·:75-76(멱등 기록)·:94(POST 외 성공 200). 클라이언트 src/lib/portal/client/portalApi.ts:99-112 portalChangePassword 가 '/api/portal/auth/password' 호출, 화면 src/components/portal/PasswordChangeCard.tsx:33(서명에 current_password·new_password 평문), :41 호출, :47 오류 처리. Supabase 인증 라이브러리 node_modules/@supabase/auth-js 2.119.0 의 UserAttributes.current_password(lib/types.d.ts:438) — 사장님이 '비밀번호 변경 시 현재 비밀번호 요구'·'보안 비밀번호 변경'을 켰다(11-10). src/lib/v2/auth.ts:91-95 signInWithPassword 가 provider() 로 Supabase auth 를 쓰는 선례. 다른 진행 중 레인은 이 owns 파일을 소유하지 않음(PGR38-US 는 principals.ts·types.ts 를 읽기만, 클로드 grep)."
verify: "npx tsc --noEmit && npx vitest run src/lib/v2 src/lib/portal && npx vitest run -c vitest.ui.config.mts src/app/[lang]/portal/__tests__/portal_account_ledger.ui.test.tsx && npx vitest run -c vitest.pg.config.mts tests/pg/w4_u_patch_me.test.ts tests/pg/w4_u_ && node scripts/harness/modal-portal-guard.mjs && node scripts/harness/view-inline-guard.mjs"
attempt: 1
open:
  - none
---

포그라운드로만. 하위 에이전트 금지. 커밋하지 마라. BOM 없이. 비밀값 출력 금지. 비밀번호 값을 로그·REPORT·시험 출력에 찍지 마라.
**단언 삭제·완화·skip 금지, 시험 안에서 표 구조 변경 금지. 못 고치면 파일:줄과 이유를 REPORT 에 적고 멈춘다.**

## 확정된 규칙
- **마이그레이션 0045**: `alter table app.portal_principal add column display_name text check (display_name is null or char_length(btrim(display_name)) between 1 and 100);` 한 문장만.
- **PATCH /api/v2/portal/me**: `definePortalRoute({ method:'PATCH', schema: z.object({ name: z.string().trim().min(1).max(100) }).strict(), handler })`. handler 는 `UPDATE app.portal_principal SET display_name = $1, row_version = row_version + 1, updated_at = clock_timestamp() WHERE id = session.principalId AND company_id = session.companyId RETURNING display_name`, 0행이면 404 NOT_FOUND. 응답 `{ ok: true, name }`(src/lib/portal/client/types.ts 의 PortalPatchMeResponse 모양). GET 은 그대로 두되 getPrincipalProfile 이 `name: row.display_name ?? ''` 를 함께 돌려주고 PortalMeDto 에 `name: string` 추가.
- **비밀번호 변경**: src/lib/v2/auth.ts 에 `changePassword(currentPassword, newPassword)` 추가 — `provider().updateUser({ password: newPassword, current_password: currentPassword })`, error 가 있으면 그대로 throw. portalApi.ts:99-112 portalChangePassword 는 서버 fetch 를 하지 않고 changePassword 를 불러 `{ ok: true }` 를 돌려준다(멱등키 매개변수는 없앤다 — 서버 요청이 아니다). 화면 PasswordChangeCard.tsx:33-41 의 멱등 서명·ref 를 지우고, 대신 진행 중이면 다시 누르지 못하게(버튼 disabled + 진행 중 ref) 막는다.
- **비밀번호 오류 안내**(PasswordChangeCard.tsx:47): error.code 가 'reauthentication_needed' 면 `t('보안을 위해 다시 로그인한 뒤 비밀번호를 바꿔 주세요.')`, 'weak_password' 면 `t('새 비밀번호가 보안 기준(12자 이상, 대·소문자·숫자·기호)에 맞지 않습니다.')`, 'same_password' 면 `t('지금 비밀번호와 다른 비밀번호를 입력해 주세요.')`, 현재 비밀번호가 틀린 경우(error.code 'invalid_credentials' 또는 message 에 'current password')는 `t('현재 비밀번호가 올바르지 않습니다.')`, 그 밖은 지금 문구.

## 할 일
1. **실패하는 시험 먼저**
   - tests/pg/w4_u_patch_me.test.ts(200줄 이하, 포털 세션 준비는 tests/pg/w4_u_http.test.ts 를 따른다): (a) PATCH `{ name: '  홍길동 ' }` → 200 `{ ok:true, name:'홍길동' }`, 이어 GET → name '홍길동', DB display_name '홍길동'·row_version +1. (b) `{ name: '' }` → 400, DB 그대로. (c) `{ name: 'x'.repeat(101) }` → 400. (d) `{ name:'a', extra:1 }` → 400. (e) 멱등키 없음 → 400 IDEMPOTENCY_KEY_REQUIRED. (f) 같은 멱등키·같은 본문 재전송 → 같은 응답, row_version 한 번만 증가. (g) 다른 거래처 주체의 행은 바뀌지 않는다.
   - src/lib/v2/__tests__/changePassword.test.ts: setAuthProviderForTest(src/lib/v2/auth.ts:14)로 가짜 provider 를 넣어 updateUser 가 `{ password, current_password }` 로 정확히 1회 불리는지, error 를 던지는지.
   - portal_account_ledger.ui.test.tsx 에 추가: 비밀번호 변경 시 fetch 로 '/api/portal/auth/password' 를 부르지 않는다(0회), 오류 코드 4종별 안내 문구, 진행 중 두 번 눌러도 changePassword 1회. 기존 시험 중 옛 경로·멱등키를 기대하는 단언은 새 동작에 맞게 바꾸되 수를 줄이지 않는다.
   지금 코드로 실패하는 원문을 REPORT 에(비밀번호 값은 가린다).
2. 위 규칙대로 구현.
3. 검증(포그라운드, Postgres 127.0.0.1:5432 확인 후): verify 전체 요약 줄, 시험 파일별 expect 수 전후를 REPORT 에.

## 금지
- 비밀번호를 서버 경로로 보내는 새 경로를 만드는 것, 옛 /api/portal/auth/password 를 화면에서 부르는 것, 비밀번호를 ref·state 외 저장소(localStorage 등)에 두는 것.
- 옛 경로 파일 수정·삭제, display_name 외 열 추가, owns 밖 파일 수정.
