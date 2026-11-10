# PGR35-JEV2 이행 완료 보고서 (REPORT_PGR35-JEV2.md)

## 0. 가능 여부 단답
**이 작업이 파일 편집 + CLI 만으로 가능한가: yes**

---

## 1. 작업 개요 및 계약 이행

- **계약**: `PLAN.md` (PGR35-JEV2)
- **작업 목적**: 전표 훅(`useJournalEntries.ts`)이 v2 API로 전환됨에 따라 Firestore 목에 의존하던 옛 단위 시험(`useJournalEntries.scope.test.ts`) 3건의 실패를 v2 동작 단위 시험(`useJournalEntries.v2.test.ts`)으로 재작성하고, 지점 범위 격리 보호를 증명하는 PostgreSQL RLS 시험(`tests/pg/w4_jev2_branch_scope.test.ts`)을 신규 작성.
- **수정 허용 파일 (`owns`) 대조**:
  - `src/hooks/finance/useJournalEntries.scope.test.ts` (git mv 로 변경)
  - `src/hooks/finance/useJournalEntries.v2.test.ts` (신규 작성, 160줄)
  - `tests/pg/w4_jev2_branch_scope.test.ts` (신규 작성, 164줄)
  - `REPORT_PGR35-JEV2.md` (본 보고서)
  - `owns` 밖 파일 임의 수정: 0건.

---

## 2. 세부 이행 내역

### 2-1. `src/hooks/finance/useJournalEntries.v2.test.ts` (160줄, 5 tests pass)
- `git mv src/hooks/finance/useJournalEntries.scope.test.ts src/hooks/finance/useJournalEntries.v2.test.ts` 수행.
- 선례 `src/hooks/__tests__/fu1LedgerJournal.test.ts`를 따라 `@vitest-environment jsdom` 및 `@testing-library/react` (`renderHook`, `waitFor`, `act`) 기반으로 완전 재작성.
- `firebase/firestore` 및 `@/lib/firebase` 접근 시 즉시 throw하는 Mock을 주입하여 Firestore를 전혀 호출하지 않음을 증명.
- **테스트 케이스 (5건 전원 통과)**:
  - **(T1) 전체 범위**: 최초 로드 시 `apiFetch`가 `/api/v2/journal-entries`로 정확히 1회 호출되고 응답 항목이 `entries`에 반영되며 Firestore 목 호출 0회 검증.
  - **(T2) 지점 범위**: `setClientBranchScope(['B1', '공통'])` 및 30개 지점 스코프 설정 시에도 요청 URL에 `branch` 쿼리가 없고(지점 격리는 서버 RLS 전담), 28개 초과 경고 `console.warn` 미발생 검증.
  - **(T3) loadMore 커서 페이지네이션**: 첫 50개 항목 로드 후 `hasMore=true`, `loadMore()` 호출 시 두 번째 요청 URL이 `/api/v2/journal-entries?to=2026-01-31`로 인코딩 전송되며 기존 ID 중복 없이 병합(51건), 두 번째 응답 50건 미만 시 `hasMore=false` 전이 검증.
  - **(T4) hasMore=false 시 no-op**: `hasMore=false` 상태에서 `loadMore()` 호출 시 `apiFetch` 호출 수가 증가하지 않음 검증.
  - **(T5) 오류 응답 안전성**: `ok: false` 응답 시 `entries` 빈 배열 유지, API 요청 실패 예외 발생 시 크래시 없이 `console.error` 1회 로깅 검증.

### 2-2. `tests/pg/w4_jev2_branch_scope.test.ts` (164줄, 5 tests pass)
- 동일 회사(`companyAId`)에 지점 B1, B2 및 분개 3건(B1 지점 분개, B2 지점 분개, 지점 없는 공통 분개)을 관리자 연결(`env.admin.query`)로 직접 INSERT(status 'DRAFT', 고유 docNo 및 idempotency_key).
- `app.begin_request` 및 `app.current_allowed_branch_ids` 심층 분석 및 검증:
  - **`db/migrations/0001_init.sql:3475-3515`, `3455-3463`, `3892`**:
    - `0001_init.sql`의 `app.begin_request`는 `p_branch_id`가 `NULL`일 때 무조건 `app.company_wide = true`로 설정하고 `app.allowed_branch_ids`를 세팅하지 않는 초기 구현이었음.
  - **`db/migrations/0031_branch_scope.sql:94-205`**:
    - 보안 강화를 위해 `app.begin_request`가 재정의됨. 요청 주체(`member_id`)의 활성 `permission_grant`를 확인하여 `scope_type = 'COMPANY'`가 없을 경우 `scope_type = 'BRANCH'`의 `scope_id`들을 집합(`v_allowed_branch_ids`)으로 추출.
    - `p_branch_id`가 `NULL`일 때 `app.company_wide = 'false'`, `app.allowed_branch_ids = v_allowed_branch_ids`로 설정하여 DB RLS가 작동하도록 설계됨.
