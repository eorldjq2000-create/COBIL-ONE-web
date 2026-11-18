# PGR100-COMPANYHDR 이행 보고서

## 1. 개요
- **목적**: v2 서버는 `x-company-id`를 회사 UUID로만 수신하는데 화면 단의 대다수 코드가 `company_code`를 보내거나 헤더를 생략하고 있어, 공통 요청 함수 세 곳(`apiFetch`, `v2AuthFetch`, `v2Fetch`)에서 `/api/v2/` 요청의 회사 헤더를 현재 로그인된 회사 UUID로 자동 변환/주입하도록 구현.
- **소유 파일(`owns`) 대조**:
  - `src/lib/v2/requestCompany.ts` (신규)
  - `src/lib/v2/requestCompany.test.ts` (신규)
  - `src/lib/apiClient.ts` (수정)
  - `src/lib/apiClient.test.ts` (수정)
  - `src/lib/v2/authFetch.ts` (수정)
  - `src/lib/v2/authFetch.test.ts` (수정)
  - `src/lib/v2/client.ts` (수정)
  - `src/lib/v2/client.test.ts` (수정)
  - `src/contexts/auth/useAuthState.ts` (수정)
  - `REPORT_PGR100-COMPANYHDR.md` (신규)

---

## 2. §0 실패하는 시험 실행 결과 (구현 전 Red 상태)

```
 RUN  v4.1.12 A:/lanes/pgr100-companyhdr

 ❯ src/lib/v2/requestCompany.test.ts (5 tests | 2 failed) 8ms
     × C2: setRequestCompany 후 값 치환 4ms
     × C3: 제외 대상 경로는 저장 후에도 값 그대로 유지, /api/v2/members 는 제외 대상이 아님 1ms
 ❯ src/lib/v2/client.test.ts (19 tests | 2 failed) 50ms
     × V1: 저장 후 v2Fetch('/api/v2/x', {}) -> 보낸 헤더 x-company-id 가 U 6ms
     × V2: companyId: 'CO_A' -> U 3ms
 ❯ src/lib/v2/authFetch.test.ts (11 tests | 2 failed) 44ms
     × A9: adds x-company-id U to headers maintaining plain object 7ms
     × A10: attaches Authorization and x-company-id U when session exists and init is undefined 4ms
 ❯ src/lib/apiClient.test.ts (11 tests | 2 failed) 37ms
     × A1: 저장 후 apiFetch('/api/v2/r/x', { headers: { 'x-company-id': 'CO_A' } }) -> fetch에 넘어간 headers의 x-company-id가 U 7ms
     × A2: 헤더 없이 부르면 U 가 붙는다 2ms

⎯⎯⎯⎯⎯⎯⎯ Failed Tests 8 ⎯⎯⎯⎯⎯⎯⎯

 FAIL  src/lib/apiClient.test.ts > apiClient > A1: 저장 후 apiFetch('/api/v2/r/x', { headers: { 'x-company-id': 'CO_A' } }) -> fetch에 넘어간 headers의 x-company-id가 U
AssertionError: expected 'CO_A' to be '11111111-1111-4111-8111-111111111111' // Object.is equality

 FAIL  src/lib/apiClient.test.ts > apiClient > A2: 헤더 없이 부르면 U 가 붙는다
AssertionError: expected undefined to be '11111111-1111-4111-8111-111111111111' // Object.is equality

 FAIL  src/lib/v2/authFetch.test.ts > v2AuthFetch > A9: adds x-company-id U to headers maintaining plain object
AssertionError: expected 'CO_A' to be '11111111-1111-4111-8111-111111111111' // Object.is equality

 FAIL  src/lib/v2/authFetch.test.ts > v2AuthFetch > A10: attaches Authorization and x-company-id U when session exists and init is undefined
AssertionError: expected [ '/api/v2/x', { headers: { …(1) } } ] to deeply equal [ '/api/v2/x', { headers: { …(2) } } ]

 FAIL  src/lib/v2/client.test.ts > v2 client requests > V1: 저장 후 v2Fetch('/api/v2/x', {}) -> 보낸 헤더 x-company-id 가 U
AssertionError: expected null to be '11111111-1111-4111-8111-111111111111' // Object.is equality

 FAIL  src/lib/v2/client.test.ts > v2 client requests > V2: companyId: 'CO_A' -> U
AssertionError: expected 'CO_A' to be '11111111-1111-4111-8111-111111111111' // Object.is equality

 FAIL  src/lib/v2/requestCompany.test.ts > requestCompany > C2: setRequestCompany 후 값 치환
AssertionError: expected null to be '11111111-1111-4111-8111-111111111111' // Object.is equality

 FAIL  src/lib/v2/requestCompany.test.ts > requestCompany > C3: 제외 대상 경로는 저장 후에도 값 그대로 유지, /api/v2/members 는 제외 대상이 아님
AssertionError: expected null to be '11111111-1111-4111-8111-111111111111' // Object.is equality

 Test Files  4 failed (4)
      Tests  8 failed | 38 passed (46)
```

