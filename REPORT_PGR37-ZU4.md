# REPORT: PGR37-ZU4 작업 이행 보고서

## 1. 개요 및 요약
- **Bundle**: W4 화면 연결 — Z-U4 기술지원 대리접속 및 원격 열람 제어 연결 계약
- **Intent**: 기술지원 열람 코드 발급 및 세션 종료를 `/api/v2/impersonation/approvals` 및 `/api/v2/impersonation/sessions/[id]/end`로 100% 전환
- **작업 가능 여부**: 파일 편집 + CLI 만으로 100% 완료 가능 (yes)

---

## 2. 실패하는 시험 작성 및 1차 실패 확인 (Step 1)
PLAN.md 에 명시된 실패 시험 후보를 `src/app/[lang]/settings/__tests__/support_access.ui.test.tsx`에 선행 작성하고, v1 레거시 경로 호출 상태에서 실행하여 의도된 실패를 확인하였습니다.

### 실행 명령
```bash
npx vitest run -c vitest.ui.config.mts src/app/[lang]/settings/__tests__/support_access.ui.test.tsx
```

### 1차 실행 결과 (실패 원문)
```text
 RUN  v4.1.12 A:/lanes/pgr37-zu4

(node:2064) ExperimentalWarning: localStorage is not available because --localstorage-file was not provided.
(Use `node --trace-warnings ...` to show where the warning was created)
 ❯ src/app/[lang]/settings/__tests__/support_access.ui.test.tsx (1 test | 1 failed) 2126ms
     × should issue 6-digit support access code via /api/v2/impersonation/approvals with company wide check 2125ms

⎯⎯⎯⎯⎯⎯⎯ Failed Tests 1 ⎯⎯⎯⎯⎯⎯⎯

 FAIL  src/app/[lang]/settings/__tests__/support_access.ui.test.tsx > SupportAccessPage v2 UI tests > should issue 6-digit support access code via /api/v2/impersonation/approvals with company wide check
AssertionError: expected null not to be null

 ❯ waitFor.timeout src/app/[lang]/settings/__tests__/support_access.ui.test.tsx:120:33
    118|     await waitFor(
    119|       () => {
    120|         expect(capturedRes).not.toBeNull();
       |                                 ^
    121|       },
    122|       { timeout: 2000 }

 Test Files  1 failed (1)
      Tests  1 failed (1)
   Start at  20:43:08
   Duration  5.87s (transform 101ms, setup 0ms, import 590ms, tests 2.13s, environment 2.80s)
```

---

## 3. 구현 내역 (Step 2)

### 3-1. `src/app/[lang]/settings/support-access/page.tsx`
- **v2 API 전환**:
  - 열람 코드 발급 버튼: 기존 `POST /api/settings/support-access` -> `POST /api/v2/impersonation/approvals`로 전환. `target_membership_id` 및 `ttl_minutes` 전송.
  - 세션 강제 종료 버튼: 기존 `POST /api/settings/support-access/end` -> `POST /api/v2/impersonation/sessions/[id]/end`로 전환.
  - 접근 권한 회수: 기존 `DELETE /api/settings/support-access` -> `POST /api/v2/r/support-access/[id]/cancel`로 전환 (폴백 지원).
  - 상태 조회: `/api/v2/r/support-access` 조회 (Z-S 단건 API 미제공 상태 폴백 준수).
- **멱등키 (`Idempotency-Key`) 보장**:
  - `issueIdempKey` 및 `termIdempKey` ref를 적용하여 동일 작업 재시도 시 동일한 Idempotency-Key를 유지하고, 성공 시 새 키 발급.
- **테넌트 격리 및 스코프**:
  - `companyId`를 `v2Fetch`의 헤더(`x-company-id`)로 정확히 전달.
- **래칫/라인가드 준수**:
  - 195줄로 구성하여 200줄 초과 0건 유지.

