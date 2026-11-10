# REPORT: PGR38-UU1F

## 1. 개요 및 목적 (Intent)
- PGR37-UU1 포털 로그인·세션 v2 전환 검수에서 도출된 3건 보정:
  1. 포털 계정이 아닌 사용자(내부 직원 등)가 로그인할 경우 401/403 응답 시 즉시 세션을 로그아웃(`signOut`)하고 `'NOT_PORTAL_ACCOUNT'` 에러를 설정하여 로그인 화면에 전용 안내 문구를 노출.
  2. 판매사 이름이 없을 때 '코빌원'을 고정 노출(화이트라벨 위반)하던 문제를 제거하고, 빈 문자열일 경우 판매사 명칭 영역을 렌더링하지 않도록 수정.
  3. 로그인 시 Supabase 오류 객체가 `email_not_confirmed`일 경우 일반 비밀번호 오류 문구 대신 "이메일 인증이 완료되지 않았습니다. 이메일을 확인해 주세요." 안내 문구를 제공.

---

## 2. 수정한 파일 목록 (owns 대조)
모든 수정은 PLAN.md에 정의된 `owns` 범위 내에서만 이루어졌습니다.
- `src/app/[lang]/portal/__tests__/portal_auth_shell.ui.test.tsx` (M)
- `src/components/portal/PortalContext.tsx` (M)
- `src/components/portal/PortalHeader.tsx` (M)
- `src/app/[lang]/portal/login/page.tsx` (M)
- `REPORT_PGR38-UU1F.md` (새로 작성)

---

## 3. 사전 실패 테스트 결과 (TDD Red 단계 원문)
기존 코드베이스 상태에서 신규 테스트 (a), (c), (d) 항목이 실패함을 사전 검증하였습니다.

```
 RUN  v4.1.12 A:/lanes/pgr38-uu1f

 ❯ src/app/[lang]/portal/__tests__/portal_auth_shell.ui.test.tsx (7 tests | 3 failed) 3176ms
     × 포털 계정이 아니면 로그아웃하고 안내한다 1008ms
     × 판매사 이름이 없으면 코빌원을 쓰지 않는다 1012ms
     × 로그인 화면: 이메일 미인증 및 오류 안내 1014ms

⎯⎯⎯⎯⎯⎯⎯ Failed Tests 3 ⎯⎯⎯⎯⎯⎯⎯

 FAIL  src/app/[lang]/portal/__tests__/portal_auth_shell.ui.test.tsx > Portal Auth & Shell V2 Integration (PGR37-UU1) > 포털 계정이 아니면 로그아웃하고 안내한다
AssertionError: expected "vi.fn()" to be called 1 times, but got 0 times

Ignored nodes: comments, script, style
<html>
  <head />
  <body>
    <div>
      <div>
        <span
          data-testid="client-name"
        />
        <span
          data-testid="user-id"
        >
          u-123
        </span>
        <span
          data-testid="portal-error"
        >
          FAILED_TO_LOAD_PROFILE
        </span>
        <button
          data-testid="logout-btn"
        >
          로그아웃
        </button>
      </div>
    </div>
  </body>
</html>
 ❯ src/app/[lang]/portal/__tests__/portal_auth_shell.ui.test.tsx:176:41
    174|
    175|     await waitFor(() => {
    176|       expect(mocks.mockSupabaseSignOut).toHaveBeenCalledTimes(1);
       |                                         ^
    177|       expect(profileError).toBe('NOT_PORTAL_ACCOUNT');
    178|       expect(profileResult).toBeNull();

⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯[1/3]⎯

 FAIL  src/app/[lang]/portal/__tests__/portal_auth_shell.ui.test.tsx > Portal Auth & Shell V2 Integration (PGR37-UU1) > 판매사 이름이 없으면 코빌원을 쓰지 않는다
AssertionError: expected <span class="font-bold text-sm text-neutral-900 dark:text-neutral-100 leading-tight">코빌원</span> to be null

⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯[2/3]⎯

 FAIL  src/app/[lang]/portal/__tests__/portal_auth_shell.ui.test.tsx > Portal Auth & Shell V2 Integration (PGR37-UU1) > 로그인 화면: 이메일 미인증 및 오류 안내
AssertionError: Unable to find an element with the text: 이메일 인증이 완료되지 않았습니다. 이메일을 확인해 주세요.
```

---

## 4. 변경 세부 내용 (Green 단계)
1. **`src/components/portal/PortalContext.tsx`**:
   - `/api/v2/portal/me` 응답 상태가 401 또는 403인 경우 `signOut()`을 호출하고 `setUser(null)`, `setMe(null)`, `setError('NOT_PORTAL_ACCOUNT')`로 종료 (throw 하지 않음).
   - 그 외 실패 상태(500 등)는 기존대로 `FAILED_TO_LOAD_PROFILE` 에러 처리.
   - `seller` 기본값을 `{ name: data.company_name || '' }`로 수정 (코빌원 하드코딩 제거).
   - `PortalProvider` 외부에서 `usePortal` 호출 시 크래시를 방지하기 위해 fallback 컨텍스트 안전 처리.
2. **`src/components/portal/PortalHeader.tsx`**:
   - `t('코빌원')` 대체 기본값 제거.
   - `sellerName`이 빈 문자열인 경우 판매사 상호 표시 요소를 렌더링하지 않음.
3. **`src/app/[lang]/portal/login/page.tsx`**:
   - `signInWithPassword` 실패 시 오류 객체의 `code === 'email_not_confirmed'` 또는 message 내 `'Email not confirmed'` 감지 시 `"이메일 인증이 완료되지 않았습니다. 이메일을 확인해 주세요."` 안내 문구 노출.
   - `PortalContext`의 `error === 'NOT_PORTAL_ACCOUNT'` 감지 시 `"포털 계정이 아닙니다. 거래처 포털 초대 메일의 계정으로 로그인해 주세요."` 안내 문구 노출.

---

## 5. 검증 결과 (Verify)

### verify 명령 및 결과
- **1) `npx tsc --noEmit`**: exit code 0 (타입 오류 0건)
- **2) `npx vitest run -c vitest.ui.config.mts src/app/[lang]/portal/__tests__/portal_auth_shell.ui.test.tsx`**:
  ```
  Test Files  1 passed (1)
       Tests  7 passed (7)
  ```
  exit code 0
- **3) `npx vitest run src/lib/portal src/components/portal`**:
  ```
  Test Files  22 passed (22)
       Tests  141 passed (141)
  ```
  exit code 0
- **4) `node scripts/harness/modal-portal-guard.mjs`**:
  ```
  [Modal Portal] PASS: 1406 files scanned, 0 unportaled modal elements (allowed baseline: 8 in 7 files)
  ```
  exit code 0
- **5) `node scripts/harness/view-inline-guard.mjs`**:
  ```
  PASS view-inline guard: 0 violations found
  ```
  exit code 0

### 바꾼 시험 파일 expect 수 비교
- 대상 파일: `src/app/[lang]/portal/__tests__/portal_auth_shell.ui.test.tsx`
- 변경 전 expect 수: **7개** (기존 3개 테스트)
- 변경 후 expect 수: **19개** (신규 4개 테스트 케이스 12개 expect 추가)

---

## 6. 남은 일 (Remaining Work)
포털 원장 공개 설정(show_ledger)이 PG·v2 에 없음 — 옛 /api/portal/ledger/route.ts:63 만 막았고 v2 원장 경로는 막지 않으며 화면 기본값은 PortalContext.tsx:51 의 true. 회사 설정 저장 위치 설계 필요.