---

## 3. 구현 내용 요약
1. **`src/lib/v2/requestCompany.ts`**:
   - `setRequestCompany(next)`: 현재 회사 정보(`{ id, code }`)를 모듈 레벨에 저장/초기화.
   - `resolveCompanyHeader(url, value)`: `/api/v2/` 경로(제외 대상 `/portal/`, `/onboarding/`, `/invites/`, `/files/upload/`, `/me` 제외)에 대해 값이 null, 빈 문자열, 혹은 회사 code인 경우 현재 회사 id(UUID)로 변환. 명시적인 다른 UUID나 제외 경로는 기존 값 유지.
2. **공통 요청 함수 세 곳 연동**:
   - `src/lib/apiClient.ts`: 헤더 구성 후 대소문자 무시로 `x-company-id`를 추출하고 `resolveCompanyHeader`를 호출하여 소문자 `'x-company-id'`로 주입.
   - `src/lib/v2/authFetch.ts`: `withCompany` 함수를 통해 헤더 타입(Headers, Array, Object)을 보존한 채 `x-company-id` 변환 및 주입. 토큰 없는 요청은 기존 인자 그대로 바이패스.
   - `src/lib/v2/client.ts`: `v2Fetch`의 헤더 설정 라인에 `resolveCompanyHeader` 적용.
3. **`src/contexts/auth/useAuthState.ts`**:
   - 회사 전환 시작 시(`if (companyId)`) 및 세션 없음 / 프로필 실패 시 `setRequestCompany(null)` 호출.
   - 프로필 로드 완료 시 `setRequestCompany({ id: me.profile.company.id, code: me.profile.company.code })` 주입.

---

## 4. 검증 결과 (`verify`)

1. **타입 검사**:
   ```
   npx tsc --noEmit -p .
   Exit code: 0
   ```
2. **단위 테스트**:
   ```
   npx vitest run src/lib/v2 src/lib/apiClient.test.ts src/lib/apiClient.emailRetry.test.ts src/lib/apiClient.enroll.test.ts src/contexts/auth
   Test Files: 15 passed (15)
   Tests: 95 passed (95)
   Exit code: 0
   ```
3. **UI 테스트**:
   ```
   npx vitest run -c vitest.ui.config.mts src/lib/v2 src/components/auth src/components/layout
   Test Files: 24 passed (24)
   Tests: 133 passed (133)
   Exit code: 0
   ```
4. **Line Guard**:
   ```
   node scripts/harness/line-guard.mjs
   [Line Guard] 200줄 초과 파일 개수: 0 (기준선: 0)
   [Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
   Exit code: 0
   ```
5. **Client Secret Guard**:
   ```
   node scripts/harness/client-secret-guard.mjs
   [Client Secret Guard] PASS: 모든 화면 번들 환경변수 및 콘솔 로그 보안 검사 통과
   Exit code: 0
   ```
6. **Portal Auth Points**:
   ```
   node scripts/harness/portal-auth-points.mjs
   [Portal Auth Points Gate] PASS (모든 검사 통과)
   Exit code: 0
   ```
7. **ESLint**:
   ```
   npm run lint
   [lint-flat] errors=0 warnings=220 max=220
   Exit code: 0
   ```