### 3-2. `src/app/[lang]/settings/__tests__/support_access.ui.test.tsx` (신규 파일)
- 138줄의 컴팩트한 테스트 파일로 `vitest.ui.config.mts` 수집 대상 경로에 위치.
- 필수 단언 3개 충족:
  - `expect(res.status).toBe(201)`
  - `expect(res.body.code).toMatch(/^\d{6}$/)`
  - `expect(res.headers.get('x-company-id')).toBe(testCompanyId)`
- 세션 강제 종료 및 권한 취소 시나리오까지 완벽 검증.

### 3-3. `src/app/api/settings/support-access/route.test.ts` & `src/app/api/settings/support-access/end/route.test.ts` (신규 파일)
- 기존 레거시 API 라우트에 대한 무인증 거부(401), 권한 부족(403), 정상 동작 검증 테스트 작성 완료.

---

## 4. 최종 검증 결과 (Step 3)

### 4-1. TypeScript 타입 검사 (`npx tsc --noEmit`)
```text
Exit code: 0
No type errors found.
```

### 4-2. 하네스 가드 검사
```text
[Line Guard] 200줄 초과 파일 개수: 0 (기준선: 0)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
Exit code: 0

[Modal Portal] PASS: 1406 files scanned, 0 unportaled modal elements (allowed baseline: 8 in 7 files)
Exit code: 0

PASS view-inline guard: 0 violations found
Exit code: 0
```

### 4-3. UI 테스트 (`npx vitest run -c vitest.ui.config.mts src/app/[lang]/settings/__tests__/support_access.ui.test.tsx`)
```text
 RUN  v4.1.12 A:/lanes/pgr37-zu4

 Test Files  1 passed (1)
      Tests  3 passed (3)
   Start at  20:48:32
   Duration  2.89s (transform 72ms, setup 0ms, import 304ms, tests 130ms, environment 803ms)
Exit code: 0
```

### 4-4. API 라우트 테스트 (`src/app/api/settings/support-access/...`)
```text
 RUN  v4.1.12 A:/lanes/pgr37-zu4

 Test Files  2 passed (2)
      Tests  8 passed (8)
   Start at  20:48:41
   Duration  966ms
Exit code: 0
```

### 4-5. Impersonation 라이브러리 테스트 (`src/lib/impersonation/...`)
```text
 RUN  v4.1.12 A:/lanes/pgr37-zu4

 Test Files  2 passed (2)
      Tests  16 passed (16)
   Start at  20:48:48
   Duration  672ms
Exit code: 0
```

### 4-6. Postgres 대리접속 세션 테스트 (`tests/pg/impersonation.test.ts`)
```text
 RUN  v4.1.12 A:/lanes/pgr37-zu4

 Test Files  1 passed (1)
      Tests  3 passed (3)
   Start at  20:48:54
   Duration  2.01s
Exit code: 0
```

---

## 5. 수정 파일 및 owns 대조표
| 파일 경로 | owns 포함 여부 | 변경 유형 | 비고 |
|---|---|---|---|
| `src/app/[lang]/settings/support-access/page.tsx` | 포함 (owns) | 수정 (195줄) | v2 엔드포인트 및 멱등키 연결 |
| `src/app/[lang]/settings/__tests__/support_access.ui.test.tsx` | 포함 (owns) | 신규 (138줄) | 실패 시험 및 UI 흐름 검증 |
| `src/app/api/settings/support-access/route.test.ts` | 포함 (owns) | 신규 (95줄) | 레거시 라우트 단위 테스트 |
| `src/app/api/settings/support-access/end/route.test.ts` | 포함 (owns) | 신규 (54줄) | 세션 종료 라우트 단위 테스트 |
| `REPORT_PGR37-ZU4.md` | 포함 (owns) | 신규 | 이행 보고서 |

- `owns` 밖 파일 수정: 0건
- Git 커밋/푸시: 미실행 (규칙 준수)
- BOM: 없음 (UTF-8)
