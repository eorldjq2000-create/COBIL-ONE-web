# PGR37-UU1 이행 완료 보고서 (W4 화면 연결: 포털 인증 및 세션 셸)

## 1. 개요 및 계약 정보
- **배치**: PGR37-UU1 (묶음 1: U-U1 — 포털 인증 및 세션 셸 연결)
- **목적**: 포털 로그인 및 전역 레이아웃·컨텍스트를 Firebase Custom Token 및 레거시 v1 API에서 Supabase Auth 및 v2 `/api/v2/portal/me`로 100% 전환
- **작업 브랜치**: `rebuild/pgr37-uu1`

---

## 2. 수정한 파일 목록 (`owns` 범위 내)
| 파일 경로 | 작업 내용 | 줄 수 (기준: <= 199줄) |
|---|---|---|
| `src/app/[lang]/portal/login/page.tsx` | Firebase Custom Token 및 레거시 API 의존 제거, Supabase `signInWithPassword` 연동, 중복 제출 방지 `inFlight` ref 적용 | 117줄 |
| `src/components/portal/PortalContext.tsx` | Firebase Auth 리스너 제거, Supabase Auth `onAuthStateChange` 및 `signOut` 연동, `/api/v2/portal/me` 프로필 fetch 및 정규화 | 149줄 |
| `src/components/portal/PortalHeader.tsx` | v2 principal profile 속성(`company_name`, `party_name`) 호환 보강 | 124줄 |
| `src/app/[lang]/portal/__tests__/portal_auth_shell.ui.test.tsx` | 신규 UI 통합 시험 작성 (Supabase 로그인 호출, `/api/v2/portal/me` 호출 및 `client_name` 검증, `signOut` 검증) | 157줄 |
| `REPORT_PGR37-UU1.md` | 결과 보고서 작성 | 본 문서 |

*모든 파일이 line-guard 200줄 래칫 기준(199줄 이하)을 준수합니다.*

---

## 3. 1단계: 실패하는 시험 후보 및 최초 실패 출력 원문

### 작성된 시험 후보
- 파일: `src/app/[lang]/portal/__tests__/portal_auth_shell.ui.test.tsx`
- 시험명: `should authenticate portal user via supabase and load principal profile from /api/v2/portal/me`
- 단언:
  - `expect(mocks.mockSupabaseSignIn).toHaveBeenCalledWith({ email: 'client@example.com', password: 'secretPassword' })`
  - `expect(mocks.mockFetch).toHaveBeenCalledWith('/api/v2/portal/me', expect.anything())`
  - `expect(profileResult?.client_name).toBe('테스트 거래처')`

### 최초 실패 출력 원문
```text
 RUN  v4.1.12 A:/lanes/pgr37-uu1

 ❯ src/app/[lang]/portal/__tests__/portal_auth_shell.ui.test.tsx (3 tests | 3 failed) 1093ms
     × should authenticate portal user via supabase and load principal profile from /api/v2/portal/me 1074ms
     × should perform portal logout through Supabase Auth signOut 8ms
     × PortalHeader renders company name and client name from v2 principal profile 10ms

⎯⎯⎯⎯⎯⎯⎯ Failed Tests 3 ⎯⎯⎯⎯⎯⎯⎯

 FAIL  src/app/[lang]/portal/__tests__/portal_auth_shell.ui.test.tsx > Portal Auth & Shell V2 Integration (PGR37-UU1) > should authenticate portal user via supabase and load principal profile from /api/v2/portal/me
AssertionError: expected "vi.fn()" to be called with arguments: [ { …(2) } ]

Number of calls: 0

 ❯ src/app/[lang]/portal/__tests__/portal_auth_shell.ui.test.tsx:102:40
    100|
    101|     await waitFor(() => {
    102|       expect(mocks.mockSupabaseSignIn).toHaveBeenCalledWith({
       |                                        ^
    103|         email: 'client@example.com',
    104|         password: 'secretPassword',

 FAIL  src/app/[lang]/portal/__tests__/portal_auth_shell.ui.test.tsx > Portal Auth & Shell V2 Integration (PGR37-UU1) > should perform portal logout through Supabase Auth signOut
 FAIL  src/app/[lang]/portal/__tests__/portal_auth_shell.ui.test.tsx > Portal Auth & Shell V2 Integration (PGR37-UU1) > PortalHeader renders company name and client name from v2 principal profile
TypeError: Cannot read properties of undefined (reading 'onAuthStateChanged')
 ❯ onAuthStateChanged ../pgr6-ui0/node_modules/@firebase/auth/src/core/index.ts:198:34
 ❯ src/components/portal/PortalContext.tsx:60:25
```

