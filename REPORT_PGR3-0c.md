# PGR3-0c 작업 완료 보고서 (범용 자원 장치 보정 3건)

## 1. 최근 커밋 이력

### git log --oneline -5
```
6f953032 fix(resources): PGR3-0c v2/r 라우트 핸들러 params 타입 단일 Promise 로 통일
33904663 fix(resources): PGR3-0c 민감 열 정규식 숨김 규칙 보강
b754f1a1 fix(resources): PGR3-0c status 없는 테이블 목록 SQL 생성 보정
9459d794 merge: PGR3-0b 통합
fe702638 merge: PGR2G 통합
```

### git log -1 --format=%s
```
fix(resources): PGR3-0c v2/r 라우트 핸들러 params 타입 단일 Promise 로 통일
```

---

## 2. 항목별 구현 및 검증 결과

1. **status 없는 테이블 목록 SQL 생성 보정** (`src/server/resources/sql.ts`)
   - `buildList`에서 무조건 `statusCol`을 SELECT 및 필터에 포함하던 로직을 수정.
   - `hasStatus`: `def.transitions`, `def.statusColumn`, `def.initialStatus`, `def.editableStatuses`, `def.filters?.includes(statusCol)`, `def.listColumns?.includes(statusCol)` 존재 여부를 판별하여, 상태 열이 없는 자원(예: `uom`)은 SELECT 컬럼 및 필터 조건에서 `status`를 자동 제외.
   - `tests/pg/pgr3_0c_status.test.ts`: `uom` 자원 등록 후 목록 조회 시 200 반환 및 응답 행에 `status` 미포함 검증 통과.

2. **민감 열 정규식 숨김 규칙 보강** (`src/server/resources/redact.ts`)
   - 기본 정규식 `SENSITIVE_KEY_REGEX`에 `cipher`, `hmac`, `ssn`, `resident_reg`, `rrn`, `account_no`, `account_number`, `card_no` 추가.
   - **주의/명시 사항**: jsonb 내부 값은 순회하지 않으며, 향후 도메인 레인에서 민감 정보가 포함된 jsonb 열은 `def.hiddenColumns`에 명시하여 숨김 처리하도록 설계.
   - `tests/pg/pgr3_0c_redact.test.ts`: `party_bank_account` 자원의 `account_ciphertext`, `account_hmac` 열이 목록 및 단건 응답에서 자동 제거됨을 검증 통과.

3. **v2/r 라우트 핸들러 params 타입 단일 Promise 로 통일** (`src/app/api/v2/r/**`)
   - `src/app/api/v2/r/[resource]/route.ts` (GET, POST): `context: { params: Promise<{ resource: string }> }`
   - `src/app/api/v2/r/[resource]/[id]/route.ts` (GET, PATCH): `context: { params: Promise<{ resource: string; id: string }> }`
   - `src/app/api/v2/r/[resource]/[id]/cancel/route.ts` (POST): `context: { params: Promise<{ resource: string; id: string }> }`
   - `src/app/api/v2/r/[resource]/[id]/transition/route.ts` (POST): `context: { params: Promise<{ resource: string; id: string }> }`
   - 본문 내 `await context.params` 유지 및 런타임 동작 완전 동일.
   - `route-params-guard.mjs` 위반 건수가 64건에서 기준선 58건으로 감소하여 PASS.
   - `v2/r` 디렉토리 내 union params 매치 0건.
   - `tests/pg/pgr3_0c_params.test.ts`: 6개 핸들러의 Promise params 정상 동작 검증 통과.

---

## 3. 검증 (Verify) 실행 로그 (끝 20줄)

```
Test Files  3 passed (3)
Tests  4 passed (4)
Start at  03:58:41
Duration  5.18s (transform 177ms, setup 0ms, import 884ms, tests 3.72s, environment 0ms)

[Line Guard] 200줄 초과 파일 개수: 0 (기준선: 0)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.

[Error Leak Guard] 에러 원문 노출 매치 건수: 94 (기준선: 94)
[Error Leak Guard] PASS: 에러 원문 노출 래칫 기준선 검사를 통과했습니다.

[Route Params Guard] PASSED: Found 58 violations across 198 dynamic routes (within baseline 58).

ESLint:
npx eslint src/server src/app/api/v2 tests/pg --max-warnings=0
Exit code: 0

TypeScript:
npx tsc --noEmit -p .
Exit code: 0

Diff & Integrity Checks:
- test $(grep -rnE '\| *\{ *resource' src/app/api/v2/r | wc -l) -eq 0 (0건 - v2/r union params 완전 제거)
- git diff --name-only --diff-filter=MD 9459d794 -- tests/pg (0건 - 기존 시험 무변경)
- git diff --quiet 9459d794 -- db src/server/http src/server/auth src/server/db src/server/resources/domains src/server/resources/index.ts src/server/resources/registry.ts src/server/resources/types.ts (Exit code: 0 - 비-owns 영역 무변경)
```
