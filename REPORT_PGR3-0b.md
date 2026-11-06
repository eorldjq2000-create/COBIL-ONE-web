# PGR3-0b 작업 완료 보고서 (범용 자원 readOnly 및 민감 열 숨김)

## 1. 최근 커밋 이력

### git log --oneline -5
```
30f44421 feat(resources): PGR3-0b 민감 열 및 hiddenColumns 숨김(redactRow/toResponseRow) 구현
71d57abe feat(resources): PGR3-0b 읽기 전용 자원(readOnly) 및 405 방어 구현
6d1b38f9 docs(resources): PGR3-0 작업 완료 보고서 작성
7d904d8f fix(resources): PGR3-0 테스트 DB 초기화 경합 재시도 처리
c84ed416 test(resources): PGR3-0 범용 자원 생명주기·격리·경합·멱등 통합 시험 구현
```

### git log -1 --format=%s
```
feat(resources): PGR3-0b 민감 열 및 hiddenColumns 숨김(redactRow/toResponseRow) 구현
```

---

## 2. 항목별 구현 및 검증 결과

1. **readOnly 자원 방어** (`src/server/resources/types.ts`, `src/app/api/v2/r/**`)
   - `ResourceDef`에 `readOnly?: boolean` 필드 추가.
   - 범용 v2 라우트 4개 중 쓰기 엔드포인트(POST 생성, PATCH 수정, transition 상태전이, cancel 취소)에서 `def.readOnly === true`일 경우 DB 접속 전 즉시 405 `READ_ONLY_RESOURCE` 반환 및 행 수 불변 보장.
   - GET(목록 및 단건)은 정상 200 허용.

2. **민감 열 및 hiddenColumns 숨김** (`src/server/resources/redact.ts`, `types.ts`)
   - `ResourceDef`에 `hiddenColumns?: readonly string[]` 필드 추가.
   - `redactRow`: ① `def.hiddenColumns`에 지정된 키, ② 정규식 `/^encrypted_|_encrypted$|_hash$|secret|password|token|private_key|api_key/i`에 매칭되는 키를 항상 제거한 새 객체 반환(불변성 보장, null/undefined 안전 처리).
   - 대소문자 무관 처리 및 정상 열(`id`, `party_code`, `status`, `row_version` 등) 보존.

3. **응답 및 멱등 저장 공통 변환** (`src/server/resources/redact.ts`, `src/app/api/v2/r/**`)
   - 단건 조회 `buildGet`의 `SELECT *`는 유지하되, 모든 응답 반환 전 `toResponseRow` 및 `toResponseRows`를 거치도록 4개 라우트 전수 적용.
   - 생성(POST), 목록(GET), 단건(GET), 수정(PATCH), 전이(POST), 취소(POST) 및 멱등 캐시 저장값까지 민감 열이 원천 제외된 응답 제공.

4. **TDD 테스트 스위트** (`tests/pg/pgr3_0b_*.test.ts`)
   - `pgr3_0b_readonly.test.ts`: readOnly 자원 POST/PATCH/transition/cancel 405 검증, 행 수 불변 검증, GET 200 검증 통과 (5건).
   - `pgr3_0b_redact.test.ts`: redactRow 단위 테스트, 생성 응답·멱등 재호출 캐시 응답·목록·단건·수정 응답 민감 열 숨김 및 DB 실제 보존 검증 통과 (2건).

---

## 3. 검증 (Verify) 실행 로그 (끝 20줄)

```
Test Files  2 passed (2)
Tests  7 passed (7)
Start at  03:38:14
Duration  3.88s (transform 168ms, setup 0ms, import 642ms, tests 2.85s, environment 0ms)

[Line Guard] 200줄 초과 파일 개수: 0 (기준선: 0)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.

ESLint:
npx eslint src/server src/app/api/v2 tests/pg --max-warnings=0
Exit code: 0 (No warnings or errors)

TypeScript:
npx tsc --noEmit -p .
Exit code: 0

Diff & Integrity Checks:
- git diff --name-only --diff-filter=MD 6d1b38f9 -- tests/pg (0건 - 기존 시험 무변경)
- git diff --quiet 6d1b38f9 -- db src/server/http src/server/auth src/server/db src/server/resources/domains src/server/resources/index.ts src/server/resources/registry.ts (Exit code: 0 - 보호 디렉터리 무변경)
- All newly added/modified *.ts files <= 199 lines (Max lines: 189)
- BOM check: No BOM found in any files
```