---

## 4. 2단계: 화면 및 컨텍스트 v2 전환 구현 내역

1. **포털 로그인 페이지 (`src/app/[lang]/portal/login/page.tsx`)**:
   - `signInWithCustomToken(auth, res.custom_token)` 및 `portalLogin` 레거시 호출 완전 제거
   - `@/lib/v2/auth`의 `signInWithPassword(email.trim(), password)`로 직접 전환
   - 연타 및 중복 요청 방지를 위한 `inFlight` ref 가드 추가
   - 기존의 i18n 번역 및 로딩 UI 보존

2. **포털 전역 컨텍스트 (`src/components/portal/PortalContext.tsx`)**:
   - Firebase Auth의 `onAuthStateChanged`, `signOut`, `isPortalClaim` 의존 완전 제거
   - `@/lib/v2/supabase`의 `getSupabaseClient().auth.onAuthStateChange` 및 `getSession` 리스너 연동
   - 세션 프로필 로딩을 옛 API `fetchPortalMe()`(`/api/portal/me`)에서 v2 엔드포인트 `/api/v2/portal/me` 직접 호출로 전환
   - 응답 필드(`party_name`, `company_name`)를 기존 UI 호환(`client_name`, `seller`, `settings`)과 통합 정규화
   - 로그아웃 처리 시 `@/lib/v2/auth`의 `signOut()` 호출로 세션 쿠키 정리 및 Supabase 세션 종료 연계
   - 기존 라우트 보호(미인증 시 `/ko/portal/login` 리다이렉트) 완벽 유지

3. **포털 헤더 (`src/components/portal/PortalHeader.tsx`)**:
   - v2 principal profile 속성(`company_name`, `party_name`)과 기존 `seller.name`, `client_name` 양방향 호환 처리

---

## 5. 3단계: 최종 검증 결과

### 1) 신규 UI 통합 시험 (`portal_auth_shell.ui.test.tsx`)
```text
 RUN  v4.1.12 A:/lanes/pgr37-uu1

 Test Files  1 passed (1)
      Tests  3 passed (3)
   Start at  20:31:37
   Duration  1.27s (transform 80ms, setup 0ms, import 323ms, tests 115ms, environment 668ms)
```

### 2) 기존 포털 관련 시험 5종
```text
 RUN  v4.1.12 A:/lanes/pgr37-uu1

 Test Files  5 passed (5)
      Tests  24 passed (24)
   Start at  20:31:42
   Duration  775ms (transform 383ms, setup 0ms, import 1.39s, tests 68ms, environment 1ms)
```

### 3) 타입 검사 (`npx tsc --noEmit`)
- **결과**: exit code 0 (오류 0건)

### 4) 하네스 가드 검사
- `node scripts/harness/modal-portal-guard.mjs`:
  ```text
  [Modal Portal] PASS: 1406 files scanned, 0 unportaled modal elements (allowed baseline: 8 in 7 files)
  ```
- `node scripts/harness/view-inline-guard.mjs`:
  ```text
  PASS view-inline guard: 0 violations found
  ```

---

## 6. owns 밖 파일 및 기타 발견 사항 보고
- `node scripts/harness/line-guard.mjs` 실행 시 `src/hooks/production/fetchProductionData.scope.test.ts (289줄)`가 초과로 감지되었습니다.
- 해당 파일은 이전 배치 커밋(`7f5676ca96b` PGR35-OLDT1)에서 유입된 파일로, 본 배치(`PGR37-UU1`)의 `owns` 목록 밖 파일입니다.
- 계약 규칙(owns 밖 파일 임의 수정 금지)에 따라 해당 파일은 수정하지 않고 그대로 보존합니다.
- 본 배치가 수정한 모든 파일은 117~157줄로 199줄 이하를 완벽히 준수합니다.
