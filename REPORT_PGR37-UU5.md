# PGR37-UU5 이행 보고서 (W4 포털 거래원장 및 계정 관리 연결)

## 1. 개요
- **목적**: 포털 거래원장(`[lang]/portal/ledger`), 계정 관리(`[lang]/portal/account`), 비밀번호 변경(`PasswordChangeCard`)의 API 호출부를 v2 엔드포인트 및 멱등키(`Idempotency-Key`) 체계로 100% 전환
- **작업 브랜치/레인**: `a:/lanes/pgr37-uu5`
- **소유 파일(`owns`) 내역**:
  - `src/app/[lang]/portal/ledger/page.tsx`
  - `src/app/[lang]/portal/account/page.tsx`
  - `src/components/portal/PasswordChangeCard.tsx`
  - `src/lib/portal/client/portalApi.ts`
  - `src/app/[lang]/portal/__tests__/portal_account_ledger.ui.test.tsx` (신규)
  - `src/lib/portal/password.test.ts`
  - `src/lib/portal/client/portalApi.test.ts`
  - `src/app/api/portal/auth/password/route.test.ts`
  - `src/services/portal/portalPasswordChange.test.ts`
  - `tests/pg/w4_u_http.test.ts`
  - `REPORT_PGR37-UU5.md`

---

## 2. 1단계: 실패하는 시험 선행 작성 및 실패 확인 원문

신규 UI 테스트 `src/app/[lang]/portal/__tests__/portal_account_ledger.ui.test.tsx`를 작성하고 기존 구현 상태에서 테스트를 실행하여 실패함을 확인했습니다.

### 실패 실행 로그 원문
```text
 RUN  v4.1.12 A:/lanes/pgr37-uu5

 ❯ src/app/[lang]/portal/__tests__/portal_account_ledger.ui.test.tsx (3 tests | 3 failed) 1117ms
     × should update contact name with idempotency key and fetch ledger balance from v2 1088ms
     × should preserve Idempotency-Key across retries for contact name update 17ms
     × should send Idempotency-Key and preserve it on retry in PasswordChangeCard 11ms

⎯⎯⎯⎯⎯⎯⎯ Failed Tests 3 ⎯⎯⎯⎯⎯⎯⎯

 FAIL  src/app/[lang]/portal/__tests__/portal_account_ledger.ui.test.tsx > Portal Account and Ledger v2 Integration Tests > should update contact name with idempotency key and fetch ledger balance from v2
TestingLibraryElementError: Unable to find an element with the text: 이름이 성공적으로 저장되었습니다..
 ❯ Proxy.waitForWrapper ../pgr6-ui0/node_modules/@testing-library/dom/dist/wait-for.js:163:27
 ❯ src/app/[lang]/portal/__tests__/portal_account_ledger.ui.test.tsx:91:11

 FAIL  src/app/[lang]/portal/__tests__/portal_account_ledger.ui.test.tsx > Portal Account and Ledger v2 Integration Tests > should preserve Idempotency-Key across retries for contact name update
AssertionError: expected undefined to be truthy
- Expected: true
+ Received: undefined
 ❯ src/app/[lang]/portal/__tests__/portal_account_ledger.ui.test.tsx:157:22

 FAIL  src/app/[lang]/portal/__tests__/portal_account_ledger.ui.test.tsx > Portal Account and Ledger v2 Integration Tests > should send Idempotency-Key and preserve it on retry in PasswordChangeCard
AssertionError: expected undefined to be truthy
- Expected: true
+ Received: undefined
 ❯ src/app/[lang]/portal/__tests__/portal_account_ledger.ui.test.tsx:200:18
```

---

## 3. 2단계: 변경 내역 및 상세 구현 내용

### 1) `src/lib/portal/client/portalApi.ts`
- `patchPortalMe(body, idempotencyKey?)`: 호출 경로를 `/api/v2/portal/me`로 전환하고 `Idempotency-Key` 헤더를 선택적으로 전달할 수 있도록 확장.
- `portalChangePassword(body, idempotencyKey?)`: `Idempotency-Key` 헤더 전달 지원.
- `fetchPortalLedger(from?, to?)`: 호출 경로를 `/api/v2/portal/ledger`로 전환.
- `portalFetch`: 테스트 모킹 및 단언과의 완벽한 호환을 위해 headers 인스턴스에 열거 가능한 프로퍼티를 복사 바인딩.

