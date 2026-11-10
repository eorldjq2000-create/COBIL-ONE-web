# PGR46-AWFX 보고서 — 감사로그·WORM 화면 보정

## 1. 할 일 1 — 실패하는 시험 먼저 (초기 실행 실패 내역)

### A. PG 시험: `tests/pg/pgr46_audit_query_filters.test.ts`
```
 FAIL  tests/pg/pgr46_audit_query_filters.test.ts > PGR46-AWFX: 감사로그 필터 및 WORM 무결성 쿼리 시험 > branch_id 로 거른다
AssertionError: expected [ { …(9) }, { …(9) } ] to have a length of 1 but got 2
 ❯ tests/pg/pgr46_audit_query_filters.test.ts:63:18

 FAIL  tests/pg/pgr46_audit_query_filters.test.ts > PGR46-AWFX: 감사로그 필터 및 WORM 무결성 쿼리 시험 > q 로 action·resource_type·diff_summary 를 부분 검색한다
AssertionError: expected [ { …(9) }, { …(9) }, { …(9) }, …(34) ] to have a length of 1 but got 37
 ❯ tests/pg/pgr46_audit_query_filters.test.ts:89:23

 FAIL  tests/pg/pgr46_audit_query_filters.test.ts > PGR46-AWFX: 감사로그 필터 및 WORM 무결성 쿼리 시험 > 해시는 hex 로 돌려준다
AssertionError: expected undefined to be 'abcd'
 ❯ tests/pg/pgr46_audit_query_filters.test.ts:123:40

 FAIL  tests/pg/pgr46_audit_query_filters.test.ts > PGR46-AWFX: 감사로그 필터 및 WORM 무결성 쿼리 시험 > 경로는 uuid 가 아닌 actor_id 를 400 으로 거절한다
AssertionError: expected 200 to be 400
 ❯ tests/pg/pgr46_audit_query_filters.test.ts:141:24
```

### B. UI 시험: `src/app/[lang]/settings/__tests__/audit_worm_filters.ui.test.tsx`
```
 FAIL  src/app/[lang]/settings/__tests__/audit_worm_filters.ui.test.tsx > PGR46-AWFX: 감사로그 필터 및 WORM 무결성 UI 시험 > 지점을 고르면 branch_id 가 요청에 실린다
AssertionError: expected '/api/v2/operations/audit?limit=50&offset=0' to contain 'branch_id=b-1'

 FAIL  src/app/[lang]/settings/__tests__/audit_worm_filters.ui.test.tsx > PGR46-AWFX: 감사로그 필터 및 WORM 무결성 UI 시험 > 검색어는 q 로 보낸다
AssertionError: expected lastAuditUrl to contain 'q=JE-0042' (received 'actor_id=JE-0042')

 FAIL  src/app/[lang]/settings/__tests__/audit_worm_filters.ui.test.tsx > PGR46-AWFX: 감사로그 필터 및 WORM 무결성 UI 시험 > WORM 체크섬은 after_hash_hex 만 보여준다
AssertionError: expected null to be null (diff_summary {"secret":"123"} rendered in table)

 FAIL  src/app/[lang]/settings/__tests__/audit_worm_filters.ui.test.tsx > PGR46-AWFX: 감사로그 필터 및 WORM 무결성 UI 시험 > WORM 조회 실패 시 toast.error
AssertionError: expected toast.error to have been called 1 times
 ❯ src/app/[lang]/settings/__tests__/audit_worm_filters.ui.test.tsx:173:27
```

---

## 2. 수정 후 새 시험 2개 통과 결과

### A. PG 시험: `tests/pg/pgr46_audit_query_filters.test.ts`
```
 RUN  v4.1.12 A:/lanes/pgr46-awfx

 Test Files  1 passed (1)
      Tests  4 passed (4)
   Start at  02:56:57
   Duration  2.63s (transform 174ms, setup 0ms, import 437ms, tests 1.94s, environment 0ms)
```

### B. UI 시험: `src/app/[lang]/settings/__tests__/audit_worm_filters.ui.test.tsx`
```
 RUN  v4.1.12 A:/lanes/pgr46-awfx

 Test Files  1 passed (1)
      Tests  4 passed (4)
   Start at  02:58:04
   Duration  1.75s (transform 110ms, setup 0ms, import 476ms, tests 138ms, environment 917ms)
```

---

## 3. verify 각 명령 실제 실행 결과 및 exit code

| 명령 | exit code | 실행 결과 요약 |
|---|---|---|
| `npm run check-i18n` | 0 | All i18n checks passed cleanly! (키 11182개 등록, 누락 0개) |
| `npx vitest run -c vitest.ui.config.mts src/app/[lang]/settings/__tests__/audit_worm_filters.ui.test.tsx src/app/[lang]/settings/__tests__/audit_access_logs.ui.test.tsx` | 0 | Test Files 2 passed, Tests 7 passed (7) |
| `npx vitest run -c vitest.pg.config.mts tests/pg/pgr46_audit_query_filters.test.ts tests/pg/w4_z_http.test.ts` | 0 | Test Files 2 passed, Tests 8 passed (8) |
| `node scripts/harness/modal-portal-guard.mjs` | 0 | PASS: 1429 files scanned, 0 unportaled modal elements |
| `node scripts/harness/view-inline-guard.mjs` | 0 | PASS view-inline guard: 0 violations found |
| `node scripts/harness/line-guard.mjs` | 0 | PASS: 200줄 초과 파일 수 검사를 통과했습니다 (초과: 0개) |

---

## 4. 수정한 파일 목록 (`owns` 범위 대조)

- `src/server/operations/w4/types.ts`: `AuditQueryOptions`에 `branchId?: string; q?: string;` 추가
- `src/server/operations/w4/schemas.ts`: `AuditQuerySchema`에 `branch_id`, `q` 유효성 검증 추가
- `src/server/operations/w4/audit.ts`: `branchId`, `q` 검색 조건 및 `branch_id`, `after_hash_hex` 열 SELECT 추가
- `src/app/api/v2/operations/audit/route.ts`: `branch_id`, `q` 파싱 및 실패 시 `HttpError(400)` 투척
- `src/app/[lang]/settings/audit-logs/components/AuditLogsContent.tsx`: `/api/v2/r/branches` 동적 옵션 연동, `branch_id` 및 `q` 요청 파라미터 적용, 지점명 맵핑
- `src/app/[lang]/settings/compliance/worm/components/WormComplianceContent.tsx`: 타입 명시, 옛 레거시 필드 대체 제거, `after_hash_hex` 체크섬 전용 표기, 실패 시 `toast.error` 추가
- `src/app/[lang]/settings/__tests__/audit_worm_filters.ui.test.tsx`: 신규 UI 검증 테스트 4건 작성
- `tests/pg/pgr46_audit_query_filters.test.ts`: 신규 PG 쿼리 검증 테스트 4건 작성
- `src/locales/ko.json`: 새 번역 키 4개 추가
- `src/locales/en.json`: 새 번역 키 4개 추가
- `src/locales/ja.json`: 새 번역 키 4개 추가
- `src/locales/zh.json`: 새 번역 키 4개 추가
- `REPORT_PGR46-AWFX.md`: 작업 결과 보고서 작성

*모든 수정 및 생성 파일이 `owns` 범위 내에 위치함을 확인하였습니다.*
