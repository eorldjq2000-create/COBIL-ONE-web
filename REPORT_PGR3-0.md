# PGR3-0 작업 완료 보고서 (범용 자원 등록부와 범용 v2 라우트)

## 1. 최근 커밋 이력

### git log --oneline -10
```
e478dba7 docs(resources): PGR3-0 작업 완료 보고서 작성
7d904d8f fix(resources): PGR3-0 테스트 DB 초기화 경합 재시도 처리
c84ed416 test(resources): PGR3-0 범용 자원 생명주기·격리·경합·멱등 통합 시험 구현
c0b5fbbc feat(resources): PGR3-0 범용 자원 v2 라우트 및 기준정보 도메인 구현
581ff7bf feat(resources): PGR3-0 자원 SQL 생성기 구현
6357f923 feat(resources): PGR3-0 자원 등록부 형식 및 레지스트리 구현
88adfaee merge: PGR2C 통합
9d2ebe6c docs: PGR2C 작업 완료 보고서 작성
00fa0769 merge: PGR2D 통합
10314711 merge: PGR2B 통합
```

### git log -1 --format=%s
```
docs(resources): PGR3-0 작업 완료 보고서 작성
```

---

## 2. 항목별 구현 및 검증 결과

1. **등록 형식 및 레지스트리** (`src/server/resources/types.ts`, `registry.ts`, `index.ts`)
   - `ResourceDef` 인터페이스 (URL 이름, 테이블명, resourceType, createSchema, updateSchema, listColumns, filters, documentType, statusColumn, transitions, editableStatuses, cancellable, beforeInsert 훅) 정의 완료.
   - `registerResources`, `getResource`, `getAllResources`, `clearRegistry` 구현 완료.
   - 자원 이름 정규식 (`/^[a-z][a-z0-9-]{1,60}$/`) 검증 및 중복 등록 차단 에러 처리.

2. **SQL 생성기** (`src/server/resources/sql.ts`)
   - `quoteIdent`: `/^[a-z_][a-z0-9_]*$/` 외의 모든 문자열(SQL 인젝션 시도, 대문자 등) 차단.
   - `buildList`: `id`, `statusCol`, `row_version`, `listColumns` 선택, 기본 취소 행 제외 (`cancelled_at IS NULL`), `includeCancelled=true` 지원, 동적 필터 `$n` 바인딩, `created_at desc, id desc` 정렬, limit/offset 바인딩.
   - `buildGet`: `SELECT * FROM app."table" WHERE "id" = $1`.
   - `buildInsert`: `company_id = app.current_company_id()`, `created_by = $1`, `branch_id = $2`, dynamic cols `$3..$n`, `RETURNING *`.
   - `buildUpdate`: `row_version = row_version + 1`, `updated_at`, `updated_by`, WHERE `id = $ and row_version = $`, `RETURNING *`.
   - `buildTransition`: `status = $to`, `row_version + 1`, WHERE `id = $ and status = $from`, `RETURNING *`.
   - `buildCancel`: `cancelled_at`, `cancelled_by`, `cancel_reason`, `row_version + 1`, WHERE `id = $ and cancelled_at IS NULL`, `RETURNING *`.

3. **범용 v2 라우트** (`src/app/api/v2/r/**`)
   - `GET /api/v2/r/[resource]`: 목록 조회 (offset/limit 1..200 유효성 검사, filters 밖 쿼리 키 400 `FILTER_NOT_ALLOWED`, `include_cancelled=true` 지원).
   - `POST /api/v2/r/[resource]`: `action: 'create'`, `createSchema.strict()` 검증, beforeInsert 계산, documentType 자동 번호 채번, initialStatus 주입 -> 201 생성.
   - `GET /api/v2/r/[resource]/[id]`: 단건 조회 (미존재 및 타사 행 404).
   - `PATCH /api/v2/r/[resource]/[id]`: `action: 'update'`, `row_version` 검증, editableStatuses 외 상태 409 `NOT_EDITABLE`, 버전 불일치 409 `VERSION_CONFLICT`.
   - `POST /api/v2/r/[resource]/[id]/transition`: 전이 검증 (`transitions` 표 외 400 `TRANSITION_NOT_ALLOWED`, 조건부 UPDATE 0행 409 `INVALID_STATE`, `APPROVED` 등 전이 시 `action: 'approve'` 동적 판정).
   - `POST /api/v2/r/[resource]/[id]/cancel`: `cancellable` 외 405, 사유(1..500자) 검증, 중복 취소 시 409 `ALREADY_CANCELLED`.
   - 등록되지 않은 자원 접근 시 404 `RESOURCE_NOT_FOUND`.