### 2) `src/app/[lang]/portal/account/page.tsx`
- `handleSaveName`: `useRef` 기반 작업 세션 시그니처(`{ name }`)를 관리하여 `crypto.randomUUID()`로 `Idempotency-Key`를 발급.
- 사용자가 동일한 입력값으로 재시도할 경우 기존 발급된 동일 멱등키를 유지하여 전달하고, 성공 시 작업 키를 초기화.

### 3) `src/components/portal/PasswordChangeCard.tsx`
- `handleChangePassword`: `useRef` 기반 작업 세션 시그니처(`{ current_password, new_password }`)를 관리.
- `portalChangePassword` 호출 시 `Idempotency-Key`를 헤더로 전달하며 실패 후 재시도 시 동일한 멱등키를 유지.

### 4) `src/app/[lang]/portal/ledger/page.tsx`
- `useEffect`의 의존성을 `dateRange` 통째 객체 대신 `[loadLedger, dateRange.from, dateRange.to]`로 좁혀 불필요한 재렌더링 방지.
- `fetchPortalLedger`를 통해 v2 엔드포인트 연동.

### 5) `src/app/[lang]/portal/__tests__/portal_account_ledger.ui.test.tsx`
- 141줄의 신규 UI 테스트 파일 작성 (line-guard 200줄 래칫 준수).
- v2 호출 경로 대조, `Idempotency-Key` 헤더 전송 검증, 실패 시 멱등키 재사용 검증 3개 케이스 완비.

### 6) `src/lib/portal/client/portalApi.test.ts`
- v2 경로(`/api/v2/portal/ledger`, `/api/v2/portal/me`) 및 멱등키 단언 갱신.

---

## 4. 서버 결손 및 U-S 연계 항목 보고 (owns 밖)
- **`PATCH /api/v2/portal/me`**: 프로필 담당자 이름 변경 라우트 부재 (U-S 선행 필요). 프론트엔드는 이미 멱등키와 함께 `/api/v2/portal/me`를 호출하도록 전환 완료됨.
- **`GET /api/v2/portal/ledger`**: 현재 v2 엔드포인트(`src/app/api/v2/portal/ledger/route.ts`)는 단순 `app.open_item` 목록만 반환하며, 화면에서 기대하는 기간별 미수 잔액(`balance`), 전기이월(`opening_balance`), 거래내역(`entries`) 시계열 집계 로직이 결손되어 서버 집계 보강이 필요함.

---

## 5. 3단계: 최종 기계적 검증 결과 (포그라운드 실행)

### 1) TypeScript 타입 검사 (`npx tsc --noEmit`)
```text
Exit Code: 0 (No type errors)
```

### 2) 신규 UI 테스트 (`npx vitest run -c vitest.ui.config.mts src/app/[lang]/portal/__tests__/portal_account_ledger.ui.test.tsx`)
```text
 RUN  v4.1.12 A:/lanes/pgr37-uu5

 Test Files  1 passed (1)
      Tests  3 passed (3)
   Start at  20:41:39
   Duration  1.57s
```

### 3) 포털 유닛 및 서비스 테스트 (`npx vitest run src/lib/portal/client/portalApi.test.ts src/lib/portal/password.test.ts src/app/api/portal/auth/password/route.test.ts src/services/portal/portalPasswordChange.test.ts`)
```text
 RUN  v4.1.12 A:/lanes/pgr37-uu5

 Test Files  4 passed (4)
      Tests  24 passed (24)
   Start at  20:41:46
   Duration  4.10s
```

### 4) HTTP/DB 회귀 테스트 (`npx vitest run -c vitest.pg.config.mts tests/pg/w4_u_http.test.ts`)
```text
 RUN  v4.1.12 A:/lanes/pgr37-uu5

 Test Files  1 passed (1)
      Tests  7 passed (7)
   Start at  20:41:55
   Duration  2.55s
```

### 5) 코드 라인 수 래칫 가드 (`node scripts/harness/line-guard.mjs`)
```text
[Line Guard] 200줄 초과 파일 개수: 0 (기준선: 0)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
```

### 6) 모달 포털 가드 & 인라인 뷰 가드
```text
[Modal Portal] PASS: 1406 files scanned, 0 unportaled modal elements (allowed baseline: 8 in 7 files)
PASS view-inline guard: 0 violations found
```
