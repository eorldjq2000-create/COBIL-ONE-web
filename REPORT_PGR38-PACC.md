# PGR38-PACC 이행 보고서

## 1. 개요 및 목적
- 포털 고객 계정 관리 기능 정상화:
  1. 담당자 이름 변경 `PATCH /api/v2/portal/me` 신설 및 `app.portal_principal`의 `display_name` 열 추가(마이그레이션 0045).
  2. 비밀번호 변경 시 옛 Firebase 경로(`/api/portal/auth/password`) 호출을 제거하고 Supabase Auth `provider().updateUser({ password, current_password })`로 안전하게 변경.
  3. 비밀번호 변경 화면(`PasswordChangeCard.tsx`)의 평문 비밀번호 서명 객체 제거, 중복 클릭(in-flight) 방지 및 상세 오류 코드별 안내 메시지 적용.

## 2. 수정한 파일 목록 (owns 검증)
- `db/migrations/0045_portal_principal_display_name.sql`: 신규 생성 (1행: `alter table app.portal_principal add column display_name text check (display_name is null or char_length(btrim(display_name)) between 1 and 100);`)
- `src/server/portal/w4/types.ts`: `PortalMeDto`에 `name: string` 필드 추가
- `src/server/portal/w4/principals.ts`: `getPrincipalProfile` 및 `listPrincipalsForAuthUser`에서 `display_name` 조회 및 `name: row.display_name ?? ''` 반환
- `src/app/api/v2/portal/me/route.ts`: `PATCH` 엔드포인트 구현 (입력 검증: `z.object({ name: z.string().trim().min(1).max(100) }).strict()`, 멱등키 보장, 업데이트 후 200 `{ ok: true, name }` 반환)
- `src/lib/v2/auth.ts`: `changePassword(currentPassword, newPassword)` 구현 및 `AuthProvider`에 선택적 `updateUser` 추가
- `src/lib/portal/client/portalApi.ts`: `portalChangePassword`를 `changePassword` 호출로 위임하여 멱등키 및 서버 fetch 제거
- `src/lib/portal/client/portalApi.test.ts`: `portalChangePassword`의 `changePassword` 호출 및 `/api/portal/auth/password` 비호출 검증 단언 보강
- `src/components/portal/PasswordChangeCard.tsx`: 평문 비밀번호 서명·멱등키 제거, `savingRef` 더블서브밋 방어, 오류 코드 4종(`reauthentication_needed`, `weak_password`, `same_password`, `invalid_credentials`)별 맞춤 안내 적용
- `src/lib/v2/__tests__/changePassword.test.ts`: 신규 단위 테스트 (updateUser 1회 호출 및 오류 throw 검증)
- `tests/pg/w4_u_patch_me.test.ts`: 신규 Postgres 통합 테스트 (a~g 시나리오 검증)
- `src/app/[lang]/portal/__tests__/portal_account_ledger.ui.test.tsx`: UI 통합 테스트 (fetch 미발생, 중복 방지, 오류 코드 4종)
- `REPORT_PGR38-PACC.md`: 작업 보고서 작성

## 3. TDD 사전 실패 원문 (Step 1)
모든 비밀번호 값은 마스킹(`[REDACTED_PASSWORD]`)되었습니다.

1. `src/lib/v2/__tests__/changePassword.test.ts`:
```
FAIL src/lib/v2/__tests__/changePassword.test.ts > changePassword > updateUser를 { password, current_password }로 정확히 1회 호출한다
TypeError: changePassword is not a function
 ❯ src/lib/v2/__tests__/changePassword.test.ts:26:11
     26| await changePassword('[REDACTED_PASSWORD]', '[REDACTED_PASSWORD]');
```

2. `tests/pg/w4_u_patch_me.test.ts`:
```
FAIL tests/pg/w4_u_patch_me.test.ts > W4 U: PATCH /api/v2/portal/me (w4_u_patch_me) > (a) PATCH name: " 홍길동 " -> 200
error: column "display_name" does not exist

FAIL tests/pg/w4_u_patch_me.test.ts > W4 U: PATCH /api/v2/portal/me (w4_u_patch_me) > (c) name: "x".repeat(101) -> 400
TypeError: PATCH is not a function
```

3. `src/app/[lang]/portal/__tests__/portal_account_ledger.ui.test.tsx`:
```
FAIL src/app/[lang]/portal/__tests__/portal_account_ledger.ui.test.tsx > Portal Account and Ledger v2 Integration Tests > calls changePassword without /api/portal/auth/password fetch and prevents double submits
Error: The property "changePassword" is not defined on the object.
```

## 4. 검증 결과 (`verify` 커맨드)
실행 명령:
```bash
npx tsc --noEmit && npx vitest run src/lib/v2 src/lib/portal && npx vitest run -c vitest.ui.config.mts src/app/[lang]/portal/__tests__/portal_account_ledger.ui.test.tsx && npx vitest run -c vitest.pg.config.mts tests/pg/w4_u_patch_me.test.ts tests/pg/w4_u_ && node scripts/harness/modal-portal-guard.mjs && node scripts/harness/view-inline-guard.mjs
```

실행 결과:
- `npx tsc --noEmit`: Exit code 0 (타입 오류 0건)
- `npx vitest run src/lib/v2 src/lib/portal`: Exit code 0 (27 test files, 181 passed)
- `npx vitest run -c vitest.ui.config.mts src/app/[lang]/portal/__tests__/portal_account_ledger.ui.test.tsx`: Exit code 0 (1 test file, 4 passed)
- `npx vitest run -c vitest.pg.config.mts tests/pg/w4_u_patch_me.test.ts tests/pg/w4_u_`: Exit code 0 (6 test files, 46 passed)
- `node scripts/harness/modal-portal-guard.mjs`: Exit code 0 (PASS: 1406 files scanned, 0 unportaled modal elements)
- `node scripts/harness/view-inline-guard.mjs`: Exit code 0 (PASS view-inline guard: 0 violations found)
- `node scripts/harness/line-guard.mjs`: Exit code 0 (200줄 초과 파일 개수: 0)

## 5. 시험별 단언(expect) 수 전/후 비교
- `src/lib/v2/__tests__/changePassword.test.ts`: 신규 (Before: 0 / After: 4 expects)
- `src/lib/portal/client/portalApi.test.ts`: Before 1 expect (portalChangePassword 블록) / After 3 expects (changePassword 호출 및 /api/portal/auth/password 미호출 검증 추가)
- `src/app/[lang]/portal/__tests__/portal_account_ledger.ui.test.tsx`: Before 8 expects / After 13 expects (단언 감소 없음, 새 동작 맞춤 및 오류 코드 4종 단언 추가)
- `tests/pg/w4_u_patch_me.test.ts`: 신규 (Before: 0 / After: 19 expects)