4. **기준정보 도메인 등록** (`src/server/resources/domains/master.ts`)
   - `parties`: table `party`, party_code, legal_name, trade_name, tax_number(10자리), beforeInsert로 legal_name 기반 `normalized_name` 자동 산출, cancellable.
   - `items`: table `item`, sku, name, base_uom_id, tracking_type, initialStatus `DRAFT`, transitions `{ DRAFT: ['ACTIVE'], ACTIVE: ['DISCONTINUED'] }`, editableStatuses `['DRAFT', 'ACTIVE']`, cancellable.

5. **통합 시험 8개 스위트 (25개 테스트 전수 통과)**
   - `pgr3_0_registry.test.ts`: 레지스트리 등록/조회/중복/형식 검증 5건 통과.
   - `pgr3_0_sql.test.ts`: SQL 생성기 및 식별자 인용 검증 10건 통과.
   - `pgr3_0_parties.test.ts`: 거래처 생성(201) -> 목록(1건) -> 단건 -> PATCH(200, v2) -> 구버전(409) -> cancel(200) -> 기본목록(0건)/포함목록(1건) -> 재cancel(409).
   - `pgr3_0_parties_idem.test.ts`: 동일 Idempotency-Key 2회 요청 시 1건만 생성 멱등성 검증.
   - `pgr3_0_items.test.ts`: 품목 DRAFT->ACTIVE 200, ACTIVE->DRAFT 400, from 불일치 409, DISCONTINUED 수정 409.
   - `pgr3_0_items_race.test.ts`: 동일 행 PATCH 2건 병렬 경합(200 1건, 409 1건), 동일 행 transition 2건 병렬 경합(200 1건, 409 1건).
   - `pgr3_0_security.test.ts`: 타사 데이터 격리(GET/PATCH/transition 404, DB 쓰기 0건), 읽기 전용 멤버 POST 403(DB 쓰기 0건).
   - `pgr3_0_security_val.test.ts`: 미등록 자원 404, 허용 외 필터 400, limit 초과 400, 스키마 외 열 400(DB 쓰기 0건), SQL 인젝션 방어 0건.

---

## 3. 검증 (Verify) 실행 로그

```
 RUN  v4.1.12 C:/tmp/pgr3-0

 ✓ tests/pg/pgr3_0_registry.test.ts (5 tests) 4ms
 ✓ tests/pg/pgr3_0_sql.test.ts (10 tests) 10ms
 ✓ tests/pg/pgr3_0_parties.test.ts (1 test) 1528ms
 ✓ tests/pg/pgr3_0_parties_idem.test.ts (1 test) 1302ms
 ✓ tests/pg/pgr3_0_items.test.ts (1 test) 1319ms
 ✓ tests/pg/pgr3_0_items_race.test.ts (2 tests) 1412ms
 ✓ tests/pg/pgr3_0_security.test.ts (2 tests) 1362ms
 ✓ tests/pg/pgr3_0_security_val.test.ts (3 tests) 1812ms

 Test Files  8 passed (8)
      Tests  25 passed (25)
   Start at  03:18:48
   Duration  18.76s (transform 282ms, setup 0ms, import 1.99s, tests 15.03s, environment 1ms)

[Line Guard] 200줄 초과 파일 개수: 0 (기준선: 0)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.

ESLint:
npx eslint "src/server/resources/**/*.ts" "src/app/api/v2/r/**/*.ts" "tests/pg/pgr3_0_*.test.ts" "tests/pg/fixtures/pgr3_0_*.ts" --max-warnings=0
Exit code: 0 (No warnings or errors)

Diff & Integrity Checks:
- git diff --quiet 88adfaee -- db src/server/http src/server/auth src/server/db (Exit code: 0)
- Deleted expect count: 0
- Added skip/only/todo count: 0
- Modified/deleted existing tests count: 0
- All newly added/modified *.ts files <= 200 lines (Max lines: 188)
- BOM check: No BOM found in any files
```
