---
intent: "PGR37-UU1 — 조사 보고서(ag-inv-uu/REPORT_AG-INV-UU.md)의 해당 묶음 절을 그대로 이행: 화면·서버를 v2 로 실제 연결하고 실패하는 시험부터."
risk: medium
bundle: "W4 화면 연결 — 조사 보고서가 컴포넌트 3~6개 단위로 나눈 묶음 하나."
owns:
  - "src/app/[lang]/portal/login/page.tsx"
  - "src/app/[lang]/portal/layout.tsx"
  - "src/components/portal/PortalContext.tsx"
  - "src/components/portal/PortalLayout.tsx"
  - "src/components/portal/PortalHeader.tsx"
  - "src/app/[lang]/portal/__tests__/portal_auth_shell.ui.test.tsx"
  - "src/components/portal/portalGuard.test.ts"
  - "src/lib/portal/client/portalApi.test.ts"
  - "src/app/api/portal/auth/login/route.test.ts"
  - "src/app/api/portal/auth/logout/route.test.ts"
  - "src/proxy.portal.test.ts"
  - "REPORT_PGR37-UU1.md"
owns_source: "클로드 확인(11-10) — 위 보고서의 묶음 절 owns 목록을 그대로 옮김(백틱 경로 추출). 통합 브랜치 da9e9ef3 기준."
verify: "npx tsc --noEmit && npx vitest run && node scripts/harness/modal-portal-guard.mjs && node scripts/harness/view-inline-guard.mjs && node scripts/harness/line-guard.mjs"
attempt: 1
open:
  - none
---

포그라운드로만. 하위 에이전트 금지. 커밋하지 마라. BOM 없이. 비밀값 출력 금지. 설계 문서는 읽지 마라.
**기능을 지우거나 항상 503 으로 바꾸거나 단언을 지우거나 느슨하게 하거나 시험 제한 시간을 늘려 통과시키는 것 금지(사장님 규칙). 가짜 fetch 가 요청 내용과 상관없이 성공을 주는 시험 금지 — 목은 경로·메서드·x-company-id 헤더가 맞을 때만 성공을 돌려준다. 못 고치면 파일:줄과 이유를 REPORT 에 적고 멈춘다.**

## 할 일 — 아래 절이 계약 본문이다(보고서에서 그대로 옮김)
1. 아래 "실패하는 시험 후보"를 먼저 쓰고 실패를 확인(원문을 REPORT 에).
2. 아래 목적대로 owns 안의 화면·훅·서버를 고쳐 시험을 통과시킨다. owns 밖 파일을 고쳐야 통과하는 경우 그 파일은 고치지 말고 REPORT 에 파일:줄과 이유.
3. 검증(포그라운드, Postgres 127.0.0.1:5432 확인 후): npx tsc --noEmit, npx vitest run, npx vitest run -c vitest.ui.config.mts, 서버 파일을 바꿨으면 npx vitest run -c vitest.pg.config.mts. 요약 줄 원문을 REPORT 최종 검증 절에.

### 묶음 1: U-U1 — 포털 인증 및 세션 셸 연결 계약 (4개 파일)
- **intent**: 포털 로그인 및 전역 레이아웃·컨텍스트를 Firebase Custom Token에서 Supabase Auth/v2 `/api/v2/portal/me`로 100% 전환
- **owns**:
  - `src/app/[lang]/portal/login/page.tsx`
  - `src/app/[lang]/portal/layout.tsx`
  - `src/components/portal/PortalContext.tsx`
  - `src/components/portal/PortalLayout.tsx`
  - `src/components/portal/PortalHeader.tsx`
  - `src/app/[lang]/portal/__tests__/portal_auth_shell.ui.test.tsx` (신규 제안)
- **실패하는 시험 후보**:
  - 이름: `should authenticate portal user via supabase and load principal profile from /api/v2/portal/me`
  - 단언:
    - `expect(mockSupabaseSignIn).toHaveBeenCalledWith({ email: 'client@example.com', password: 'secretPassword' })`
    - `expect(mockFetch).toHaveBeenCalledWith('/api/v2/portal/me', expect.anything())`
    - `expect(profileResult.client_name).toBe('테스트 거래처')`
- **서버가 "없음"이라 막히는 항목**:
  - 포털 계정의 Supabase Auth 회원가입/비밀번호 연동 또는 포털 전용 인증 엔드포인트 연계 필요.
- **이 화면에 있는 쓰기 버튼과 지금 멱등키 처리**:
  - 로그인 폼 제출 버튼 (`src/app/[lang]/portal/login/page.tsx:108`): `handleSubmit` (`:24`) -> `portalLogin` (`src/lib/portal/client/portalApi.ts:75`) 호출. 현재 `portalFetch`(`:42`)에 `Idempotency-Key` 헤더 설정 로직이 없어 **멱등키 미적용 (헤더 누락)** 상태임.