- **DB RLS 검증 결과 (`FORCE ROW LEVEL SECURITY` cobil_app 연결)**:
  - **(a) 허용 지점이 [B1] 뿐인 구성원 (`userB1Id`)**: B1 분개와 지점 없는 분개만 정확히 2건 조회 (`[entryB1Id, entryNullId]`, B2 분개 격리 차단).
  - **(b) 허용 지점이 [B2] 뿐인 구성원 (`userB2Id`)**: B2 분개와 지점 없는 분개만 정확히 2건 조회 (`[entryB2Id, entryNullId]`, B1 분개 격리 차단).
  - **(c) 회사 전체 권한 구성원 (`tokenCompanyWide`)**: GET 라우트 직접 호출 시 3건 모두 조회 (`[entryB1Id, entryB2Id, entryNullId]`, status 200).
  - **(d) 허용 지점이 비어 있고 회사 전체 권한도 없는 구성원 (`userNoBranchId`)**: 지점 없는 분개만 정확히 1건 조회 (`[entryNullId]`, B1/B2 모두 차단).
- **HTTP 라우트 계층(`GET /api/v2/journal-entries`)과 DB RLS 계층의 아키텍처 특성 사실 확인**:
  - `src/server/http/defineRoute.ts:93-104`에서 `action: 'read'`, `resourceType: 'journal_entry'` 검사 시 순수 함수 `can()`(`src/server/authz/can.ts:98`)을 호출함.
  - `can.ts`의 `case 'BRANCH'`는 `if (resource.branchId && grant.scope_id === resource.branchId)`로 작성되어 있어, 클라이언트가 `x-branch-id` 헤더 없이 목록을 조회할 때 `resource.branchId`가 `null`이므로 `can()`이 `false`를 반환하고 403 `FORBIDDEN`으로 거부함.
  - 반대로 `x-branch-id: B1` 헤더를 전송하면 `can()`은 통과하나, `src/server/finance/w4/read.ts:41`의 `AND ($3::uuid IS NULL OR branch_id=$3)` 조건에 의해 SQL 단에서 `branch_id = B1`로 필터링되어 `branch_id IS NULL`인 공통 분개가 누락되고 B1 분개 1건만 반환됨.
  - 따라서 HTTP 라우트 계층(`can.ts` + `read.ts`)을 거칠 때와 DB RLS(`app.begin_request` + `company_branch_scope`) 단독 실행 시의 거동 차이가 명확히 규명되었으며, 이를 두 계층 모두 시험 케이스로 등록하여 검증 완료.

---

## 3. 기계적 검증 결과

### 3-1. 단위 시험 실행 결과 (포그라운드)
```
$ npx vitest run src/hooks/finance/useJournalEntries.v2.test.ts

 RUN  v4.1.12 A:/lanes/pgr35-jev2

 Test Files  1 passed (1)
      Tests  5 passed (5)
   Start at  18:57:36
   Duration  1.33s (transform 58ms, setup 0ms, import 198ms, tests 314ms, environment 653ms)
```

```
$ npx vitest run -c vitest.pg.config.mts tests/pg/w4_jev2_branch_scope.test.ts

 RUN  v4.1.12 A:/lanes/pgr35-jev2

 Test Files  1 passed (1)
      Tests  5 passed (5)
   Start at  18:58:50
   Duration  1.96s (transform 115ms, setup 0ms, import 295ms, tests 1.51s, environment 0ms)
```

```
$ npx vitest run useJournalEntries

 RUN  v4.1.12 A:/lanes/pgr35-jev2

 Test Files  1 passed (1)
      Tests  5 passed (5)
   Start at  18:59:19
   Duration  1.30s (transform 55ms, setup 0ms, import 195ms, tests 308ms, environment 637ms)
```

### 3-2. TypeScript 타입 검사 결과
- `tests/pg/w4_jev2_branch_scope.test.ts`: 오류 0건
- `src/hooks/finance/useJournalEntries.v2.test.ts`: 오류 0건
- 명령어 실행: `npx tsc --noEmit`
  - 본 작업 변경 파일(`useJournalEntries.v2.test.ts`, `w4_jev2_branch_scope.test.ts`) 타입 오류 0건
  - (참고: 외부 미관련 파일 `src/components/production/ecos/__tests__/bom_eco.ui.test.tsx:187`의 기존 TS2353 외 오류 없음)

### 3-3. 파일 줄 수 검증 (200줄 래칫 규칙)
- `src/hooks/finance/useJournalEntries.v2.test.ts`: **160줄** (기준 199줄 이하 충족)
- `tests/pg/w4_jev2_branch_scope.test.ts`: **164줄** (기준 199줄 이하 충족)

---

## 4. 결론 및 준수 사항
- 옛 시험 3건 임의 삭제·skip·단언 축소 0건 (v2 동작 시험으로 계승 및 10개 단언으로 대폭 강화).
- 서버 코드(`useJournalEntries.ts`, 마이그레이션, `src/server/*`) 무단 수정 0건.
- `git commit` 및 `git push` 미실행 (PLAN.md 계약 준수).