- **이 화면이 쓰는 기존 시험 파일 목록**:
  - `src/components/portal/portalGuard.test.ts`
  - `src/lib/portal/client/portalApi.test.ts`
  - `src/app/api/portal/auth/login/route.test.ts`
  - `src/app/api/portal/auth/logout/route.test.ts`
  - `src/proxy.portal.test.ts`


## 금지
- 기능·분기·라우트 삭제, 항상 503, 단언 삭제·완화, 시험 제한 시간 늘리기, 요청과 무관하게 성공을 주는 가짜 fetch.
- owns 밖 파일 수정, 커밋, 공용 클라이언트 src/lib/v2/client.ts 수정.
- 새 파일 200줄 초과(line-guard) — 시험은 새 파일로 나눈다.
- 화면 시험을 수집 경로 밖(tests/ui, tests/finance 등)에 두는 것. vitest.ui.config.mts:10-16 이 모으는 곳은 src/components/**/__tests__/*.ui.test.tsx·src/app/**/__tests__/*.ui.test.tsx 다. 전체 UI 실행 원문에 새 시험 파일 이름이 찍혀야 한다.
- tests/e2e 의 page.route 가 메서드·x-company-id 를 보지 않고 성공을 주는 것, route 처리기 안 expect.
- 시험 안에서 ALTER TABLE·CREATE·DROP 로 표 구조를 바꿔 통과시키는 것, 등록부·전수 시험에서 검사 대상을 필터로 빼는 것, v2 요청이 실패하면 옛 경로(/api/... v1·Firestore)로 조용히 넘어가는 대체 동작.
- v2 로 바꾼 쓰기 요청의 멱등키를 클릭마다 새로 만드는 것(같은 작업의 재시도는 같은 Idempotency-Key — v2Fetch 에 headers 로 넘긴다). useEffect·useCallback 의존성에 번역 함수 t 나 appUser 객체를 통째로 넣는 것(값으로 좁힌다).
- 아래 옛 데이터 출처 줄(조사 보고서 대조표)을 그대로 남긴 채 통과시키는 것. 각 줄은 v2 엔드포인트 호출로 바뀌어야 한다:
  | `[lang]/portal/account` | `src/app/[lang]/portal/account/page.tsx` | 컨텍스트 구독 · `usePortal().me` (`src/components/portal/PortalContext.tsx:25`)<br>옛 API · `patchPortalMe` (`src/lib/portal/client/portalApi.ts:98`) | 조회: `/api/v2/portal/me` (`src/app/api/v2/portal/me/route.ts:4`)<br>수정: **없음** (`PATCH /api/v2/portal/me` 미구현, 현재 `GET`만 export) | ① 담당자 이름 수정 (`handleSaveName`, `:18`): 옛 `PATCH /api/portal/me` (`:24`) → 대응 v2: **없음** (`PATCH /api/v2/portal/me` 라우트 신설 필요)<br>② 로그아웃 (`logout`, `:107`): 옛 `POST /api/portal/auth/logout` + `signOut(auth)` → 대응 v2: Supabase Auth `signOut` | 레거시의존 |
  | 공용 셸 | `src/app/[lang]/portal/layout.tsx` | `PortalProvider` 마운트 (`src/components/portal/PortalContext.tsx:23`) | `/api/v2/portal/me` (`src/app/api/v2/portal/me/route.ts:4`) | 쓰기 없음 (포털 레이아웃 감싸기) | 레거시의존 |
  | 공용 셸 | `src/components/portal/PortalContext.tsx` | **Firebase Auth 직접** · `onAuthStateChanged` (`src/components/portal/PortalContext.tsx:5, 60`)<br>클레임 검증 · `isPortalClaim` (`:70`)<br>옛 API · `fetchPortalMe` (`:34, 85`)<br>옛 API · `portalLogout` (`:44`) | 세션 프로필: `/api/v2/portal/me` (`src/app/api/v2/portal/me/route.ts:4`)<br>인증 리스너: Supabase Auth (`supabase.auth.onAuthStateChange`) | 로그아웃: 옛 `POST /api/portal/auth/logout` + `signOut(auth)` (`:44, 49`) → 대응 v2: Supabase Auth `signOut` | 레거시의존 |
  | 공용 셸 | `src/components/portal/PortalHeader.tsx` | 컨텍스트 구독 · `usePortal().me` (`src/components/portal/PortalContext.tsx:13`) | `/api/v2/portal/me` | 쓰기 없음 (데스크톱 네비게이션 및 로그아웃 버튼) | 레거시의존 |
  | 공용 셸 | `src/components/portal/PortalLayout.tsx` | 컨텍스트 구독 · `usePortal()` (`src/components/portal/PortalLayout.tsx:13`) | `/api/v2/portal/me` | 쓰기 없음 (로딩 스피너 및 반응형 메인 컨테이너) | 레거시의존 |
